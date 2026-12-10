"""A scheduled refresh must never download the static 22 GB Census table."""
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from study import run


class CensusRefreshTests(unittest.TestCase):
    def test_regular_refresh_reuses_data_and_both_source_records(self):
        bundle = {"period": "2021", "byNoc": {"31301": {"college": {}, "bachelors": {}}}}
        sources = [{"id": "statcan-98-10-0447-01"}, {"id": "statcan-cip-2021-alternative"}]
        with TemporaryDirectory() as temp, patch.object(run, "PROCESSED", Path(temp)), \
                patch.object(run.occupation_fields, "build") as build:
            study = Path(temp) / "study"
            study.mkdir()
            (study / "occupation-fields.json").write_text(json.dumps(bundle))
            (study / "sources.json").write_text(json.dumps([*sources, {"id": "ircc-dli"}]))
            self.assertEqual(run.census_snapshot(False), (bundle, sources))
            build.assert_not_called()
            run.census_snapshot(True)
            build.assert_called_once_with()

    def test_scheduled_refresh_fails_if_static_sources_are_missing(self):
        with TemporaryDirectory() as temp, patch.object(run, "PROCESSED", Path(temp)), \
                patch.dict("os.environ", {"NORTHWARD_REFRESH": "1"}), patch.object(run.occupation_fields, "build") as build:
            with self.assertRaisesRegex(ValueError, "static Census"):
                run.census_snapshot(False)
            build.assert_not_called()


if __name__ == "__main__":
    unittest.main()
