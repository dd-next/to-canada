"""Regression tests for the staged continuity check and retained history."""
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import refresh
from indicator_history import compare, stage_history, HISTORY

RENT = {"placeId": "calgary", "metricId": "rent_asking_1br", "sourceId": "rent",
        "geo": {"name": "Calgary", "id": "825"}, "value": 1600.0, "period": "2026-Q1"}
METRICS = {RENT["metricId"]: {"id": RENT["metricId"], "unit": "CAD_month"},
           "lfs_employment_rate": {"id": "lfs_employment_rate", "unit": "percent"}}


class IndicatorTests(unittest.TestCase):
    def test_record_revision_without_crossing_source_or_geography(self):
        revised = {**RENT, "value": 1590}
        change, = compare([RENT], [revised], METRICS)
        self.assertEqual((change["previous"], change["value"]), (1600, 1590))
        self.assertEqual(change["previousPeriod"], change["period"])
        for altered in ({"sourceId": "survey"}, {"geo": {"name": "Province", "id": "48"}},
                        {"value": None}, {"flags": ["suppressed"]}, {"methodology": "New scope"}):
            self.assertEqual(compare([RENT], [{**revised, **altered}], METRICS), [])
        self.assertEqual(compare([RENT], [{**RENT, "period": "2026-Q2"}], METRICS), [])
        next_quarter = {**RENT, "period": "2026-Q2", "value": 1725}
        self.assertEqual(compare([RENT], [next_quarter, RENT], METRICS)[0]["value"], 1725)

    def test_block_observation_spikes_or_losses_and_regression(self):
        rates = {**RENT, "metricId": "lfs_employment_rate", "value": 64}
        places = [{**RENT, "placeId": str(i)} for i in range(8)]
        for before, after in [([RENT], [{**RENT, "value": 4500}]), ([rates], [{**rates, "value": 6.4}]),
                              ([RENT], [{**RENT, "period": "2025-Q4"}]), (places, places[:3]),
                              ([RENT], [RENT, RENT]), ([RENT], [{**RENT, "value": float("nan")}])]:
            with self.subTest(after=after), self.assertRaises(ValueError):
                compare(before, after, METRICS)

    def test_blocked_weekly_promotion_keeps_previous_values_and_time(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            processed, app = root / "data/processed", root / "public/data"
            processed.mkdir(parents=True)
            app.mkdir(parents=True)
            (app / "observations.json").write_text(json.dumps([RENT]))
            (app / "metrics.json").write_text(json.dumps(list(METRICS.values())))
            (app / HISTORY).write_text("[]")
            (processed / "refresh-status.json").write_text('{"lastSuccessfulUpdateAt": "2026-12-01"}')

            def command(args, **kwargs):
                if args[-1].endswith("build_app_data.py"):
                    staged = Path(kwargs["env"]["NORTHWARD_APP_DATA"])
                    (staged / "observations.json").write_text(json.dumps([{**RENT, "value": 4500}]))
                return subprocess.CompletedProcess(args, 0)

            with patch.object(refresh, "ROOT", root), patch.object(refresh.subprocess, "run", side_effect=command), \
                    patch.object(sys, "argv", ["refresh.py", "--domains", "geo"]):
                self.assertEqual(refresh.main(), 2)
            report = json.loads((app / "refresh-status.json").read_text())
            self.assertEqual(report["lastSuccessfulUpdateAt"], "2026-12-01")
            self.assertEqual(report["errors"][0]["step"], "statistical continuity")
            self.assertEqual(json.loads((app / "observations.json").read_text()), [RENT])
            self.assertEqual((app / HISTORY).read_text(), "[]")

    def test_history_keeps_most_recent_52_batches_only(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            old, new = root / "old", root / "new"
            old.mkdir()
            new.mkdir()
            (old / "observations.json").write_text(json.dumps([RENT]))
            (old / "metrics.json").write_text(json.dumps(list(METRICS.values())))
            (new / "observations.json").write_text(json.dumps([{**RENT, "value": 1750}]))
            (new / "metrics.json").write_text(json.dumps(list(METRICS.values())))
            (old / HISTORY).write_text(json.dumps([{"observedAt": str(i)} for i in range(52)]))
            stage_history(old, new, "2026-12-15")
            history = json.loads((new / HISTORY).read_text())
            self.assertEqual(len(history), 52)
            self.assertEqual(history[0]["changes"][0]["value"], 1750)
            self.assertEqual(history[-1]["observedAt"], "50")


if __name__ == "__main__":
    unittest.main()
