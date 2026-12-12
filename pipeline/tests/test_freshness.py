"""Malformed publisher metadata must never establish freshness."""
import contextlib
import io
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import freshness

STATCAN = {'id': 'statcan-11-10-0066-01', 'tableId': '11-10-0066-01', 'releaseDate': '2026-04-29', 'referencePeriod': '2025'}
IRCC = {'id': 'ircc-pr-cma', 'tableId': 'dataset f7e5498e-0ad8-4417-85c9-9b8aff9b9eda', 'releaseDate': '2026-10-20', 'referencePeriod': '2015-01 to 2026-08'}

class FreshnessIntegrity(unittest.TestCase):
    def test_regulation_pages_are_never_current_and_old_reads_are_review_due(self):
        from datetime import date, timedelta
        old = {'id': 'reg-ece-bc', 'retrievedAt': (date.today() - timedelta(days=200)).isoformat()}
        fresh = {'id': 'reg-ece-bc', 'retrievedAt': (date.today() - timedelta(days=10)).isoformat()}
        for source in (old, fresh, {'id': 'reg-ece-bc'}):
            self.assertEqual(freshness.check(source)['status'], 'manual_update_required')
        self.assertIn('Review due', freshness.check(old)['note'])
        self.assertIn('Review due', freshness.check({'id': 'reg-ece-bc'})['note'])
        self.assertNotIn('Review due', freshness.check(fresh)['note'])

    def test_older_cmhc_catalog_does_not_confirm_current_edition(self):
        with patch.object(freshness, "fetch_text", return_value="rmr-canada-2025-en.xlsx"):
            result = freshness.check_cmhc({"id": "cmhc-rms-2026", "url": "https://example.com"})
            self.assertEqual(result["status"], "unknown")

    def test_embedded_neighbourhood_sources_are_discovered_once(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            city = root / "neighbourhoods"
            city.mkdir()
            (city / "sources.json").write_text('[{"id":"a","retrievedAt":"2026-01-01"}]')
            (city / "test.json").write_text('{"sources":[{"id":"b"},{"id":"a","retrievedAt":"2026-02-01"}]}')
            with patch.object(freshness, "PROCESSED", root):
                records = freshness.load_sources()
                self.assertEqual(len(records), 2)
                self.assertEqual({r["id"]: r.get("retrievedAt") for r in records}, {"a": "2026-02-01", "b": None})

    def test_statcan_empty_success_is_unknown(self):
        with patch.object(freshness, 'fetch_json', return_value=[{'status': 'SUCCESS', 'object': {}}]):
            self.assertEqual(freshness.check_statcan(STATCAN)['status'], 'unknown')

    def test_invalid_or_older_release_is_not_current(self):
        for release in ('2026-99-99', '2025-04-29'):
            with patch.object(freshness, 'fetch_json', return_value=[{'status': 'SUCCESS', 'object': {'releaseTime': release, 'cubeEndDate': '2025-01-01'}}]):
                self.assertEqual(freshness.check_statcan(STATCAN)['status'], 'unknown')

    def test_ircc_without_update_date_is_unknown(self):
        with patch.object(freshness, 'ckan', return_value={'resources': []}):
            self.assertEqual(freshness.check_ircc(IRCC)['status'], 'unknown')

    def test_failed_check_retains_last_success_and_fails_runner(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            (root / 'freshness.json').write_text(json.dumps([{'sourceId': STATCAN['id'], 'lastSuccessfulCheckAt': '2026-10-01T12:00:00Z'}]))
            with patch.object(freshness, 'PROCESSED', root), patch.object(freshness, 'load_sources', return_value=[STATCAN]), patch.object(freshness, 'check', return_value=freshness.result(STATCAN, 'unknown', None, None, 'Missing date')), patch.dict(os.environ, {'NORTHWARD_APP_DATA': str(root)}), contextlib.redirect_stdout(io.StringIO()):
                self.assertEqual(freshness.main(), 2)
            result = json.loads((root / 'freshness.json').read_text())[0]
            self.assertEqual(result['lastSuccessfulCheckAt'], '2026-10-01T12:00:00Z')
            self.assertEqual(result['status'], 'unknown')
            self.assertIn('checkedAt', result)

if __name__ == '__main__':
    unittest.main()
