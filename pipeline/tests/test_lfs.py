"""Offline checks for Labour Force Survey geography and insight coverage."""
import json
import sys
import unittest
from pathlib import Path
from statistics import median

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from common.contract import load_places
from work import insights, lfs


class LabourForceSurveyTests(unittest.TestCase):
    def test_published_short_code_and_canonical_code_match_same_cma(self):
        place = {"id": "st-johns", "geo": {"cma": {"id": "001"}}}
        for raw in ("2021S05031", "2021S0503001"):
            ref = lfs._cma_geo(place, lfs.CMA_NAMES[place["id"]], raw)
            self.assertEqual((ref["id"], ref["dguid"]), ("001", raw))
        for wrong in ("2021S0503031", "2021S0504001", "001"):
            with self.assertRaisesRegex(ValueError, "geography mismatch"):
                lfs._cma_geo(place, lfs.CMA_NAMES[place["id"]], wrong)

    def test_snapshot_and_labour_charts_match_verified_geographies(self):
        places = {p["id"]: p["geo"] for p in load_places()}
        rates = {}
        for filename in ("observations", "series"):
            for row in json.loads((insights.WORK / f"{filename}.json").read_text()):
                if row["sourceId"] != lfs.SRC[lfs.T_CMA] or row["geo"]["level"] != "cma":
                    continue
                pid = row["placeId"]
                self.assertEqual(row["geo"]["id"], places[pid]["cma"]["id"], pid)
                if row["metricId"] == "lfs_unemployment_rate" and row.get("value") is not None:
                    rates[pid] = row["value"]
        labour = next(i for i in insights.build() if i["id"] == "work-labour")
        metrics = {m["id"]: m for m in lfs.metrics()}
        for finding in labour["findings"]:
            self.assertTrue(metrics[finding["metricId"]]["mapLayer"])
        chart = next(c for c in labour["charts"] if c["id"] == "unemployment-ranked")
        plotted = {p["placeId"]: p["y"] for p in chart["series"][0]["points"]}
        self.assertEqual(plotted, rates)
        self.assertIn("st-johns", plotted)
        self.assertNotIn("ottawa", plotted)
        self.assertIn(f"{median(rates.values()):.1f}%", labour["findings"][0]["detail"])
        for finding in labour["findings"]:
            self.assertTrue(set(finding["placeIds"]) <= set(labour["relatedPlaceIds"]))


if __name__ == "__main__":
    unittest.main()
