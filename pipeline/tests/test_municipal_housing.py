"""Offline snapshot and ingestion checks for municipal housing."""
import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from housing.municipal import DIRECTORY, OUTPUT, SCOPE, parse


class MunicipalHousingTests(unittest.TestCase):
    def test_scope_and_units(self):
        snapshot = json.loads(OUTPUT.read_text())
        rows = snapshot["byCsd"]
        self.assertEqual(set(rows), {p["csduid"] for p in json.loads(DIRECTORY.read_text())})
        self.assertEqual(snapshot["released"], "2022-09-21")
        self.assertGreaterEqual(min(snapshot["retrieved"]), snapshot["released"])
        for row in rows.values():
            for key in ("ownerPercent", "renterPercent", "nonResponsePercent"):
                self.assertTrue(0 <= row[key] <= 100)
            for key in ("ownerMedian", "renterMedian"):
                self.assertIs(type(row[key]), int)
                self.assertGreaterEqual(row[key], 0)

    def test_published_values(self):
        rows = json.loads(OUTPUT.read_text())["byCsd"]
        self.assertEqual(rows["5923025"], dict(renterMedian=1220, ownerMedian=1820,
                         renterPercent=21.3, ownerPercent=21.0, nonResponsePercent=8.2))
        self.assertEqual(rows["6204020"]["ownerPercent"], 0)
        self.assertEqual(rows["6204020"]["nonResponsePercent"], 51.8)

    def test_ingest_guards(self):
        base = dict(SCOPE, ALT_GEO_CODE="5923025", REF_AREA="2021A00055923025", TNR_LF="8.2", FLAG="")
        rows = [dict(base, CHARACTERISTIC=code, NOTE=note, OBS_VALUE=value)
                for code, note, value in [("1470", "61", "21.0"), ("1472", "65", "1820"),
                                          ("1478", "61", "21.3"), ("1480", "65", "1220")]]
        self.assertEqual(parse(rows, ["5923025"])["5923025"]["renterMedian"], 1220)
        for change in [dict(TIME_PERIOD="2016"), dict(REF_AREA="2021A00055921007"),
                       dict(OBS_VALUE="101"), dict(FLAG="6"), dict(NOTE="65")]:
            with self.subTest(change=change), self.assertRaises(ValueError):
                parse([rows[0] | change, *rows[1:]], ["5923025"])
        for invalid in [rows[1:], rows + rows]:
            with self.assertRaises(ValueError):
                parse(invalid, ["5923025"])


if __name__ == "__main__":
    unittest.main()
