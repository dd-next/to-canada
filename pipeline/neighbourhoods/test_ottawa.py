"""Offline checks for the Ottawa Neighbourhood Study map and column join."""
import json
import sys
import unittest
from pathlib import Path

from shapely.geometry import shape

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "pipeline"))
from neighbourhoods import ottawa


class OttawaTests(unittest.TestCase):
    def setUp(self):
        self.layers = {"columns": ["Polygon attribute", "Date published", "Date represented", "Source"], "rows": []}
        self.data = {"columns": ["id", "0", *sorted(ottawa.IDS, reverse=True)], "rows": []}
        for field, release, *_ in ottawa.METRICS.values():
            self.layers["rows"].append([field, ottawa.RELEASES[release][0], "May 11, 2021",
                                        "2021 Statistics Canada Census of Population"])
            self.data["rows"].append([field, "99", "NA", "0", *(["3"] * 114)])

    def test_id_join_skips_aggregate_and_distinguishes_zero(self):
        result = ottawa.census(self.layers, self.data)
        self.assertNotIn("0", result)
        self.assertIn("missingReason", result["3117"]["population"])
        self.assertEqual(result["3116"]["population"], {"value": 0})

    def test_changed_geography_or_release_fails(self):
        self.data["columns"][3] = "3117"
        with self.assertRaisesRegex(ValueError, "geography"):
            ottawa.census(self.layers, self.data)
        self.data["columns"][3] = "3116"
        self.layers["rows"][0][2] = "2016"
        with self.assertRaisesRegex(ValueError, "vintage"):
            ottawa.census(self.layers, self.data)

    def test_source_anchors_and_map(self):
        snapshot = json.loads((ROOT / "data/processed/neighbourhoods/ottawa.json").read_text())
        rows = {row["id"]: row for row in snapshot["neighbourhoods"]}
        self.assertEqual(set(rows), ottawa.IDS)
        self.assertEqual(rows["3001"]["name"], "Airport")
        self.assertEqual(rows["3001"]["metrics"]["population"]["value"], 315)
        self.assertIsNone(rows["3001"]["metrics"]["tenantShelter"]["value"])
        self.assertEqual(rows["3116"]["name"], "Westboro")
        self.assertEqual(rows["3116"]["metrics"]["population"]["value"], 12280)
        self.assertEqual(rows["3116"]["metrics"]["tenantShelter"]["value"], 1300)
        for key, missing in [("population", 6), ("tenantShelter", 11)]:
            self.assertEqual(sum(r["metrics"][key]["value"] is None for r in rows.values()), missing)
        for row in rows.values():
            geometry = shape(row["geometry"])
            self.assertTrue(geometry.is_valid and not geometry.is_empty)
            for polygon in getattr(geometry, "geoms", [geometry]):
                self.assertFalse(polygon.exterior.is_ccw)
        for source in snapshot["sources"]:
            self.assertIn(ottawa.TERMS, source["attribution"])
