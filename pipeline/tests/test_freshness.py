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
        for release in ('2026-99-99', '2025-04-29', '2099-01-01'):
            with patch.object(freshness, 'fetch_json', return_value=[{'status': 'SUCCESS', 'object': {'productId': 11100066, 'releaseTime': release, 'cubeEndDate': '2025-01-01'}}]):
                self.assertEqual(freshness.check_statcan(STATCAN)['status'], 'unknown')

    def test_statcan_wrong_table_cannot_verify_a_matching_date(self):
        obj = {'productId': 98100014, 'releaseTime': STATCAN['releaseDate'], 'cubeEndDate': '2025-01-01'}
        with patch.object(freshness, 'fetch_json', return_value=[{'status': 'SUCCESS', 'object': obj}]):
            self.assertEqual(freshness.check_statcan(STATCAN)['status'], 'unknown')

    def test_ircc_pgwp_conditions_can_change_without_a_new_publication_date(self):
        source = {"id": "ircc-pgwp-fields", "releaseDate": "2026-11-23", "url": "https://www.canada.ca/"}
        current = {"cip": "01.0000", "pgwpEligibility": "Your CIP code is eligible."}
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            (root / "study").mkdir()
            (root / "study/pgwp-fields.json").write_text(json.dumps({"rows": [current]}))
            with (patch.object(freshness, "PROCESSED", root), patch.object(freshness, "fetch"),
                  patch("study.fields.parse_page") as parse):
                parse.return_value = (source["releaseDate"], [current])
                self.assertEqual(freshness.check(source)["status"], "current")
                parse.return_value = (source["releaseDate"], [dict(current, pgwpEligibility="Condition changed")])
                self.assertEqual(freshness.check(source)["status"], "unknown")
                parse.return_value = (source["releaseDate"], [])
                self.assertEqual(freshness.check(source)["status"], "failed")

    def test_ircc_campus_and_program_changes_under_same_page_date_need_review(self):
        source = {"id": "ircc-dli", "releaseDate": "2026-11-23", "downloadUrl": "https://www.canada.ca/dli.json"}
        campus = {"province": "ON", "campus": "Main", "pgwpListed": True, "pgwpPrograms": [{"text": "Yes"}]}
        row = dict(campus, dliNumber="O123", name="Example College", city="London")
        school = {"dliNumber": row["dliNumber"],
                  "campuses": [dict(campus, institutionName=row["name"], sourceCity=row["city"])]}
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            (root / "study").mkdir()
            (root / "study/schools.json").write_text(json.dumps({"schools": [school]}))
            with patch.object(freshness, "PROCESSED", root), patch("study.dli.read_directory") as read:
                for change in ({}, {"campus": "New"}, {"pgwpListed": False}, {"pgwpPrograms": []}, {"city": "Ottawa"}):
                    read.return_value = (source["releaseDate"], None, [dict(row, **change)], source["downloadUrl"])
                    with self.subTest(change=change):
                        self.assertEqual(freshness.check(source)["status"], "unknown" if change else "current")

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


class MunicipalFreshness(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.sources = {s["id"]: s for s in freshness.load_sources() if freshness.municipal_provider(s)}

    def probe(self, source, response):
        with patch.object(freshness, "fetch") as download:
            download.return_value.read_text.return_value = json.dumps(response)
            row = freshness.check(source)
            if download.called:
                self.assertEqual(download.call_args.kwargs["max_age_days"], 0)
                self.assertEqual(download.call_args.kwargs["suffix"], ".freshness.json")
            return row

    def test_socrata_uses_only_rows_updated_in_utc_for_the_same_view(self):
        from datetime import datetime, timezone
        for city in ("calgary", "edmonton", "winnipeg"):
            source = next(s for sid, s in self.sources.items() if sid.startswith(city + "-"))
            stamp = int(datetime.fromisoformat(source["releaseDate"]).replace(tzinfo=timezone.utc).timestamp())
            view = {"id": source["tableId"], "name": source["title"], "rowsUpdatedAt": stamp, "viewLastModified": stamp + 90000}
            with self.subTest(city=city):
                row = self.probe(source, view)
                self.assertEqual(row["status"], "current")
                self.assertEqual(row["ourPeriod"], source["referencePeriod"])
                self.assertIsNone(row["latestPeriod"])
                self.assertEqual(self.probe(source, dict(view, rowsUpdatedAt=stamp + 86400))["status"], "newer_available")
                for invalid in (None, False, -1, "123", stamp - 1, stamp * 1000, 10**50):
                    self.assertEqual(self.probe(source, dict(view, rowsUpdatedAt=invalid))["status"], "unknown")
                for bad in ({"id": "wrong"}, {"name": "Different edition"}):
                    self.assertEqual(self.probe(source, {**view, **bad})["status"], "unknown")
                for bad in ({"releaseDate": None}, {"status": "partial"}, {"tableId": "wrong"}):
                    self.assertEqual(self.probe({**source, **bad}, view)["status"], "unknown")

    def test_vancouver_requires_matching_edition_and_valid_modification_date(self):
        source = self.sources["vancouver-libraries"]
        metadata = {"title": source["title"], "modified": source["releaseDate"] + "T23:59:59+00:00"}
        dataset = {"dataset_id": source["tableId"], "metas": {"default": metadata}}
        self.assertEqual(self.probe(source, dataset)["status"], "current")
        self.assertEqual(self.probe(source, dict(dataset, dataset_id="parks"))["status"], "unknown")
        metadata["modified"] = source["releaseDate"] + "T99:00:00"
        self.assertEqual(self.probe(source, dataset)["status"], "unknown")

    def test_halifax_uses_layer_data_edits_only(self):
        source = self.sources["halifax-parks"]
        layer = {"id": 0, "serviceItemId": source["url"].split("=")[-1],
                 "editingInfo": {"lastEditDate": 1796544001202}}
        self.assertEqual(self.probe(source, layer)["status"], "unknown")
        layer["editingInfo"]["dataLastEditDate"] = 1796544001202
        row = self.probe({**source, "releaseDate": "2026-11-01"}, layer)
        self.assertEqual(row["status"], "newer_available")
        self.assertEqual(row["latestRelease"], "2026-12-06")
        self.assertEqual(self.probe(source, dict(layer, serviceItemId="wrong"))["status"], "unknown")

    def test_ckan_matches_exactly_one_resource_in_correct_package(self):
        for sid in ("toronto-green-spaces", "quebec-city-quartiers"):
            source = self.sources[sid]
            resource = {"id": source.get("tableId"), "url": source["downloadUrl"], "last_modified": source["releaseDate"]}
            package = {"name": source["url"].strip("/").split("/")[-1], "resources": [resource], "metadata_modified": "2099-12-31"}
            response = {"success": True, "result": package}
            self.assertEqual(self.probe(source, response)["status"], "current")
            for resources in ([], [resource, resource], [dict(resource, url="wrong")], [dict(resource, last_modified=None)]):
                package["resources"] = resources
                self.assertEqual(self.probe(source, response)["status"], "unknown")

    def test_municipal_only_preserves_other_results_and_last_success_on_failure(self):
        source = self.sources["winnipeg-bt47-pkkm"]
        unrelated = {"id": "victoria-boundary-decisions-2022"}
        previous = [{"sourceId": source["id"], "lastSuccessfulCheckAt": "2026-10-01T00:00:00Z"},
                    {"sourceId": unrelated["id"], "status": "manual_update_required"}]
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            path = root / "freshness.json"
            path.write_text(json.dumps(previous))
            with (patch.object(freshness, "PROCESSED", root),
                  patch.object(freshness, "load_sources", return_value=[source, unrelated]),
                  patch.object(freshness, "fetch", side_effect=freshness.FetchError("offline")),
                  patch.dict(os.environ, {"NORTHWARD_APP_DATA": folder}),
                  patch.object(sys, "argv", ["freshness.py", "--municipal-only"]),
                  contextlib.redirect_stdout(io.StringIO())):
                self.assertEqual(freshness.main(), 2)
            rows = json.loads(path.read_text())
            self.assertEqual(rows, json.loads((root / "freshness-checks.json").read_text()))
            by_id = {r["sourceId"]: r for r in rows}
            self.assertEqual(by_id[unrelated["id"]], previous[1])
            self.assertEqual(by_id[source["id"]]["lastSuccessfulCheckAt"], previous[0]["lastSuccessfulCheckAt"])
            self.assertEqual(by_id[source["id"]]["status"], "failed")


if __name__ == '__main__':
    unittest.main()
