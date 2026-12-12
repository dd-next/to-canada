"""Offline checks against independent Census Profile and table cells."""
import json
import sys
import unittest
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from housing.affordability import TARGET, PREFIX, OUTPUT, PRINCIPAL_OUTPUT, parse_profile, cell


class AffordabilityTests(unittest.TestCase):
    def setUp(self):
        self.snapshot = json.loads(TARGET.read_text())
        self.rows = self.snapshot["byCsd"]

    def test_census_scope(self):
        known = json.loads(OUTPUT.read_text())["byCsd"] | json.loads(PRINCIPAL_OUTPUT.read_text())["byCsd"]
        self.assertEqual(self.rows.keys(), known.keys())
        self.assertEqual(len(known), 143)
        for stamp in self.snapshot["retrieved"].values():
            self.assertGreaterEqual(datetime.fromisoformat(stamp).date().isoformat(), "2022-09-23")
        for code, row in self.rows.items():
            for key in ("shortNonResponse", "need", "burden", "ownerNeed", "renterNeed", "subsidized"):
                self.assertTrue(0 <= row[key] <= 100)
            self.assertGreater(row["homeValue"], 0)
            for key in ("household", "single", "multiple", "individual", "family", "couple", "children", "oneParent"):
                if key == "couple" and code == "6204020":
                    self.assertEqual(row[key], [None, None])
                    continue
                before, after = row[key]
                self.assertTrue(before >= after > 0)
            for low, high in row["renters"].values():
                self.assertTrue(min(low, high) >= 0 and low % 5 == high % 5 == 0)

    def test_published_cells(self):
        toronto = self.rows["3520005"]
        self.assertEqual(toronto["household"], [84000, 74000])
        self.assertEqual(toronto["individual"], [39200, 36000])
        self.assertEqual(toronto["family"], [106000, 94000])
        self.assertEqual(toronto["children"], [130000, 113000])  # 98-10-0057-01, 2386.1.6
        self.assertEqual(toronto["renters"]["children"], [66370, 21550])  # 98-10-0255-01, 2386.3.6.1.2/3
        self.assertEqual((toronto["burden"], toronto["need"], toronto["homeValue"]), (32.5, 19.6, 900000))
        self.assertEqual(self.rows["6204003"]["subsidized"], 79.6)
        self.assertEqual(self.rows["5923025"]["household"], [85000, 75500])
        self.assertEqual(self.rows["5923025"]["need"], 18.1)
        self.assertEqual(self.rows["6204020"]["shortNonResponse"], 50.0)

    def test_published_percentages_and_input_guards(self):
        code = "3520005"
        base = dict(ALT_GEO_CODE=code, REF_AREA=PREFIX + code, PROV_TERR="35", FREQ="A5",
                    DATAFLOW="STC_CP:DF_CSD(1.3)", TIME_PERIOD="2021", GEO_LEVEL="4",
                    STATISTIC="4", GENDER="1", TOPIC="10", NOTE="", RELEASE_DATE="2022-09-21",
                    TNR_LF="4.7", TNR_SF="3.7", DECIMALS="1", FLAG="")
        row = dict(base, CHARACTERISTIC="1453", OBS_VALUE="32.5")
        need = dict(base, CHARACTERISTIC="1466", OBS_VALUE="19.6")
        self.assertEqual(parse_profile([row, need], [code], "4")[code]["1453"], 32.5)
        for key, value in dict(REF_AREA="2021S0503535", PROV_TERR="24", TIME_PERIOD="2020",
                               RELEASE_DATE="2022-07-13", DATAFLOW="STC_CP:DF_CSD(1.2)", NOTE="63",
                               STATISTIC="1", GENDER="2", FLAG="?", OBS_VALUE="101", TNR_LF="7").items():
            with self.subTest(field=key), self.assertRaises(ValueError):
                parse_profile([row | {key: value}, need], [code], "4")
        for invalid in ([row], [row, need, need]):
            with self.assertRaises(ValueError):
                parse_profile(invalid, [code], "4")

    def test_flags_override_data(self):
        self.assertIsNone(cell(["0", "x"], 0))
        self.assertIsNone(cell(["0", "..."], 0))
        self.assertEqual(cell(["0", ""], 0), 0)
        with self.assertRaises(ValueError):
            cell(["1", "?"], 0)


if __name__ == "__main__":
    unittest.main()
