"""Offline contracts for change detection, access restrictions and retention."""
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import run

URL = "https://example.org/guide"
HTML = (b"<html><title>Apply</title><body>Header<main>" + b"Rules " * 50 +
        b"<a href='/details'>Requirements</a></main></body></html>")


class Content(unittest.TestCase):
    def test_only_content_and_links_affect_html_hash(self):
        def digest(body):
            return run.fingerprint(URL, "text/html", body)["sha256"]

        self.assertEqual(digest(HTML), digest(HTML.replace(b"Header", b"Menu").replace(b"Rules ", b"Rules   ")))
        protected = HTML.replace(b"/details", b"/cdn-cgi/l/email-protection#token1")
        self.assertEqual(digest(protected), digest(protected.replace(b"token1", b"token2")))
        self.assertNotEqual(digest(HTML), digest(HTML.replace(b"/details", b"/fees")))
        self.assertNotEqual(digest(HTML), digest(HTML.replace(b"Rules", b"Requirements")))

    def test_bad_responses_do_not_become_baselines(self):
        for body in (HTML[:-8], HTML.replace(b"Apply", b"Verify you are human"),
                     HTML.replace(b"Apply", b"Access denied"), HTML.replace(b"Apply", b"Radware Page"), HTML.replace(b"Rules " * 50, b"")):
            with self.subTest(body=body), self.assertRaises(run.Unavailable):
                run.fingerprint(URL, "text/html", body)
        with self.assertRaises(run.Unavailable):
            run.fingerprint(URL + ".pdf", "text/html", HTML)
        with self.assertRaises(run.Unavailable):
            run.fingerprint(URL + ".pdf", "application/pdf", b"%PDF-1.7")
        self.assertEqual(run.fingerprint(URL + ".pdf", "application/pdf", b"%PDF-1.7\n%%EOF")["format"], "pdf")


class Access(unittest.TestCase):
    @patch.object(run.time, "sleep")
    @patch.object(run, "download")
    def test_robots_wildcards_delay_and_deduplication(self, download, sleep):
        download.side_effect = [("text/plain", b"User-agent: *\nDisallow: /*secret\nCrawl-delay: 8"),
                                ("text/html", HTML)]
        rows = run.observe([URL, URL, URL + "/secret", "http://example.org/guide"])
        self.assertIn("sha256", rows[URL])
        self.assertIn("Disallowed", rows[URL + "/secret"]["error"])
        self.assertIn("error", rows["http://example.org/guide"])
        sleep.assert_called_once_with(8)
        self.assertEqual(download.call_count, 2)

    @patch.object(run, "download", return_value=("text/html", HTML))
    def test_unreadable_robots_stops_host(self, download):
        self.assertIn("robots.txt", run.observe([URL])[URL]["error"])
        download.assert_called_once()

    @patch.object(run, "download")
    def test_malformed_or_restricted_robots(self, download):
        for raw in (b"<!DOCTYPE html><title>Check</title>", b"blocked request",
                    b"User-agent: *\nVisit-time: 0400-0800", b"User-agent: *\nRequest-rate: 1/600"):
            with self.subTest(raw=raw):
                download.return_value = "text/plain", raw
                self.assertIn("robots.txt", run.observe([URL])[URL]["error"])
        download.return_value = "text/plain", b"User-agent: *\nRequest-rate: 2/30"
        self.assertEqual(run.policy("example.org")[1], 15)

    @patch.object(run.time, "sleep")
    @patch.object(run, "download")
    def test_rate_limit_stops_host(self, download, sleep):
        download.side_effect = [("text/plain", b""), run.Unavailable("HTTP 429")]
        rows = run.observe([URL, URL + "/other"])
        self.assertEqual(rows[URL]["error"], "HTTP 429")
        self.assertIn("Skipped", rows[URL + "/other"]["error"])
        self.assertEqual(download.call_count, 2)


class State(unittest.TestCase):
    def test_changes_preserve_previous_fingerprint_and_failures_preserve_both(self):
        good = {**run.fingerprint(URL, "text/html", HTML), "checkedAt": "2026-12-01"}
        initial = run.compare(URL, good, {})
        self.assertEqual(initial["status"], "baseline")
        self.assertEqual(run.compare(URL, good, initial)["status"], "unchanged")
        changed = run.compare(URL, {**good, "sha256": "b" * 64, "checkedAt": "2026-12-02"}, initial)
        self.assertEqual(changed["status"], "changed")
        self.assertEqual(changed["previous"], initial["lastGood"])
        failed = run.compare(URL, {"error": "HTTP 403", "checkedAt": "2026-12-03"}, changed)
        self.assertEqual(failed["status"], "unavailable")
        for key in ("previous", "lastGood"):
            self.assertEqual(failed[key], changed[key])
        self.assertEqual(run.compare(URL + "/new", good, initial)["status"], "changed")

    def test_strict_run_uses_baseline_then_local_state(self):
        with tempfile.TemporaryDirectory() as folder:
            report = Path(folder) / "report.json"
            baseline = Path(folder) / "baseline.json"
            good = {**run.fingerprint(URL, "text/html", HTML), "checkedAt": "2026-12-01"}
            initial = run.compare(URL, good, {})
            baseline.write_text(json.dumps({"id": initial}))
            argv = ["run", "--report", str(report), "--strict"]
            with patch.object(run.sys, "argv", argv), patch.object(run, "sources", return_value={"id": URL}), \
                    patch.object(run, "BASELINE", baseline), patch.object(run, "observe") as observe:
                observe.return_value = {URL: {**good, "sha256": "b" * 64, "checkedAt": "2026-12-02"}}
                self.assertEqual(run.main(), 1)
                self.assertEqual(run.main(), 0)
                observe.return_value = {URL: {"error": "HTTP 403", "checkedAt": "2026-12-03"}}
                argv.remove("--strict")
                self.assertEqual(run.main(), 1)
            row = json.loads(report.read_text())["id"]
            self.assertEqual(row["lastGood"]["checkedAt"], "2026-12-02")
            self.assertEqual(row["previous"], initial["lastGood"])
            self.assertEqual(json.loads(baseline.read_text())["id"], initial)

    def test_strict_partial_run_preserves_other_records(self):
        with tempfile.TemporaryDirectory() as folder:
            report = Path(folder) / "report.json"
            report.write_text('{"other":{"status":"baseline"}}')
            argv = ["run", "--report", str(report), "--source", "id", "--strict"]
            with patch.object(run.sys, "argv", argv), patch.object(run, "sources", return_value={"id": URL}), \
                    patch.object(run, "observe", return_value={URL: {"error": "HTTP 403", "checkedAt": "today"}}):
                self.assertEqual(run.main(), 1)
            rows = json.loads(report.read_text())
            self.assertEqual(rows["other"], {"status": "baseline"})
            self.assertIsNone(rows["id"]["lastGood"])


if __name__ == "__main__":
    unittest.main()
