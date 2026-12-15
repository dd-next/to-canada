"""Check URL coverage, focused changes and the separation of access and human review."""
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import run
from test_watch import HTML, URL


class Requirements(unittest.TestCase):
    def test_collect_program_status_and_supporting_sources_once(self):
        common = {"officialUrl": URL, "status": {"sourceUrl": URL + "/status"},
                  "links": [{"url": URL + "#jobs"}, {"url": "https://www.google.com/maps/d/ignored"}]}
        programs = [{"id": name, **common} for name in ("a", "b")]
        self.assertEqual(run.program_links(programs), {URL: ["a", "b"], URL + "/status": ["a", "b"]})

    def test_goalposts_move_without_resetting_last_success_or_interpreting_rules(self):
        prior = {}
        for index, level in enumerate(["5", "6", "6"]):
            sample = HTML.replace(b"</main>", f"<p>Minimum CLB {level}</p><p>Work experience required</p></main>".encode())
            attempt = run.fingerprint(URL, "text/html", sample, program=True)
            prior = run.compare_program(URL, ["pilot"], {**attempt, "checkedAt": f"2026-12-0{index+1}"}, prior)
        self.assertEqual(prior["status"], "unchanged")
        self.assertEqual(prior["changes"], [{"observedAt": "2026-12-02", "topics": ["Language"]}])
        failed = run.compare_program(URL, ["pilot"], {"checkedAt": "2026-12-04", "error": "HTTP 403"}, prior)
        for key in ("lastGood", "previous", "changes"):
            self.assertEqual(prior[key], failed[key])
        self.assertNotIn("Minimum CLB", json.dumps(failed))

    def test_shared_urls_use_one_attempt_and_separate_reports(self):
        with tempfile.TemporaryDirectory() as folder:
            registry, program = Path(folder) / "manual.json", Path(folder) / "program.json"
            args = ["run", "--report", str(registry), "--program-report", str(program)]
            good = {**run.fingerprint(URL, "text/html", HTML, program=True), "checkedAt": "2026-12-01"}
            with patch.object(sys, "argv", args), patch.object(run, "sources", return_value={"id": URL}), \
                    patch.object(run, "program_links", return_value={URL: ["example"]}), \
                    patch.object(run, "observe", return_value={URL: good}) as observe:
                self.assertEqual(run.main(), 0)
                observe.assert_called_once_with({URL}, {URL: ["example"]})
                self.assertNotIn("sections", json.loads(registry.read_text())["id"]["lastGood"])
                self.assertIn("sections", json.loads(program.read_text())[URL]["lastGood"])
                old = registry.read_bytes()
                args.append("--programs-only")
                observe.return_value = {URL: {"checkedAt": "2026-12-02", "error": "HTTP 403"}}
                self.assertEqual(run.main(), 1)
                self.assertEqual(registry.read_bytes(), old)
                self.assertEqual(json.loads(program.read_text())[URL]["lastGood"], {"url": URL, **good})

    def test_report_matches_links_and_timestamps(self):
        data = run.ROOT / "public/data"
        refs = run.program_links(json.loads((data / "programs.json").read_text()))
        records = json.loads((data / "program-checks.json").read_text())
        for url, row in records.items():
            self.assertEqual(url, row["url"])
            self.assertEqual(refs[url], row["programIds"])
            if row["lastGood"]:
                self.assertEqual(url, row["lastGood"]["url"])
                self.assertLessEqual(row["lastGood"]["checkedAt"], row["checkedAt"])
        self.assertEqual(refs.keys(), records.keys())


if __name__ == "__main__":
    unittest.main()
