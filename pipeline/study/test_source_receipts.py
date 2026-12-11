"""Exercise official input boundaries with the same failure-report path staging uses."""
import json
import os
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch
from zipfile import ZipFile

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from common.fetch import FetchError
from common.statcan import table_url
from study import cost_fields, cost_tables, dli, fields, matching, outcomes, permits

FIXTURES = Path(__file__).with_name("fixtures")


class SourceReceiptTests(unittest.TestCase):
    def setUp(self):
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.report = self.root / "failure.json"
        environment = patch.dict(os.environ, {"NORTHWARD_SOURCE_FAILURE_REPORT": str(self.report)})
        environment.start()
        self.addCleanup(environment.stop)

    def receipt(self):
        return json.loads(self.report.read_text(encoding="utf-8"))

    def test_directory_json_503_survives_a_subsequent_successful_read(self):
        page, rows = FIXTURES / "dli-page.html", FIXTURES / "dli-rows.json"
        with patch.object(dli, "fetch", side_effect=[page, FetchError("HTTP 503 for a private cache path"), page, rows]), \
                patch.object(dli, "meta_for", return_value={"retrievedAt": "2026-12-10T12:00:00Z"}):
            with self.assertRaises(FetchError):
                dli.read_directory()
            expected = [{"sourceId": "ircc-dli", "url": dli.DLI_URL, "reason": "The official source returned HTTP 503."}]
            self.assertEqual(self.receipt(), expected)
            self.assertEqual(len(dli.read_directory()[2]), 8)
            self.assertEqual(self.receipt(), expected)

    def test_untrusted_content_has_a_source_reason_without_private_text_or_false_http_status(self):
        corrupted = self.root / "rows.json"
        rows = json.loads((FIXTURES / "dli-rows.json").read_text())
        rows["data"][0]["HTML"] = '<a href="https://example.invalid/HTTP 599 private content">Details</a>'
        corrupted.write_text(json.dumps(rows))
        with patch.object(dli, "fetch", side_effect=[FIXTURES / "dli-page.html", corrupted]), \
                self.assertRaisesRegex(ValueError, "HTTP 599 private content"):
            dli.read_directory()
        failure, = self.receipt()
        self.assertEqual((failure["sourceId"], failure["url"]), ("ircc-dli", dli.DLI_URL))
        self.assertIn("campus rows", failure["reason"])
        self.assertNotIn("HTTP", failure["reason"])
        self.assertNotIn("private", failure["reason"])

    def test_administrative_and_destination_workbooks_have_separate_receipts(self):
        workbooks = [("administrative", permits.SOURCE, permits.parse_admin,
                      "Post-secondary by P/T of designated learning institution, DLI name, Public/Private"),
                     ("province", permits.PROV_SOURCE, permits.parse_province,
                      "Study permit holders by province/territory, study level")]
        package = {"resources": [{"name": title, "language": ["en"], "format": "XLSX",
                                  "url": f"https://www.canada.ca/{kind}.xlsx"} for kind, _, _, title in workbooks]}
        for kind, source, parser, _ in workbooks:
            with self.subTest(source=source), patch.object(permits, "fetch", side_effect=FetchError("HTTP 504")), \
                    self.assertRaises(FetchError):
                permits.read_workbook(package, kind, parser, source)
            self.assertEqual(self.receipt(), [{"sourceId": source, "url": dli.PACKAGE_URL,
                                               "reason": "The official source returned HTTP 504."}])

    def test_nested_graduate_crosswalk_preserves_the_alternative_classification_failure(self):
        metadata = json.loads((FIXTURES / "cost-table-metadata.json").read_text())["37100281"]
        archive = self.root / "graduate.zip"
        with ZipFile(archive, "w") as output:
            output.write(FIXTURES / "graduate-cost-cells.csv", "37100281.csv")
        with patch.object(cost_fields, "directory_codes", return_value=([], {})), \
                patch.object(cost_tables, "cube_metadata", return_value=metadata), \
                patch.object(cost_tables, "table_zip", return_value=(archive, {})), \
                patch.object(cost_fields, "fetch", side_effect=FetchError("HTTP 502")), self.assertRaises(FetchError):
            outcomes.build({"rows": []})
        self.assertEqual(self.receipt(), [{"sourceId": cost_fields.ALT_ID, "url": fields.CIP_INDEX,
                                           "reason": "Statistics Canada returned HTTP 502."}])

    def test_unreadable_census_table_and_local_alias_are_distinct(self):
        with patch.object(matching, "full_table_csv", side_effect=FetchError("HTTP 404")), self.assertRaises(FetchError):
            matching.read_geography([], {})
        table = matching.T_CSD_ALL
        self.assertEqual(self.receipt(), [{"sourceId": f"statcan-{table}", "url": table_url(table),
                                           "reason": "Statistics Canada returned HTTP 404."}])
        self.report.unlink()
        with self.assertRaisesRegex(ValueError, "reviewed city alias"):
            matching.Geography([("3506008", "Ottawa")], [], [],
                               [{"city": "Local entry", "csdId": "not-a-csd", "province": "ON", "reason": "review"}])
        self.assertFalse(self.report.exists())
        with self.assertRaisesRegex(ValueError, "prior IRCC field inventory"):
            fields.verify_inventory("2026-12-10", [], {"sourceId": "local-file"})
        self.assertFalse(self.report.exists())
