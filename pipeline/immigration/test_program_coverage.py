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

    def test_saskatchewan_closures_only_apply_to_business_pathways(self):
        record = self.records["sk-sinp"]
        self.assertEqual(record["lastChecked"], "2026-12-12")
        self.assertNotIn("status", record)
        self.assertIn("closed to new applicants", record["purpose"])
        self.assertNotRegex(record["audience"].lower(), "entrepreneur|farm")
        rules = " ".join(record["majorConditions"])
        self.assertIn("Entrepreneur and Farm pathways on March 27, 2025", rules)
        self.assertIn("Existing applications continue", rules)
        paths = {urlparse(link["url"]).path.split("/")[-1] for link in record["links"]}
        self.assertTrue({"entrepreneur-eoi-system", "applicants-farm-owners-and-operators"} <= paths)

    def test_draw_status_is_scoped_to_the_published_round(self):
        for suffix, date, count, score in (
            ("opportunity", "December 1", 480, 57),
            ("express-entry", "November 24", 437, 60),
            ("tourism", "November 9", 20, 72),
            ("rural-renewal", "November 6", 113, 51),
        ):
            record = self.records["ab-aaip-" + suffix]
            self.assertEqual(record["lastChecked"], "2026-12-12")
            status = record["status"]
            self.assertEqual(status["value"], "intake_rounds")
            self.assertEqual(status["sourceUrl"], "https://www.alberta.ca/aaip-processing-information")
            self.assertIn(date + ", 2026", status["note"])
            self.assertIn(f"{count} invitations", status["note"])
            self.assertIn(f"Worker Expression of Interest score was {score}", status["note"])
        alberta = self.records["ab-aaip-express-entry"]
        self.assertIn("Priority Sectors (General)", alberta["status"]["note"])
        self.assertIn("300 CRS", " ".join(alberta["majorConditions"]))
        bc = self.records["bc-pnp"]["status"]["note"]
        for phrase in ("December 10, 2026", "395", "123", "332", "wage and occupation", "$47", "$92,000"):
            self.assertIn(phrase, bc)
        for key in ("pnp-overview", "ab-aaip", "bc-pnp-health-authority", "express-entry-cec"):
            self.assertNotIn("status", self.records[key])
        self.assertEqual(self.records["express-entry"]["status"]["value"], "intake_rounds")

    def test_settlement_support_distinguishes_stage_and_class(self):
        pre = self.records["ircc-pre-arrival"]
        self.assertIn("outside Canada", pre["audience"])
        self.assertIn("approved", pre["audience"])
        local = self.records["ircc-newcomer-services"]
        rules = " ".join(local["majorConditions"])
        for phrase in ("economic class", "April 2, 2020", "April 1, 2027", "six years", "five years", "June 30, 2027", "citizenship"):
            self.assertIn(phrase, rules)
        for entry in (pre, local):
            self.assertTrue(entry["links"][0]["url"].endswith("/eligibility.html"))

    def test_reviewed_source_dates_match_published_periods(self):
        data = HERE.parents[1] / "public/data"
        registry = {r["id"]: r for r in json.loads((data / "sources.json").read_text())}
        periods = {r["sourceId"]: r["ourPeriod"] for r in json.loads((data / "freshness-checks.json").read_text())}
        for sid, date in programs.REVIEWED_SOURCES.items():
            self.assertGreaterEqual(registry[sid]["retrievedAt"], date)
            self.assertIn(date[:10], registry[sid]["referencePeriod"])
            self.assertEqual(periods[sid], registry[sid]["referencePeriod"])
