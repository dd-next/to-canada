"""Compare the published Sources registry and freshness families with their Study inputs."""
import json
import os
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from common.contract import PROCESSED, ROOT

PUBLIC = Path(os.environ.get("NORTHWARD_APP_DATA", ROOT / "public/data"))


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


class StudyPublicationTests(unittest.TestCase):
    def test_partial_quebec_referral_dates_the_federal_source_that_was_read(self):
        budget = read(PUBLIC / "study/student-budget.json")["sources"]["quebec"]
        source = next(s for s in read(PUBLIC / "sources.json") if s["id"] == budget["sourceId"])
        self.assertEqual((source["status"], source["url"], source["releaseDate"], source["retrievedAt"]),
                         ("partial", budget["referralUrl"], budget["referralUpdated"], budget["referralRetrievedAt"]))
        self.assertTrue(source["referral"]["label"])
        self.assertEqual(source["referral"]["url"], budget["url"])
        self.assertTrue(budget["url"].startswith("https://www.quebec.ca/"))
        self.assertIsNone(budget["sourceUpdated"])
        self.assertIsNone(budget["retrievedAt"])

    def test_study_sources_and_checks_reach_the_public_registry(self):
        original = read(PROCESSED / "study/sources.json")
        published = {s["id"]: s for s in read(PUBLIC / "sources.json")}
        checks = {s["sourceId"]: s for s in read(PUBLIC / "freshness-checks.json")}
        self.assertEqual(len({s["id"] for s in original}), len(original))
        for source in original:
            sid = source["id"]
            with self.subTest(source=sid):
                self.assertEqual(published[sid]["url"], source["url"])
                self.assertTrue(checks[sid]["checkedAt"])
                if sid.startswith("ircc-study-policy-"):
                    self.assertEqual(checks[sid]["status"], "manual_update_required")
                    self.assertIn(source["reviewDue"], checks[sid]["note"])
                if sid == "statcan-98-10-0447-01":
                    self.assertEqual(checks[sid]["status"], "static")

    def test_manifest_families_use_the_period_measured_by_each_source(self):
        domain = PUBLIC / "study"
        schools = read(domain / "schools.json")
        fields = read(domain / "pgwp-fields.json")
        census = read(domain / "occupation-fields.json")
        permits = read(domain / "permits.json")
        tuition = read(domain / "tuition.json")
        graduate = read(domain / "outcomes.json")["horizons"]
        families = {f["id"]: f for f in read(PUBLIC / "manifest.json")["freshness"]}
        expected = {
            "ircc-dli": (schools["sourceId"], schools["sourceUpdated"]),
            "ircc-pgwp-fields": (fields["sourceId"], fields["sourceUpdated"]),
            "study-census-fields": (census["sourceId"], str(census["period"])),
            "ircc-study-permits": (permits["sourceId"], permits["latestMonth"]),
            "study-tuition": (tuition["sourceId"], tuition["periods"][-1]),
            "study-graduate-income": (graduate["2"]["sourceId"], str(max(h["earningsYear"] for h in graduate.values()))),
        }
        for key, pair in expected.items():
            with self.subTest(family=key):
                self.assertEqual((families[key]["sourceId"], families[key]["latestPeriod"]), pair)
