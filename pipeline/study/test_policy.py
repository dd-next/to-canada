from datetime import date
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import freshness
from study import dli, policy


class StudyPolicyTests(unittest.TestCase):
    def test_changed_page_requires_review_without_moving_human_review_date(self):
        source = json.loads(policy.RECORDS.read_text())["sources"][0]
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            records = root / "records.json"
            records.write_text(json.dumps({"reviewedOn": "2026-12-10", "sources": [source]}))
            page = root / "source.html"
            page.write_text("<gcds-date-modified>2026-12-11</gcds-date-modified>")
            with patch.object(policy, "RECORDS", records), patch.object(policy, "fetch", return_value=page), \
                    patch.object(policy, "meta_for", return_value={"retrievedAt": "2026-12-12T00:00:00Z"}):
                claims, sources = policy.build()
                self.assertTrue(claims[0]["needsReview"])
                self.assertEqual(claims[0]["checkedAt"], "2026-12-10")
                self.assertEqual(claims[0]["reviewDue"], "2027-03-10")
                self.assertEqual(sources[0]["status"], "partial")
                page.write_text(f"<gcds-date-modified>{source['modified']}</gcds-date-modified>")
                with self.assertRaisesRegex(ValueError, "evidence missing"):
                    policy.build()

    def test_unchanged_edition_expires_on_review_date(self):
        source = json.loads(policy.RECORDS.read_text())["sources"][0]
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            records = root / "records.json"
            records.write_text(json.dumps({"reviewedOn": "2026-12-10", "sources": [source]}))
            page = root / "source.html"
            quotes = " ".join(quote for claim in source["claims"] for quote in claim["quotes"])
            page.write_text(f"<gcds-date-modified>{source['modified']}</gcds-date-modified> {quotes}")
            with patch.object(policy, "RECORDS", records), patch.object(policy, "fetch", return_value=page), \
                    patch.object(policy, "meta_for", return_value={"retrievedAt": "2027-03-09T00:00:00Z"}):
                for day, expired in ((9, False), (10, True)):
                    claims, sources = policy.build(as_of=date(2027, 3, day))
                    self.assertEqual(claims[0]["needsReview"], expired)
                    self.assertEqual(sources[0]["status"], "partial" if expired else "ok")

    def test_unavailable_directory_never_counts_as_current(self):
        source = {"id": "ircc-dli", "releaseDate": "2026-11-23", "title": "IRCC DLI list"}
        with patch.object(dli, "read_directory", side_effect=ValueError("table absent")):
            self.assertEqual(freshness.check(source)["status"], "failed")
        with patch.object(dli, "read_directory", return_value=("2026-11-24", "", [], "")):
            self.assertEqual(freshness.check(source)["status"], "newer_available")
