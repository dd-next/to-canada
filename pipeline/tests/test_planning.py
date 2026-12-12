"""Cross-check the municipal planner against published observations and intentionally bad imports."""
import json
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "pipeline"))
from geo.planning import basket_class, transit_rows


def read(name):
    return json.loads((ROOT / name).read_text())


class PlanningTests(unittest.TestCase):
    def test_commuting_denominators(self):
        entries = read("src/data/planning-geography.json")["transit"]["counts"]
        self.assertEqual(len(entries), 143)
        self.assertEqual(entries["3520005"], [207680, 791470])
        self.assertEqual(entries["5921007"], [1520, 37620])
        self.assertTrue(all(pair is None or 0 <= pair[0] <= pair[1] > 0 for pair in entries.values()))
        shared = dict(ALT_GEO_CODE="3520005", REF_AREA="2021A00053520005", DATAFLOW="STC_CP:DF_CSD(1.3)",
                      FREQ="A5", TIME_PERIOD="2021", GEO_LEVEL="4", GENDER="1", STATISTIC="1",
                      TOPIC="17", RELEASE_DATE="2022-11-30", FLAG="")
        rows = [dict(shared, CHARACTERISTIC="2603", OBS_VALUE="800"),
                dict(shared, CHARACTERISTIC="2607", OBS_VALUE="", FLAG="x")]
        self.assertIsNone(transit_rows(rows, ["3520005"])["3520005"])
        rows[1].update(OBS_VALUE="0", FLAG="")
        self.assertEqual(transit_rows(rows, ["3520005"])["3520005"], [0, 800])
        rows[1].update(REF_AREA="2021S0503535")
        with self.assertRaises(ValueError):
            transit_rows(rows, ["3520005"])

    def test_economic_regions(self):
        regions = read("src/data/planning-geography.json")["economicRegions"]
        towns = read("src/data/municipalities.json")
        self.assertEqual(set(regions["byCsd"]), {p["csduid"] for p in towns})
        for code, region in regions["byCsd"].items():
            self.assertTrue(region.startswith(code[:2]))
            self.assertIn(region, regions["names"])
        self.assertEqual(regions["byCsd"]["5921007"], "5910")
        self.assertEqual(regions["byCsd"]["3510010"], "3515")

    def test_population_classes_and_core_baskets(self):
        self.assertEqual(basket_class("2021S0504999", 29999), "population under 30,000")
        self.assertEqual(basket_class("2021S0504999", 30000), "population 30,000 to 99,999")
        with self.assertRaises(ValueError):
            basket_class("2021A00055921007", 99863)
        data = read("src/data/municipal-baskets.json")
        self.assertEqual(len(data["byCsd"]), 68)
        self.assertNotIn("1314014", data["byCsd"])
        self.assertEqual(data["byCsd"]["5921007"], {"region": "49", "area": "2021S0503938", "population": 115459})
        self.assertEqual(data["regions"]["49"]["name"], "British Columbia, population 100,000 to 499,999")
        self.assertEqual(data["referenceHouseholdSize"], 4)
        for row in read("public/data/observations.json"):
            if row["metricId"].startswith("cost_mbm_") and row["period"] == data["referencePeriod"]:
                group = data["regions"].get(row["geo"]["id"])
                if group:
                    self.assertEqual(group["name"], row["geo"]["name"])
                    self.assertEqual(group["values"][row["metricId"][9:]], row["value"])
