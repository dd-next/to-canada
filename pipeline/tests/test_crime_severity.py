"""Offline regression checks for the police-reported crime severity supplement."""
import copy
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import safety


class CrimeSeverityTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.snapshot, cls.services = safety.read(safety.OUTPUT), safety.read(safety.SERVICES)
        cls.areas = cls.snapshot["areas"]
        cls.places, cls.metros, cls.links = safety.geography()

    def test_coverage_and_provenance(self):
        safety.validate(self.snapshot, self.services)
        self.assertEqual((len(self.places), len(self.metros), len(set(self.metros.values()))), (143, 38, 37))
        self.assertEqual(len(self.services), 133)
        self.assertEqual(len({k[:2] for k in self.links}), 13)
        self.assertEqual(len(self.areas), 53)
        self.assertEqual(len(self.snapshot["tables"]), 9)

    def test_july_2026_sample_against_table_35100026(self):
        if self.snapshot["tables"][safety.MAIN]["released"] != "2026-07-22":
            self.skipTest("Spot checks are specific to the July 2026 edition")
        self.assertEqual(self.snapshot["years"], list(range(2020, 2026)))
        canada = self.areas[safety.CANADA]
        self.assertEqual(canada["points"][-1], [75.01, 97.19, 66.78])
        self.assertEqual(canada["change"], [-4.86, -4.17, -5.26])
        self.assertEqual(self.areas["2021A000262"]["points"][-1][0], 461.22)
        toronto = self.areas["2021A003535535"]
        self.assertEqual(toronto["points"][-1], [54.99, 71.57, 48.82])
        self.assertEqual(toronto["change"], [-7.47, -13.72, -3.38])
        self.assertEqual(self.services["2021A002535304"]["points"][-1][0], 59.98)

    def test_service_baseline_and_separate_namespaces(self):
        baseline = safety.read(safety.DATA / "municipal-safety.json")
        self.assertEqual(len(baseline), 34)
        for pid, old in baseline.items():
            service = self.services[self.links[self.places[pid]][0]]
            self.assertEqual(service["name"], old["service"])
            if self.snapshot["tables"][service["table"]]["released"] == "2026-07-22":
                self.assertEqual([p[0] for p in service["points"][-2:]], [old["2024"], old["2025"]])
        for pid in ("tofino", "ucluelet", "golden", "jasper"):
            self.assertIn(", rural [", self.links[self.places[pid]][1])
        self.assertNotIn(self.places["churchill"], self.links)
        self.assertEqual(self.links[self.places["fernie"]][0], "2021A002559043")
        self.assertFalse(self.areas.keys() & self.services.keys())

    def test_shared_metro_and_published_parts(self):
        for pid in ("ottawa", "gatineau"):
            self.assertEqual(self.metros[self.places[pid]], "2021A0035505")
        for code in ("24505", "35505"):
            self.assertIn("part", self.areas[safety.METRO + code]["name"])
        self.assertNotIn(self.places["iqaluit"], self.metros)
        self.assertNotIn(self.places["whitehorse"], self.metros)
        self.assertEqual(self.metros[self.places["nanaimo"]], "2021A003559938")

    def test_unpublished_or_discontinuous_years_are_gaps(self):
        for row, first_year in ((self.areas["2021A003559938"], 2021),
                                (self.services["2021A002560703"], 2023),
                                (self.services["2021A002547756"], 2023)):
            for year, point in zip(self.snapshot["years"], row["points"]):
                if year < first_year:
                    self.assertEqual(point, [None] * 3)

    def test_suppression_zero_and_unexpected_cells(self):
        row = dict(STATUS="", SYMBOL="", TERMINATED="", UOM="Index", SCALAR_FACTOR="units", VALUE="0")
        self.assertEqual(safety.value(row, False), 0)
        for status in ("..", "...", "x", "X", "F"):
            self.assertIsNone(safety.value(dict(row, STATUS=status), False))
        for bad in (dict(VALUE=""), dict(VALUE="nan"), dict(STATUS="?"), dict(UOM="Number"), dict(VALUE="-1")):
            with self.assertRaises(ValueError):
                safety.value({**row, **bad}, False)

    def test_reject_bad_coverage_and_release(self):
        for field in ("change", "points"):
            revised = copy.deepcopy(self.snapshot)
            revised["areas"][safety.CANADA][field].pop()
            with self.assertRaises(ValueError):
                safety.validate(revised, self.services)
        revised = copy.deepcopy(self.snapshot)
        revised["tables"][safety.MAIN]["released"] = "2099-01-01"
        with self.assertRaises(ValueError):
            safety.validate(revised, self.services)

    def test_publisher_errors_keep_both_files_and_dates(self):
        paths = [safety.OUTPUT, safety.SERVICES]
        before = [p.read_bytes() for p in paths]
        with patch.object(safety, "fetch_json", side_effect=ValueError("invalid catalogue")):
            with self.assertRaisesRegex(ValueError, "invalid catalogue"):
                safety.refresh()
        self.assertEqual([p.read_bytes() for p in paths], before)
