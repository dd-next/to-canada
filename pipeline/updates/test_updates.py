"""Focused regressions, with real source excerpts; no network or extra test stack."""
import copy
import fcntl
import io
import json
import os
import select
import subprocess
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ingest import (SOURCES, NEWS_PAGE, PDU_ENDPOINT, ROUNDS_PAGE, parse_news, parse_pdu,
                    parse_rounds, news_endpoint, rounds_endpoint, merge_source, validate_feed,
                    news_atom_endpoint, news_publication_types)
from sources import IRCC_IDS, NS_FEED, PEI_NEWS_FEED, PEI_PAGE, NL_PAGE
import run
from run import refresh

FIXTURES = Path(__file__).resolve().parent / "fixtures"
NOW = "2026-12-08T00:00:00+00:00"
LATER = "2026-12-08T06:00:00+00:00"


def fixture(name):
    return (FIXTURES / name).read_text()


def source_inputs():
    news_landing, rounds_landing = fixture("news-landing.html"), fixture("rounds-landing.html")
    return {NEWS_PAGE: news_landing, news_endpoint(news_landing): fixture("news.json"),
            news_atom_endpoint(news_endpoint(news_landing)): fixture('news-atom.xml'),
            PDU_ENDPOINT: fixture("program-delivery.json"), ROUNDS_PAGE: rounds_landing,
            rounds_endpoint(rounds_landing): fixture("rounds.json"),
            NS_FEED: fixture("ns-program-updates.xml"), PEI_PAGE: fixture("pei-eoi.html"),
            PEI_NEWS_FEED: fixture("pei-workforce-news.xml"), NL_PAGE: fixture("nl-ita.html")}


class IRCCUpdatesTests(unittest.TestCase):
    def setUp(self):
        self.inputs = source_inputs()
        self.feed = refresh({"entries": [], "sources": []}, self.inputs.__getitem__, NOW)

    def test_rural_program_and_pilot_are_distinct(self):
        from ingest import related
        self.assertEqual(related("Overview of the Rural Community Immigration Program"), ["rural-program"])
        self.assertEqual(related("Rural Community Immigration Pilot (RCIP)"), ["rcip"])
        self.assertEqual(related("Rural community immigration"), [])

    def test_real_news_publication_dates_and_publisher_teaser(self):
        rows = parse_news(fixture("news.json"))
        self.assertEqual(len(rows), 4)
        self.assertEqual(rows[0]["publishedAt"], "2026-11-03T10:00:00-05:00")
        self.assertEqual(rows[0]["title"], "Canada modernizes the asylum system to support timely decisions")
        self.assertNotIn("description", rows[0])  # Do not duplicate title as a summary.
        self.assertIn("Express Entry", rows[-1]["title"])
        self.assertEqual(rows[-1]["programIds"], ["express-entry"])
        self.assertNotIn("effectiveDate", rows[-1])  # No date inferred by a language model.

    def test_identical_titles_can_be_distinct_official_publication_types(self):
        rows = parse_news(fixture('news.json'), news_publication_types(fixture('news-atom.xml')))
        self.assertEqual(rows[0]['title'], rows[1]['title'])
        self.assertNotEqual(rows[0]['id'], rows[1]['id'])
        self.assertEqual(rows[0]['publicationType'], 'backgrounders')
        self.assertEqual(rows[1]['publicationType'], 'news releases')

    def test_real_program_delivery_rows(self):
        rows = parse_pdu(fixture("program-delivery.json"), 2024)
        self.assertEqual(len(rows), 4)
        self.assertEqual(
            rows[0]["title"],
            "Open work permit renewals for foreign nationals facilitated under "
            "previous public policies related to the crises in Sudan and Haiti",
        )
        self.assertEqual(rows[0]["publishedAt"], "2026-11-26")
        self.assertEqual(rows[0]["topics"], ["Service delivery"])
        self.assertTrue(rows[0]["url"].startswith("https://www.canada.ca/en/"))
        self.assertEqual(rows[2]["topics"], ["Standard requirements", "Permanent residents"])
        self.assertEqual(rows[3]["publishedAt"], "2025-07-16")

    def test_real_draw_fields_and_alphanumeric_rounds(self):
        rows = parse_rounds(fixture("rounds.json"))
        self.assertEqual(rows[0]["draw"]["round"], "453")
        self.assertEqual(rows[0]["draw"]["invitations"], 150)
        self.assertEqual(rows[0]["draw"]["crsCutoff"], 477)
        self.assertEqual(rows[0]["draw"]["category"], "Transport Occupations, 2026-Version 2")
        self.assertEqual({r["draw"]["round"] for r in rows}, {"453", "91a", "91b", "1"})
        self.assertEqual(len({r["url"] for r in rows}), 4)
        self.assertTrue(rows[0]["url"].endswith("invitations.html?q=453"))
        self.assertNotIn("/content/canadasite/", rows[0]["url"])

    def test_cutoff_uses_the_points_scale_in_effect_on_the_draw_date(self):
        raw = json.loads(fixture("rounds.json"))
        draw = raw["rounds"][0]
        draw.update(drawDate="2026-11-03", drawCRS="1,270")
        self.assertEqual(parse_rounds(json.dumps(raw))[0]["draw"]["crsCutoff"], 1270)
        for day, cutoff in [("2026-11-02", "1,201"), ("2026-11-03", "1271")]:
            with self.subTest(day=day, cutoff=cutoff):
                draw.update(drawDate=day, drawCRS=cutoff)
                with self.assertRaises(ValueError):
                    parse_rounds(json.dumps(raw))

    def test_invalid_draw_fields_retain_the_last_successful_archive(self):
        endpoint = rounds_endpoint(self.inputs[ROUNDS_PAGE])
        for field, invalid in [("drawName", None), ("drawSize", "1,2"), ("drawCRS", 542.5)]:
            with self.subTest(field=field):
                raw = json.loads(fixture("rounds.json"))
                raw["rounds"][-1][field] = invalid
                self.inputs[endpoint] = json.dumps(raw)
                after = refresh(self.feed, self.inputs.__getitem__, LATER)
                state = next(s for s in after["sources"] if s["id"] == "ircc-express-entry")
                self.assertEqual(state["status"], "failed")
                self.assertEqual(state["lastSuccessfulCheckAt"], NOW)
                self.assertEqual([r for r in after["entries"] if r["type"] == "express_entry"],
                                 [r for r in self.feed["entries"] if r["type"] == "express_entry"])

    def test_repeated_processing_has_stable_ids_hashes_and_first_seen(self):
        again = refresh(self.feed, self.inputs.__getitem__, LATER)
        self.assertEqual(len(again["entries"]), len(self.feed["entries"]))
        old = {r["id"]: r for r in self.feed["entries"]}
        for row in again["entries"]:
            self.assertEqual(row["firstSeenAt"], NOW)
            self.assertEqual(row["lastCheckedAt"], LATER)
            self.assertEqual(row["contentHash"], old[row["id"]]["contentHash"])

    def test_duplicate_entries_are_idempotent(self):
        raw = parse_news(fixture("news.json"))
        rows, _ = merge_source(self.feed, raw + raw, SOURCES[0], LATER)
        self.assertEqual(len(rows), 4)

    def test_existing_publication_changes_in_place(self):
        raw = parse_news(fixture("news.json"))
        before = next(e for e in self.feed["entries"] if e["id"] == raw[0]["id"])
        raw[0]["title"] += " — corrected"
        rows, _ = merge_source(self.feed, raw, SOURCES[0], LATER)
        after = next(e for e in rows if e["id"] == before["id"])
        self.assertEqual(len(rows), 4)
        self.assertEqual(after["firstSeenAt"], before["firstSeenAt"])
        self.assertNotEqual(after["contentHash"], before["contentHash"])
        self.assertEqual(after["contentChangedAt"], LATER)
        self.assertNotIn("updatedAt", after)  # Observation is not a publisher date.

    def test_pdu_link_typo_does_not_duplicate_a_saved_publication(self):
        correct_slug = "2025-special-measures-wildfires.html"
        previous_inputs = dict(self.inputs)
        previous_inputs[PDU_ENDPOINT] = self.inputs[PDU_ENDPOINT].replace(
            "2025-special-meaures-wildfires.html", correct_slug,
        )
        previous = refresh({"entries": [], "sources": []}, previous_inputs.__getitem__, NOW)
        before = next(e for e in previous["entries"] if e["url"].endswith(correct_slug))
        after = refresh(previous, self.inputs.__getitem__, LATER)
        retained = next(e for e in after["entries"] if e["id"] == before["id"])
        self.assertEqual(len(after["entries"]), len(previous["entries"]))
        self.assertEqual(retained["firstSeenAt"], NOW)
        self.assertEqual(retained["lastCheckedAt"], LATER)

    def test_network_failure_retains_entries_and_successful_check_time(self):
        def read(url):
            if url == PDU_ENDPOINT:
                raise run.FetchError("Simulated unavailable official source")
            return self.inputs[url]
        after = refresh(self.feed, read, LATER)
        self.assertEqual([e for e in after["entries"] if e["sourceId"] == SOURCES[1]["id"]],
                         [e for e in self.feed["entries"] if e["sourceId"] == SOURCES[1]["id"]])
        state = after["sources"][1]
        self.assertEqual(state["status"], "failed")
        self.assertEqual(state["lastSuccessfulCheckAt"], NOW)
        self.assertEqual(state["lastCheckedAt"], LATER)

    def test_workflow_warns_on_skips_then_recovers(self):
        def read(url):
            if url == NL_PAGE:
                raise run.FetchError("Timeout")
            if url == PEI_PAGE:
                return "<title>Radware Page</title>"
            return self.inputs[url]

        partial = refresh(self.feed, read, LATER)
        skipped = [s for s in partial["sources"] if s["status"] == "failed"]
        self.assertEqual([s["id"] for s in skipped], ["pei-eoi-draws", "nl-ita-updates"])
        with tempfile.TemporaryDirectory() as directory, redirect_stdout(io.StringIO()) as log:
            summary = Path(directory) / "summary.md"
            with patch.dict(os.environ, {"GITHUB_STEP_SUMMARY": str(summary)}):
                self.assertEqual(run.report_sources(partial["sources"], warn_on_source_failure=True), 0)
            self.assertEqual(log.getvalue().count("::warning::"), 2)
            self.assertIn("2 of 7 sources skipped", summary.read_text())
            for state in skipped:
                self.assertIn(state["label"], summary.read_text())
                self.assertIn(f"Retained {state['count']} records", summary.read_text())
                self.assertEqual(state["lastSuccessfulCheckAt"], NOW)
            self.assertIn(NOW, summary.read_text())
            self.assertEqual(run.report_sources(partial["sources"], warn_on_source_failure=False), 2)
        recovered = refresh(partial, self.inputs.__getitem__, "2026-12-09T06:00:00Z")
        self.assertTrue(all(s["status"] == "ok" and "error" not in s for s in recovered["sources"]))

    def test_outage_can_warn_but_internal_errors_still_stop_publication(self):
        with tempfile.TemporaryDirectory() as folder, redirect_stdout(io.StringIO()) as log:
            output = Path(folder) / "updates.json"
            output.write_text(json.dumps(self.feed))
            with patch.object(run, "OUTPUT", output), patch.dict(os.environ, {"GITHUB_STEP_SUMMARY": ""}):
                with patch.object(run, "fetch", side_effect=run.FetchError("Unavailable")):
                    self.assertEqual(run.refresh_locked(warn_on_source_failure=True), 0)
                self.assertEqual(log.getvalue().count("::warning::"), len(SOURCES))
                self.assertEqual(json.loads(output.read_text())["entries"], self.feed["entries"])
                before = output.read_bytes()
                with patch.object(run, "fetch", side_effect=RuntimeError("runner bug")):
                    with self.assertRaisesRegex(RuntimeError, "runner bug"):
                        run.refresh_locked(warn_on_source_failure=True)
                self.assertEqual(output.read_bytes(), before)

    def test_unexpected_format_retains_source_and_reports_error(self):
        self.inputs[PDU_ENDPOINT] = '{"data": []}'
        after = refresh(self.feed, self.inputs.__getitem__, LATER)
        self.assertEqual(after["sources"][1]["status"], "failed")
        self.assertEqual(after["sources"][1]["count"], self.feed["sources"][1]["count"])
        self.assertIn("feed is empty or has changed format", after["sources"][1]["error"])

    def test_conflicting_duplicate_does_not_publish_partial_source(self):
        endpoint = news_endpoint(self.inputs[NEWS_PAGE])
        payload = json.loads(self.inputs[endpoint])
        duplicate = copy.deepcopy(payload["feed"]["entry"][0])
        duplicate["title"] = "Conflicting title for the same publication"
        payload["feed"]["entry"].append(duplicate)
        self.inputs[endpoint] = json.dumps(payload)
        after = refresh(self.feed, self.inputs.__getitem__, LATER)
        self.assertEqual(after["sources"][0]["status"], "failed")
        self.assertEqual(after["sources"][0]["count"], 4)
        self.assertEqual([e for e in after["entries"] if e["sourceId"] == SOURCES[0]["id"]],
                         [e for e in self.feed["entries"] if e["sourceId"] == SOURCES[0]["id"]])

    def test_missing_feed_items_are_retained_not_deleted(self):
        rows, _ = merge_source(self.feed, parse_news(fixture("news.json"))[:1], SOURCES[0], LATER)
        self.assertEqual(len(rows), 4)

    def test_v1_snapshot_migrates_without_rewriting_failed_federal_sources(self):
        legacy = {**self.feed, "schemaVersion": 1,
                  "sources": [s for s in self.feed["sources"] if s["id"] in IRCC_IDS],
                  "entries": [e for e in self.feed["entries"] if e["sourceId"] in IRCC_IDS]}
        validate_feed(legacy)
        provincial = {u: self.inputs[u] for u in (NS_FEED, PEI_PAGE, PEI_NEWS_FEED, NL_PAGE)}
        after = refresh(legacy, provincial.__getitem__, LATER)
        validate_feed(after)
        self.assertEqual(after["schemaVersion"], 2)
        self.assertEqual([e for e in after["entries"] if e["sourceId"] in IRCC_IDS], legacy["entries"])
        self.assertEqual(len(after["sources"]), 7)
        for state in after["sources"]:
            if state["id"] in IRCC_IDS:
                self.assertEqual((state["status"], state["lastSuccessfulCheckAt"]), ("failed", NOW))
            else:
                self.assertEqual((state["status"], state["lastSuccessfulCheckAt"]), ("ok", LATER))
                self.assertGreater(state["count"], 0)
        for version, feed in [(1, legacy), (2, after)]:
            with self.subTest(version=version), self.assertRaisesRegex(ValueError, "source statuses"):
                validate_feed({**feed, "sources": feed["sources"][:-1]})

    def test_html_interstitial_keeps_pei_draw_history_and_other_checks_succeed(self):
        self.inputs[PEI_PAGE] = "<html><title>Radware Page</title></html>"
        after = refresh(self.feed, self.inputs.__getitem__, LATER)
        failed = [state for state in after["sources"] if state["status"] == "failed"]
        self.assertEqual([state["id"] for state in failed], ["pei-eoi-draws"])
        self.assertIn("browser verification", failed[0]["error"])
        self.assertEqual(failed[0]["lastSuccessfulCheckAt"], NOW)
        entries = lambda feed: [e for e in feed["entries"] if e["sourceId"] == "pei-eoi-draws"]
        self.assertEqual(entries(after), entries(self.feed))
        self.assertEqual(failed[0]["count"], len(entries(self.feed)))

    def test_publication_urls_are_restricted_to_their_publisher(self):
        from ingest import official_url
        for url, source in [(NL_PAGE, "pei-eoi-draws"), (NS_FEED, "ircc-news"),
                            ("https://www.princeedwardisland.ca.example.org/news", "pei-workforce-news"),
                            ("https://a@www.gov.nl.ca/news", "nl-ita-updates"),
                            ("http://www.gov.nl.ca/news", "nl-ita-updates"),
                            ("https://www.gov.nl.ca:8443/news", "nl-ita-updates")]:
            with self.subTest(url=url), self.assertRaises(ValueError):
                official_url(url, source_id=source)

    def test_schema_validates_generated_hash(self):
        validate_feed(self.feed)
        self.feed["entries"][0]["title"] += " tampered"
        with self.assertRaisesRegex(ValueError, "hash"):
            validate_feed(self.feed)

    def test_runner_waits_for_publication_and_reads_the_latest_feed(self):
        """A real second process must not read stale input while a publisher holds the lock."""
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            raw = root / 'data/raw'
            output = root / 'public/data/updates.json'
            raw.mkdir(parents=True)
            output.parent.mkdir(parents=True)
            older = copy.deepcopy(self.feed)
            removed = older['entries'].pop()
            for source in older['sources']:
                if source['id'] == removed['sourceId']:
                    source['count'] -= 1
            output.write_text(json.dumps(older))
            worker = r'''
import fcntl, sys
from pathlib import Path
sys.path.insert(0, sys.argv[1])
import run
run.ROOT = Path(sys.argv[2])
run.OUTPUT = run.ROOT / 'public/data/updates.json'
original_flock = fcntl.flock
def flock(fd, operation):
    print('LOCK_WAIT', flush=True)
    return original_flock(fd, operation)
run.fcntl.flock = flock
def unavailable(*args, **kwargs):
    raise run.FetchError('Offline concurrency regression; preserve the feed read after locking')
run.fetch = unavailable
raise SystemExit(run.main())
'''
            with (raw / '.publication.lock').open('a') as lock:
                fcntl.flock(lock, fcntl.LOCK_EX)
                child = subprocess.Popen([sys.executable, '-I', '-c', worker,
                                          str(Path(__file__).resolve().parent), str(root)],
                                         stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
                try:
                    self.assertTrue(select.select([child.stdout], [], [], 10)[0], 'Worker did not reach its publication lock')
                    self.assertEqual(child.stdout.readline().strip(), 'LOCK_WAIT')
                    self.assertIsNone(child.poll(), 'Worker must block while another publisher holds the lock')
                    # Simulate another publication adding an entry while it owns
                    # the same lock. The waiting runner must merge from this file.
                    output.write_text(json.dumps(self.feed))
                    fcntl.flock(lock, fcntl.LOCK_UN)
                    stdout, stderr = child.communicate(timeout=10)
                    self.assertEqual(child.returncode, 2, stdout + stderr)
                    after = json.loads(output.read_text())
                    self.assertEqual(after['entries'], self.feed['entries'])
                    self.assertIn(removed['id'], {entry['id'] for entry in after['entries']})
                finally:
                    if child.poll() is None:
                        child.kill()
                        child.communicate()


if __name__ == "__main__":
    unittest.main()
