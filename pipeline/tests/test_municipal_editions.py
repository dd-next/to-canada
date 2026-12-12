"""Offline contracts for municipal editions, coverage and partial publication."""
from copy import deepcopy
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import freshness
import refresh
from neighbourhoods import editions
from neighbourhoods.run import validate_continuity


class MunicipalEditions(unittest.TestCase):
    def test_halifax_census_requires_exact_unsuppressed_tract_populations(self):
        header = ["REF_DATE", "GEO", "DGUID", "Coordinate",
                  "Population and dwelling counts (13): Population, 2021 [1]", "Symbols"]
        row = ["2021", "2050001.00", "2021S05072050001.00", "1066", "4123", ""]
        areas = [{"quality": {"censusDguid": row[2]}, "id": "ct-2050001-00", "metrics": {"population": {"value": 4123}}}]
        self.assertEqual(editions.verify_halifax(iter([header, row]), areas), 1)
        for rows in ([], [row, row], [row[:-1] + ["x"]], [row[:4] + ["", ""]], [row[:4] + ["4124", ""]],
                     [["2016", *row[1:]]], [[row[0], "2050002.00", *row[2:]]]):
            with self.subTest(rows=rows), self.assertRaises(ValueError):
                editions.verify_halifax(iter([header, *rows]), areas)

    def test_quebec_index_needs_all_35_areas_in_one_edition(self):
        links = [f'<a href="/apropos/portrait/quelques_chiffres/docs/{code}_name_Portrait_Octobre_2026.pdf">'
                 for code, _ in editions.quebec_city.AREAS.values()]
        page = "".join(links)
        self.assertEqual(editions.profile_edition(page)[0], "2026-10")
        for raw in (page + links[0], "".join(links[1:]), page.replace("Octobre", "Mai", 1),
                    page.replace('href="/', 'href="https://unrelated.example/')):
            with self.subTest(raw=raw[:100]), self.assertRaises(ValueError):
                editions.profile_edition(raw)

    def test_victoria_hash_uses_identical_park_selection_and_detects_changes(self):
        sid = "victoria-parks-open-spaces"
        item, layer = editions.victoria.DATASETS[sid]
        s = {"id": sid, "url": "https://www.arcgis.com/home/item.html?id=" + item,
             "publisher": "City of Victoria", "downloadUrl": layer + "/query", "contentSha256": "a" * 64,
             "title": "Parks and Open Spaces"}
        with patch.object(editions.victoria, "arcgis_layer", return_value=([], s)) as fetch:
            self.assertEqual(freshness.check(s)["status"], "current")
            self.assertEqual(fetch.call_args.kwargs["where"], editions.victoria.PARK_FILTER)
            self.assertEqual(freshness.check(dict(s, contentSha256="b" * 64))["status"], "newer_available")
            self.assertEqual(freshness.check(dict(s, title="Other"))["status"], "unknown")

    def test_transit_checks_reject_stale_or_truncated_feeds(self):
        sid = "victoria-bc-transit-stops"
        source = {"id": sid, "downloadUrl": editions.victoria.GTFS, "referencePeriod": "Feed 2026-12-10 to 2027-01-03",
                  "notes": ["Feed version: 202612120/20261211 21:00:00. Inventory only."]}
        import zipfile
        with tempfile.TemporaryDirectory() as root:
            feed = Path(root) / "feed.zip"
            def write(version):
                with zipfile.ZipFile(feed, "w") as z:
                    z.writestr("feed_info.txt", "feed_publisher_url,feed_start_date,feed_end_date,feed_version\n"
                               f"https://consat.se,20261210,20270103,{version}/20261211 21:00:00\n")
            stops = [{"id": str(i)} for i in range(1500)]
            with patch.object(editions, "fetch", return_value=feed), patch.object(editions.victoria, "read_gtfs", return_value=(stops, {})):
                write(202612120)
                self.assertEqual(freshness.check(source)["status"], "current")
                write(202612110)
                self.assertEqual(freshness.check(source)["status"], "unknown")
                write(202612130)
                self.assertEqual(freshness.check(source)["status"], "newer_available")
                stops.clear()
                self.assertEqual(freshness.check(source)["status"], "unknown")

    def test_reject_changed_boundary_or_newly_missing_value(self):
        prior = json.loads((refresh.ROOT / "data/processed/neighbourhoods/victoria.json").read_text())
        validate_continuity(prior, prior)
        for change in ("geometry", "census", "missing"):
            candidate = deepcopy(prior)
            row = candidate["neighbourhoods"][0]
            if change == "geometry":
                row["geometry"] = {}
            else:
                row["metrics"]["population"]["value"] = None if change == "missing" else 999
            with self.subTest(change=change), self.assertRaises(ValueError):
                validate_continuity(prior, candidate)

    def test_partial_report_keeps_last_success_and_restores_failed_city(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            processed = root / "data/processed"
            app = root / "public/data"
            (processed / "neighbourhoods").mkdir(parents=True)
            app.mkdir(parents=True)
            (processed / "refresh-status.json").write_text('{"lastSuccessfulCheckAt":"2026-12-01T00:00:00Z"}')
            (processed / "neighbourhoods/victoria.json").write_text('{"population":100}')
            def command(args, **kwargs):
                staged = Path(kwargs["env"]["NORTHWARD_PROCESSED"])
                if args[-1] == "victoria":
                    (staged / "neighbourhoods/victoria.json").write_text('{"population":null}')
                return subprocess.CompletedProcess(args, int(args[-1] in {"victoria", str(root / "pipeline/freshness.py")}))
            with patch.object(refresh, "ROOT", root), patch.object(refresh.subprocess, "run", side_effect=command), \
                    patch.object(sys, "argv", ["refresh", "--domains", "geo", "--weekly-cities"]):
                self.assertEqual(refresh.main(), 2)
            report = json.loads((app / "refresh-status.json").read_text())
            self.assertEqual(report["status"], "partial")
            self.assertTrue(report["freshnessCheckFailed"])
            self.assertEqual(report["lastSuccessfulCheckAt"], "2026-12-01T00:00:00Z")
            self.assertEqual(json.loads((processed / "neighbourhoods/victoria.json").read_text()), {"population": 100})


if __name__ == "__main__":
    unittest.main()
