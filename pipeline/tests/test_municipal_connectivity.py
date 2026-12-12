"""Offline municipal broadband coverage and weighting checks."""
import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from geo.connectivity import DATA, aggregate


class ConnectivityTest(unittest.TestCase):
    def test_scope(self):
        places = json.loads((DATA / "municipalities.json").read_text())
        rows = json.loads((DATA / "municipal-connectivity.json").read_text())
        expected = {p["csduid"] for p in places if p["province"] in ("BC", "AB")}
        self.assertEqual({r["csduid"] for r in rows}, expected)
        self.assertEqual(len(rows), len(expected))
        for row in rows:
            self.assertGreater(row["occupied"], 0)
            self.assertTrue(0 <= row["wired"] <= row["combined"] <= row["occupied"])
        tofino = next(r for r in rows if r["csduid"] == "5923025")
        self.assertEqual(tofino["occupied"], 945)
        self.assertAlmostEqual(tofino["combined"], 927.529, places=3)
        self.assertAlmostEqual(tofino["wired"], 865.2825, places=3)

    def weighted(self, data):
        weights = iter([["PHH_ID", "DBUID_Ididu", "URDwell2021_RH2021"],
                        ["a", "1", "2.5"], ["b", "1", "1.5"], ["c", "2", "5"]])
        speeds = iter([["PHH_ID", "Combined_50_10_Combine", "Wired_50_10_Filaire"], *map(list, data)])
        totals = {"town": [0, 0, 0]}
        aggregate(weights, speeds, {"1": "town"}, totals)
        return totals["town"]

    def test_weighting_by_id(self):
        self.assertEqual(self.weighted(["b10", "a11"]), [4, 4, 2.5])

    def test_invalid_coverage(self):
        for data in [["b10"], ["b10", "a11", "a11"], ["b01", "a11"]]:
            with self.assertRaises(ValueError):
                self.weighted(data)


if __name__ == "__main__":
    unittest.main()
