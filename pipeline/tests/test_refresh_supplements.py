"""Independent refreshes can fail or change without dating the old observations as new."""
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from refresh_supplements import Job, job_status, validate_change


class SupplementRefreshTests(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.target = Path(tmp.name)
        self.stage = self.target / "inputs"
        self.stage.mkdir()
        self.job = Job("demo", "Test", (), ("a.json", "b.json"))
        self.previous = {"lastSuccessfulCheckAt": "2025-01-01T00:00:00+00:00"}
        for name in self.job.files:
            (self.target / name).write_text('{"value": 42, "retrieved": "old"}')
            (self.stage / name).write_text('{"value": 43, "retrieved": "new"}')

    def attempt(self, run=lambda: None, job=None):
        return job_status(job or self.job, self.target, self.stage, self.previous, {}, run)

    def test_bad_response_retains_entire_pair_and_success_date(self):
        (self.stage / "b.json").write_text("oops")
        result = self.attempt()
        self.assertEqual(result["status"], "failed")
        self.assertEqual(result["lastSuccessfulCheckAt"], self.previous["lastSuccessfulCheckAt"])
        self.assertEqual(json.loads((self.target / "a.json").read_text())["value"], 42)

    def test_forbidden_url_redacted(self):
        def fail():
            raise subprocess.CalledProcessError(1, "python", stderr="HTTP 403 for https://example.com/?signature")
        result = self.attempt(fail)
        self.assertIn("403", result["detail"])
        self.assertNotIn("signature", str(result))
        self.assertEqual(result["lastSuccessfulCheckAt"], self.previous["lastSuccessfulCheckAt"])

    def test_unchanged_receipt_does_not_change_observation_retrieval_date(self):
        for name in self.job.files:
            (self.stage / name).write_text('{"value": 42, "retrieved": "new"}')
        self.assertEqual(self.attempt()["status"], "current")
        self.assertEqual(json.loads((self.target / "b.json").read_text())["retrieved"], "old")

    def test_manual_review_and_automatic_update(self):
        pending = Job("demo", "Test", (), self.job.files, True)
        self.assertEqual(self.attempt(job=pending)["status"], "review")
        self.assertEqual(json.loads((self.target / "a.json").read_text())["value"], 42)
        self.assertEqual(self.attempt()["status"], "updated")
        self.assertEqual(json.loads((self.target / "b.json").read_text())["value"], 43)

    def test_changed_directory_that_loses_coverage_keeps_previous_success(self):
        name = "familyServices.json"
        job = Job("services", "Local directories", (), (name,))
        before = (Path(__file__).resolve().parents[2] / "src/data" / name).read_bytes()
        (self.target / name).write_bytes(before)
        for place, key, replacement in [
            ("banff", "hospitals", []), ("nanaimo", "hospitals", [" "]),
            ("canmore", "hospitals", ["Unknown hospital"]), ("tofino", "childcare", 0),
            ("tofino", "childcare", None), ("red-deer", "childcare", 0), ("whistler", "schools", 0),
        ]:
            with self.subTest(place=place, key=key, value=replacement):
                changed = json.loads(before)
                changed["places"][place][key] = replacement
                (self.stage / name).write_text(json.dumps(changed))
                record = self.attempt(job=job)
                self.assertEqual(record["status"], "failed")
                self.assertEqual(record["lastSuccessfulCheckAt"], self.previous["lastSuccessfulCheckAt"])
                self.assertEqual((self.target / name).read_bytes(), before)
        # Previously empty lists and unavailable counts remain distinct.
        (self.stage / name).write_bytes(before)
        self.assertEqual(self.attempt(job=job)["status"], "current")

    def test_do_not_mix_releases(self):
        job = Job("baskets", "Baskets", (), ("demo.json",))
        with self.assertRaises(ValueError):
            validate_change(job, {"releaseDate": "2026-04-29"}, {"releaseDate": "2027-04-29"},
                            {"statcan-11-10-0066-01": {"releaseDate": "2026-04-29"}})
