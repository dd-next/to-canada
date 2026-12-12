"""Publication regressions for municipal Study data and detailed Census links."""
from pathlib import Path
import json
import os
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from common.contract import ROOT
from study import detailed_fields, municipal

PUBLIC = Path(os.environ.get("NORTHWARD_APP_DATA", ROOT / "public/data")) / "study"


def read(name):
    return json.loads((PUBLIC / f"{name}.json").read_text(encoding="utf-8"))


class MunicipalStudyTests(unittest.TestCase):
    def test_publish_every_csd_and_never_assign_an_ambiguous_campus(self):
        places = {p["id"]: p for p in municipal.places()}
        school_rows = read("schools")
        profiles = read("municipal")
        self.assertEqual(len(places), 112)
        self.assertEqual(len(profiles), len(places) * 5)
        csds = {p["geo"]["principalCsd"]["id"]: pid for pid, p in places.items()}
        for school in school_rows["schools"]:
            for c in school["campuses"]:
                if c["csdId"] in csds:
                    self.assertEqual(c["placeId"], csds[c["csdId"]])
                if c["placeId"] in places:
                    self.assertEqual(c["province"], places[c["placeId"]]["province"])
                    self.assertEqual(c["matchStatus"], "matched")
        for metric in ("study_dli_count", "study_dli_pgwp_count"):
            rows = {o["placeId"]: o for o in profiles if o["metricId"] == metric}
            self.assertEqual(set(rows), set(places))
            if school_rows["sourceUpdated"] == "2026-11-23":
                self.assertEqual(rows["nanaimo"]["value"], 5 if metric == "study_dli_count" else 1)
                self.assertIsNone(rows["bathurst"]["value"])
                self.assertIn("not_available", rows["bathurst"]["flags"])

    def test_suppressed_zero_and_absent_permits_stay_distinct(self):
        flows = read("permits")
        places = municipal.unpack(flows["municipal"])
        self.assertEqual(set(places), {p["id"] for p in municipal.places()})
        self.assertEqual(municipal.unpack(municipal.pack(places)), places)
        for series in places.values():
            self.assertEqual(series["population"]["sourceId"], "statcan-17-10-0155-01")
            self.assertEqual(len(series["monthly"]), len(flows["months"]))
        if flows["latestMonth"] == "2026-09" and flows["directoryDate"] == "2026-11-23":
            self.assertEqual(places["nanaimo"]["population"]["value"], 111845)
            self.assertIsNone(places["tofino"]["rolling12"][-1]["low"])
            self.assertEqual(places["red-deer"]["rolling12"][-1]["low"], 535)
            self.assertEqual(places["red-deer"]["rolling12"][-1]["high"], 630)
            for pid in ["dryden", "fort-frances", "kenora"]:
                item = places[pid]["multiCampus"][0]
                self.assertEqual((item["dliNumber"], item["low"], item["high"]), ("O19376986752", 405, 405))
                self.assertEqual(places[pid]["rolling12"][-1]["low"], 0)
                self.assertTrue(places[pid]["wideRange"])
            item = places["steinbach"]["rolling12"][-1]
            self.assertEqual((item["suppressedCells"], item["low"], item["high"]), (4, 0, 20))

    def test_census_links_and_missing_pairs(self):
        data = read("detailed-fields")
        occupations = read("occupation-fields")["byNoc"]
        detailed_fields.validate(data, occupations)
        self.assertIn(["31301", "51.38", 255630, 253793, 257480], data["pairs"])
        self.assertEqual(data["withoutPublishedPair"], ["85104"])
        self.assertEqual(len(data["pairs"]), 3771)
        with self.assertRaises(ValueError):
            detailed_fields.validate({**data, "pairs": data["pairs"] + data["pairs"][:1]}, occupations)
        with self.assertRaises(ValueError):
            detailed_fields.validate({**data, "pairs": data["pairs"][:50]}, occupations)

    def test_two_leading_lists_have_separate_denominators_and_no_duplicate_pairs(self):
        pairs = {("31301", f"51.0{i}"): (100-i, None, None) for i in range(8)}
        result = detailed_fields.leading(pairs)
        self.assertEqual(len(result), 8)  # each field still has one associated occupation
        self.assertEqual(len(set(tuple(row[:2]) for row in result)), len(result))
