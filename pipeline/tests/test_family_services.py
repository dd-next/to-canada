"""Check the published family directory without contacting provincial services."""
import json
import sys
import unittest
from pathlib import Path

PIPELINE = Path(__file__).resolve().parents[1]
DATA = PIPELINE.parent / "src/data"
SNAPSHOT = DATA / "familyServices.json"


class FamilyServicesTests(unittest.TestCase):
    @unittest.skipUnless(SNAPSHOT.exists() or (PIPELINE / "family_services.py").exists(),
                         "Family services are absent from this branch")
    def test_published_directory(self):
        sys.path.insert(0, str(PIPELINE))
        from family_services import AB, BC

        release = json.loads(SNAPSHOT.read_text())
        places = release["places"]
        provinces = {row["id"]: row["province"] for row in json.loads((DATA / "municipalities.json").read_text())}
        self.assertEqual(places.keys(), BC | AB)
        if release["bcCare"] == "2026-11-20":
            self.assertEqual(places["nanaimo"]["childcare"], 178)
        self.assertEqual(places["banff"]["hospitals"], ["Mineral Springs Hospital"])
        if release["bcHospitals"] == "2026-12-01":
            self.assertEqual(places["ucluelet"]["hospitals"], [])
        for key, record in places.items():
            with self.subTest(place=key):
                self.assertEqual(provinces[key], "BC" if key in BC else "AB")
                self.assertGreater(record["schools"], 0)
                self.assertIsInstance(record["hospitals"], list)
                if key in BC:
                    self.assertGreaterEqual(record["childcare"], 0)
                else:
                    self.assertIsNone(record["childcare"])
