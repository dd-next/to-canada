"""Offline checks against the December 12, 2026 health data extraction."""
import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DATA = json.loads((ROOT / "src/data/health-access.json").read_text())


class HealthAccessTests(unittest.TestCase):
    def test_exact_provincial_coverage_and_intervals(self):
        self.assertEqual(set(DATA), set("BC AB SK MB ON QC NB NS PE NL".split()))
        for region in DATA.values():
            for key in ("provider", "difficulty", "unmet"):
                row = region[key]
                self.assertTrue(0 <= row["low"] <= row["value"] <= row["high"] <= 100)
        self.assertEqual(DATA["ON"]["provider"], {"low": 84.9, "value": 86.4, "high": 87.8})
        self.assertEqual(DATA["QC"]["difficulty"]["value"], 37.5)
        self.assertEqual(DATA["BC"]["unmet"]["value"], 25.6)

    def test_unavailable_waits_stay_missing(self):
        for key in ("CT", "MRI"):
            self.assertEqual({code for code, row in DATA.items() if row[key] is None}, {"QC", "NB", "NL"})
            for row in DATA.values():
                if row[key] is not None:
                    self.assertTrue(0 < row[key]["median"] <= row[key]["p90"])

    def test_wait_precision_and_exceptions(self):
        self.assertEqual(DATA["PE"]["MRI"]["p90"], 527.5)
        self.assertEqual(DATA["ON"]["CT"]["median"], 6)
        self.assertIn("Priority 4", DATA["MB"]["CT"]["exception"])
        self.assertIn("follow-up", DATA["ON"]["MRI"]["exception"])
        self.assertIsNone(DATA["ON"]["CT"]["exception"])
