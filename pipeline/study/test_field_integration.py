"""A scheduled refresh must never download the static 22 GB Census table."""
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from study import check, occupation_fields, run


class CensusRefreshTests(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.public = Path(__file__).resolve().parents[2] / "public/data"
        (self.root / "study").mkdir()
        (self.root / "work").mkdir()
        directory = (self.public / "occupations.json").read_text()
        (self.root / "work/occupations.json").write_text(directory)
        self.bundle = json.loads((self.public / "study/occupation-fields.json").read_text())
        self.sources = [{"id": occupation_fields.SOURCE_ID}, {"id": occupation_fields.ALT_ID}]
        (self.root / "study/sources.json").write_text(json.dumps([*self.sources, {"id": "ircc-dli"}]))
        self.path = self.root / "study/occupation-fields.json"
        self.path.write_text(json.dumps(self.bundle))
        processed = patch.object(run, "PROCESSED", self.root)
        processed.start()
        self.addCleanup(processed.stop)

    def test_regular_refresh_reuses_data_and_both_source_records(self):
        with patch.object(occupation_fields, "build", return_value=(self.bundle, self.sources)) as build:
            self.assertEqual(run.census_snapshot(False), (self.bundle, self.sources))
            build.assert_not_called()
            run.census_snapshot(True)
            build.assert_called_once_with()

    def test_scheduled_refresh_fails_if_static_sources_are_missing(self):
        (self.root / "study/sources.json").unlink()
        with patch.dict("os.environ", {"NORTHWARD_REFRESH": "1"}), patch.object(occupation_fields, "build") as build:
            with self.assertRaisesRegex(ValueError, "static Census"):
                run.census_snapshot(False)
            build.assert_not_called()

    def test_reuse_and_publication_reject_truncated_or_incorrect_coverage(self):
        def verify_public(census):
            directory = json.loads((self.public / "study/pgwp-fields.json").read_text())
            report = json.loads((self.public / "study/match-report.json").read_text())["fields"]
            sources = {s["id"]: s for s in json.loads((self.public / "sources.json").read_text())}
            check.validate_fields(self.public, directory, census, report, sources)

        coverage = self.bundle["coverage"]
        sample = {n: self.bundle["byNoc"][n] for n in ("31301", "33102")}
        for bad in ({**self.bundle, "byNoc": sample, "coverage": {**coverage, "unitGroups": 2}},
                    {**self.bundle, "coverage": {**coverage, "unitGroups": coverage["unitGroups"] - 1}},
                    {**self.bundle, "coverage": {**coverage, "excludedOccupationAggregates": []}}):
            self.path.write_text(json.dumps(bad))
            with patch.object(occupation_fields, "build") as build:
                with self.assertRaisesRegex(ValueError, "static Census"):
                    run.census_snapshot(False)
                build.assert_not_called()
            with self.assertRaisesRegex(ValueError, "static Census"):
                verify_public(bad)


if __name__ == "__main__":
    unittest.main()
