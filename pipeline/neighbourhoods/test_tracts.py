"""Offline checks for tract geography, block measures and published snapshots."""
import json
import sys
import unittest
from pathlib import Path

from shapely.geometry import box, shape

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from neighbourhoods import tracts
from neighbourhoods.check import ROOT, TRACT_CITIES, profile_id, validate


def block(people, *fields):
    keys = {k for _, inputs, _ in tracts.ACCESS.values() for k in inputs}
    return {"DBPOP": str(people), **{"prox_idx_" + k: "0" if k in fields else ".." for k in keys}}


def snapshot(city):
    return json.loads((ROOT / f"public/data/neighbourhoods/{city}.json").read_text())


class TractTests(unittest.TestCase):
    def test_joint_access_counts_people_reaching_all_three_services(self):
        result = tracts.accessibility([block(10, "pharma", "grocery", "transit"),
                                       block(20, "pharma", "grocery"), block(70, "transit")], 100)
        self.assertEqual(result["carFree"]["value"], 10)
        self.assertEqual(result["transitAccess"]["value"], 80)
        self.assertEqual(result["grocery"]["value"], 30)
        self.assertEqual(result["pharmacy"]["value"], 30)
        self.assertEqual(result["healthAccess"]["value"], 0)

    def test_reject_unknown_codes_and_incomplete_population(self):
        for value in ("nan", "-1", "1.1", "x", ""):
            with self.assertRaises(ValueError):
                tracts.prox(value)
        for pop, expected in ((2, 3), (0, 0), (1.5, 1.5), (-1, 1)):
            with self.assertRaises(ValueError):
                tracts.accessibility([block(pop)], expected)

    def test_full_area_check_and_excluded_tracts(self):
        polygons = {"inside": box(0, 0, 1, 1), "crossing": box(1, 0, 2, 1)}
        areas = {"left": box(.2, .2, .9, .9), "right": box(1.1, .1, 1.2, .2)}
        self.assertEqual(tracts.assign_areas(polygons, areas, areas.keys(), {"crossing"}), {"left": "inside"})
        areas["left"] = box(.2, .2, 1.1, .9)  # representative point inside, polygon straddling both
        with self.assertRaisesRegex(ValueError, "Ambiguous"):
            tracts.assign_areas(polygons, areas, areas.keys(), set())

    def test_city_scope_and_internet_weights(self):
        populations = {"montreal": 1762949, "mississauga": 717961, "surrey": 568322, "burnaby": 249125,
                       "hamilton": 569353, "brampton": 656480, "london": 422324, "kitchener-waterloo": 256885,
                       "waterloo": 121436, "regina": 226404, "saskatoon": 266141, "st-johns": 103903}
        self.assertEqual(populations.keys(), TRACT_CITIES.keys())
        ids, no_dwellings, fire_maps = set(), set(), set()
        for city, population in populations.items():
            with self.subTest(city=city):
                data = snapshot(city)
                validate(data)
                if "fires" in data["definitions"]:
                    fire_maps.add(city)
                self.assertEqual(sum(r["metrics"]["population"]["value"] for r in data["neighbourhoods"]), population)
                for area in data["neighbourhoods"]:
                    self.assertTrue(shape(area["geometry"]).is_valid)
                    ids.add(area["id"])
                    metrics = area["metrics"]
                    if metrics["occupiedDwellings"]["value"] == 0:
                        no_dwellings.add(area["id"])
                        self.assertIsNone(metrics["broadband"]["value"])
                        self.assertIsNone(metrics["wired"]["value"])
                    else:
                        self.assertLessEqual(metrics["wired"]["value"], metrics["broadband"]["value"])
                    self.assertEqual(metrics["hospitals"]["value"],
                                     sum(a["sourceId"] == "tract-hospitals-2020" for a in area["amenities"]))
        self.assertEqual(len(ids), 1356)
        self.assertEqual(no_dwellings, {"ct-5370018-00"})
        self.assertEqual(fire_maps, {"montreal", "surrey", "regina", "saskatoon", "st-johns"})
        for code in tracts.CROSSING["st-johns"]:
            self.assertNotIn("ct-" + code.replace(".", "-"), ids)

    def test_city_specific_layers_and_missing_monitors(self):
        montreal = {n["id"]: n["metrics"] for n in snapshot("montreal")["neighbourhoods"]}
        self.assertEqual(montreal["ct-4620023-00"]["air"]["value"], 16)
        self.assertEqual(sum(m["air"]["value"] is not None for m in montreal.values()), 9)
        self.assertEqual(sum(m["roadSafety"]["value"] for m in montreal.values()), 1199)
        surrey = {n["id"]: n["metrics"] for n in snapshot("surrey")["neighbourhoods"]}
        self.assertEqual(surrey["ct-9330182-07"]["floodplain"]["value"], 91.1)
        self.assertEqual(surrey["ct-9330182-07"]["carFree"]["value"], .8)
        self.assertEqual(surrey["ct-9330182-07"]["wired"]["value"], 96.4)

    def test_parent_profiles(self):
        self.assertEqual(profile_id("waterloo"), "kitchener-waterloo")
        self.assertEqual(profile_id("surrey"), "vancouver")
        self.assertEqual(profile_id("brampton"), "toronto")
        self.assertEqual(profile_id("montreal"), "montreal")
        self.assertEqual(profile_id("ottawa"), "ottawa")


if __name__ == "__main__":
    unittest.main()
