"""Offline checks for the directory and its published snapshot."""
import json
from pathlib import Path
import sys
import unittest
from urllib.parse import parse_qs, urlparse

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parent)]
import programs


class ProgramCoverage(unittest.TestCase):
    def setUp(self):
        self.records = {r["id"]: r for r in programs.build()}

    def test_published_records_match_pipeline(self):
        for path in ("public/data/programs.json", "data/processed/immigration/programs.json"):
            self.assertEqual(list(self.records.values()), json.loads((HERE.parents[1] / path).read_text()))

    def test_boundary_map_for_every_participating_community(self):
        for parent, count in (("rcip", 14), ("fcip", 6)):
            children = [r for r in self.records.values() if r.get("parentId") == parent]
            self.assertEqual(len(children), count)
            views = set()
            for r in children:
                maps = [urlparse(link["url"]) for link in r["links"] if link["label"] == "Community boundary map"]
                self.assertEqual(len(maps), 1, r["id"])
                self.assertEqual(maps[0].hostname, "www.google.com")
                views.add(parse_qs(maps[0].query)["ll"][0])
            self.assertEqual(len(views), count)

    def test_december_review_preserves_scope(self):
        self.assertEqual(self.records["rcip"]["status"]["value"], "open")
        self.assertIn("January 1, 2027", self.records["rcip"]["status"]["note"])
        for key in ("rcip-sudbury", "rcip-west-kootenay", "rcip-thunder-bay", "rcip-claresholm", "rcip-sault-ste-marie"):
            r = self.records[key]
            self.assertEqual(r["status"]["value"], "closed")
            self.assertEqual(r["status"]["sourceUrl"], r["officialUrl"])
        self.assertNotIn("status", self.records["fcip-sudbury"])
        self.assertNotIn("status", self.records["rcip-brandon"])
        self.assertEqual(self.records["rcip-brandon"]["lastChecked"], "2026-11-04")
        self.assertEqual(self.records["rcip-timmins"]["links"][0], self.records["fcip-timmins"]["links"][0])
        self.assertIn("Nova Scotia designated employers (PDF)", [link["label"] for link in self.records["aip"]["links"]])

    def test_pilot_rules_include_exemptions_and_minimum_language(self):
        for key, r in self.records.items():
            pilot = r.get("parentId", key)
            if pilot not in ("fcip", "rcip"):
                continue
            text = " ".join(r["majorConditions"])
            self.assertIn("exemption", text, key)
            self.assertIn("NCLC 5 in each ability" if pilot == "fcip" else "6 for TEER 0–1", text, key)

    def test_reviewed_source_dates_match_published_periods(self):
        data = HERE.parents[1] / "public/data"
        registry = {r["id"]: r for r in json.loads((data / "sources.json").read_text())}
        periods = {r["sourceId"]: r["ourPeriod"] for r in json.loads((data / "freshness-checks.json").read_text())}
        for sid, date in programs.REVIEWED_SOURCES.items():
            self.assertGreaterEqual(registry[sid]["retrievedAt"], date)
            self.assertIn(date[:10], registry[sid]["referencePeriod"])
            self.assertEqual(periods[sid], registry[sid]["referencePeriod"])
