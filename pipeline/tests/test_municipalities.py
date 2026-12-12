"""Offline checks for the supplemental municipal directory."""
import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from geo.municipalities import OUTPUT, PRINCIPAL, PRCODE, ROOT, selections


class MunicipalityTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.rows = json.loads(OUTPUT.read_text(encoding="utf-8"))

    def test_directory_identity_and_scope(self):
        existing = json.loads((ROOT / "public/data/places.json").read_text(encoding="utf-8"))
        keys = [p["id"] for p in self.rows + existing]
        codes = [p["csduid"] for p in self.rows] + [p["geo"]["principalCsd"]["id"] for p in existing]
        self.assertEqual(len(set(keys)), len(keys))
        self.assertEqual(len(set(codes)), len(codes))
        self.assertGreaterEqual(len(keys), 100)
        self.assertEqual({p["province"] for p in self.rows}, set(PRCODE.values()))
        self.assertEqual([(p["id"], p["csduid"]) for p in self.rows],
                         [(p["id"], p["csduid"]) for p in selections()])

    def test_principal_municipalities(self):
        existing = json.loads((ROOT / "public/data/places.json").read_text(encoding="utf-8"))
        populations = json.loads(PRINCIPAL.read_text(encoding="utf-8"))
        self.assertEqual(set(populations), {p["geo"]["principalCsd"]["id"] for p in existing})
        self.assertTrue(all(type(count) is int and count > 0 for count in populations.values()))
        self.assertEqual(populations["3520005"], 2794356)
        self.assertEqual(populations["6204003"], 7429)

    def test_schema_and_values(self):
        for row in self.rows:
            with self.subTest(place=row["id"]):
                self.assertEqual(set(row), {"id", "name", "province", "csduid", "lat", "lon", "population"})
                self.assertRegex(row["id"], r"^[a-z]+(-[a-z]+)*$")
                self.assertTrue(row["name"].strip())
                self.assertRegex(row["csduid"], r"^\d{7}$")
                self.assertEqual(row["province"], PRCODE[row["csduid"][:2]])
                self.assertTrue(41 < row["lat"] < 84 and -142 < row["lon"] < -52)
                self.assertIs(type(row["population"]), int)
                self.assertGreater(row["population"], 0)

    def test_census_counts_and_homonyms(self):
        lookup = {p["id"]: (p["csduid"], p["population"]) for p in self.rows}
        self.assertEqual(lookup["tofino"], ("5923025", 2516))
        self.assertEqual(lookup["red-deer"], ("4808011", 100844))
        self.assertEqual(lookup["thompson"], ("4622026", 13035))
        self.assertEqual(lookup["yarmouth"], ("1202006", 6829))
        self.assertEqual(lookup["kuujjuaq"], ("2499095", 2668))
        self.assertEqual(lookup["pond-inlet"], ("6204020", 1555))


if __name__ == "__main__":
    unittest.main()
