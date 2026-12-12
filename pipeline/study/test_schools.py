import json
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

from openpyxl import load_workbook

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from study import dli, matching, run

FIXTURES = Path(__file__).with_name("fixtures")
UPDATED = "2026-11-23"
RETRIEVED = "2026-12-10T12:00:00+00:00"


def school_row(number, name, province, city, listed=False):
    return {"dliNumber": number, "name": name, "province": province, "city": city, "campus": city,
            "publicPrivate": "Public institution", "pgwpListed": listed,
            "pgwpPrograms": [{"text": "Yes" if listed else "No", "url": None}]}


def place(pid, province, name, csd_id, cma_id=None, part=None):
    geo = {"principalCsd": {"id": csd_id, "level": "csd", "name": name}}
    if cma_id:
        geo["cma"] = {"id": cma_id, "level": "cma", "name": name, "dguid": "2021S0503" + cma_id}
    if part:
        geo["cmaPart"] = {"id": part, "level": "cma_part", "name": name, "dguid": "2021S0505" + part}
    return {"id": pid, "province": province, "geo": geo}


class DirectoryTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.html = (FIXTURES / "dli-page.html").read_text(encoding="utf-8")
        cls.raw = json.loads((FIXTURES / "dli-rows.json").read_text(encoding="utf-8"))

    def test_published_table_sources_and_campus_specific_program_cells(self):
        date, url, inventory = dli.parse_page(self.html)
        self.assertEqual(date, UPDATED)
        self.assertEqual(url, "https://www.canada.ca/content/dam/ircc/documents/json/dli/dli-full-list.json")
        rows = dli.parse_rows(self.raw, inventory)
        self.assertEqual(len(rows), 8)
        herzing = {r["city"]: r for r in rows if r["dliNumber"] == "O19397544252"}
        self.assertFalse(herzing["Ottawa"]["pgwpListed"])
        self.assertEqual(herzing["Toronto"]["pgwpPrograms"], [{"text": "Yes", "url": None}])
        bible_college = next(r for r in rows if r["name"] == "Alberta Bible College")
        self.assertTrue(bible_college["pgwpListed"])
        self.assertEqual(bible_college["pgwpPrograms"][0]["text"], "Details")
        self.assertTrue(bible_college["pgwpPrograms"][0]["url"].startswith("https://www.canada.ca/"))
        self.assertIn("alberta-bible-college.html", bible_college["pgwpPrograms"][0]["url"])

    def test_quebec_ineligible_details_and_regular_details(self):
        rows = [{"Province": "Quebec", "Institution": name, "DLI #": number, "City": "Gatineau",
                 "Campus": "", "Public/Private": "Private institution", "PGWP": "Details",
                 "HTML": f"<a href='/directory/{page}.html'>Details</a>"}
                for name, number, page in [("First", "O11", "quebec-details-ineligible-2023"),
                                           ("Second", "O22", "quebec-details")]]
        inventory = {dli.inventory_row("Quebec", r["Institution"], r["DLI #"], "Gatineau", "",
                                       "Details", "Private institution"): 1 for r in rows}
        parsed = dli.parse_rows({"data": rows}, inventory)
        self.assertEqual([r["pgwpListed"] for r in parsed], [False, True])
        self.assertTrue(parsed[0]["pgwpPrograms"][0]["url"].endswith("/quebec-details-ineligible-2023.html"))
        geo = matching.Geography([("2481017", "Gatineau")], [], [], [])
        schools, _, _ = matching.catalogue(parsed, geo, UPDATED, RETRIEVED)
        self.assertEqual([s["pgwpListed"] for s in schools], [False, True])

    def test_rejects_changed_tab_contract_or_partial_inventory(self):
        inventory = dli.parse_page(self.html)[2]
        with self.assertRaisesRegex(ValueError, "missing"):
            dli.parse_page(self.html.replace('id="dli-table-pgwp"', 'id="other"'))
        with self.assertRaisesRegex(ValueError, "filter changed"):
            dli.parse_page(self.html.replace("(Details|Yes)", "(Yes)"))
        with self.assertRaisesRegex(ValueError, "disagree"):
            dli.parse_rows({"data": self.raw["data"][:-1]}, inventory)
        original = self.raw["data"][0]
        for broken in ({}, {"data": []}, {"data": [dict(original, PGWP="unknown")]},
                       {"data": [{**original, "HTML": "<a href='https://example.org/test'>Details</a>", "PGWP": "Details"}]},
                       {"data": [{**original, "DLI #": "123"}]}):
            with self.subTest(broken=broken), self.assertRaises(ValueError):
                dli.parse_rows(broken, inventory)

    def test_absent_or_truncated_independent_inventory_rejects_a_valid_json_subset(self):
        for fragment in (self.html.partition("<noscript>")[0], self.html.partition("</tbody>")[0]):
            with self.subTest(fragment=fragment), self.assertRaisesRegex(ValueError, "independent HTML campus inventory"):
                dli.parse_page(fragment)
        one_valid_row = {"data": self.raw["data"][:1]}
        with self.assertRaisesRegex(ValueError, "independent HTML campus inventory"):
            dli.parse_rows(one_valid_row, {})
        with self.assertRaisesRegex(ValueError, "disagree"):
            dli.parse_rows(one_valid_row, dli.parse_page(self.html)[2])

    def test_inventory_verifies_campuses_and_listing_status_within_a_dli(self):
        inventory = dli.parse_page(self.html)[2]
        for change in ({"City": "Vaughan"}, {"PGWP": "Yes", "HTML": "Yes"}):
            altered = [dict(row, **change) if row["City"] == "Ottawa" else row for row in self.raw["data"]]
            with self.subTest(change=change), self.assertRaisesRegex(ValueError, "disagree"):
                dli.parse_rows({"data": altered}, inventory)

    def test_source_dates_support_both_publisher_templates(self):
        for markup in ('<time property="dateModified">2026-11-23</time>',
                       '<time property="dateModified" datetime="2026-11-23">November 23, 2026</time>',
                       '<gcds-date-modified>\n 2026-11-23 </gcds-date-modified>'):
            self.assertEqual(dli.parse_source_date(markup), UPDATED)
        for markup in ("", '<gcds-date-modified>2026-02-30</gcds-date-modified>',
                       '<gcds-date-modified>2026-11-23</gcds-date-modified><time property="dateModified">2026-11-24</time>'):
            with self.assertRaises(ValueError):
                dli.parse_source_date(markup)

    def test_workbook_groups_are_labelled_below_their_rows(self):
        book = load_workbook(FIXTURES / "institution-types.xlsx", read_only=True, data_only=True)
        try:
            rows = list(book.active.iter_rows(min_col=1, max_col=3, values_only=True))
        finally:
            book.close()
        records, first, last, source_date = dli.parse_type_sheet(iter(rows))
        self.assertEqual((first, last, source_date), ("2016-01", "2026-09", "2026-09-30"))
        self.assertIn(("NL", "Academy Canada", "Career College"), records)
        self.assertIn(("NL", "Memorial University of Newfoundland", "University"), records)
        self.assertIn(("PE", "Maritime Christian College", "University"), records)
        self.assertIn(("PE", "Moonlight International Academy", "Theological School"), records)
        self.assertIn(("PE", "University of Prince Edward Island", "University"), records)
        self.assertNotIn("Total", {n for _, n, _ in records})
        with self.assertRaisesRegex(ValueError, "Incomplete"):
            dli.parse_type_sheet(iter(rows[:40]))

    def test_metadata_selects_only_the_current_english_workbook(self):
        title = "Canada - Post-Secondary by P/T of Designated Learning Institution, DLI name, Institution Type and Year"
        current = {"name": title, "format": "XLSX", "language": ["en"], "id": "current"}
        candidates = [{"name": title.replace("Institution Type", "Public/Private"), "format": "XLSX", "language": ["en"]},
                      {**current, "name": "[ARCHIVED] " + title}, {**current, "language": ["fr"]},
                      {**current, "format": "CSV"}, current]
        self.assertEqual(dli.select_resource({"resources": candidates}, "institution")["id"], "current")
        with self.assertRaisesRegex(ValueError, "found 2"):
            dli.select_resource({"resources": [current, current]}, "institution")

    def test_failed_fetch_does_not_replace_previous_outputs(self):
        with patch.object(dli, "read_directory", side_effect=ValueError("incomplete publisher generation")), \
                patch.object(run, "write_processed") as writer, self.assertRaises(ValueError):
            run.main()
        writer.assert_not_called()


class GeographyTests(unittest.TestCase):
    def setUp(self):
        self.places = [place("ottawa", "ON", "Ottawa", "3506008", "505", "35505"),
                       place("gatineau", "QC", "Gatineau", "2481017", "505", "24505"),
                       place("toronto", "ON", "Toronto", "3520005", "535"),
                       place("vancouver", "BC", "Vancouver", "5915022", "933"),
                       place("iqaluit", "NU", "Iqaluit", "6204003")]
        csds = [("3506008", "Ottawa"), ("2481017", "Gatineau"), ("3520005", "Toronto"),
                ("3519028", "Vaughan"), ("5915022", "Vancouver"), ("5915001", "Langley"),
                ("5915002", "Langley"), ("6204003", "Iqaluit"), ("3500001", "Springfield"),
                ("3500002", "Springfield"), ("3500003", "Elsewhere")]
        hierarchy = [("3506008", "2021S0503505"), ("2481017", "2021S0503505"), ("3520005", "2021S0503535"),
                     ("3519028", "2021S0503535"), ("3500001", "2021S0503535"), ("5915022", "2021S0503933"),
                     ("5915001", "2021S0503933"), ("5915002", "2021S0503933")]
        self.geo = matching.Geography(csds, hierarchy, self.places, [
            {"province": "ON", "city": "North York", "csdId": "3520005", "reason": "Toronto community"},
        ])

    def test_ottawa_gatineau_and_iqaluit_use_their_measured_geographies(self):
        self.assertEqual(self.geo.locate("ON", "Ottawa").place_id, "ottawa")
        self.assertEqual(self.geo.locate("QC", "Gatineau").place_id, "gatineau")
        self.assertIsNone(self.geo.locate("ON", "Gatineau").place_id)
        self.assertEqual(self.geo.locate("NU", "Iqaluit").csd_id, "6204003")
        self.assertEqual(self.geo.locate("NU", "Iqaluit").place_id, "iqaluit")

    def test_ambiguous_csds_use_only_unanimous_place_membership(self):
        both_inside = self.geo.locate("BC", "Langley")
        self.assertEqual((both_inside.status, both_inside.csd_id, both_inside.place_id), ("ambiguous", None, "vancouver"))
        split = self.geo.locate("ON", "Springfield")
        self.assertEqual((split.status, split.csd_id, split.place_id, split.possible_places),
                         ("ambiguous", None, None, ("toronto",)))
        outside = self.geo.locate("ON", "Elsewhere")
        self.assertEqual((outside.status, outside.csd_id, outside.place_id), ("outside_coverage", "3500003", None))
        self.assertEqual(self.geo.locate("ON", "Weyburn Estevan").status, "unresolved")

    def test_city_components_deduplicate_dli_metrics_and_keep_campus_listings(self):
        rows = [school_row("O11", "Herzing", "ON", "Ottawa"),
                school_row("O11", "Herzing", "ON", "Toronto, Vaughan", True),
                school_row("O22", "Second", "ON", "Toronto\nNorth York", True),
                school_row("O33", "Southeast", "ON", "Weyburn Estevan", True),
                school_row("O33", "Southeast", "SK", "Weyburn", True)]
        schools, locs, report = matching.catalogue(rows, self.geo, UPDATED, RETRIEVED)
        herzing = next(s for s in schools if s["dliNumber"] == "O11")
        self.assertTrue(herzing["pgwpListed"])
        self.assertFalse(next(c for c in herzing["campuses"] if c["placeId"] == "ottawa")["pgwpListed"])
        self.assertEqual({c["city"] for c in herzing["campuses"]}, {"Ottawa", "Toronto", "Vaughan"})
        southeast = next(s for s in schools if s["dliNumber"] == "O33")
        self.assertIsNone(southeast["province"])
        self.assertEqual(southeast["provinces"], ["ON", "SK"])
        self.assertIn("Weyburn Estevan", [r["city"] for r in report["unresolvedCities"]])
        observations = {(o["placeId"], o["metricId"]): o for o in run.observations(schools, locs, self.places, UPDATED)}
        self.assertEqual(observations["toronto", run.TOTAL]["value"], 2)
        self.assertEqual(observations["toronto", run.PGWP]["value"], 2)
        self.assertIn("use_with_caution", observations["toronto", run.PGWP]["flags"])
        self.assertEqual(observations["ottawa", run.TOTAL]["value"], 1)
        self.assertEqual(observations["ottawa", run.TOTAL]["geo"]["id"], "35505")
        self.assertIsNone(observations["ottawa", run.PGWP]["value"])
        self.assertIn("not_available", observations["ottawa", run.PGWP]["flags"])
        self.assertEqual(observations["iqaluit", run.TOTAL]["value"], 0)
        self.assertEqual(observations["iqaluit", run.TOTAL]["geo"]["level"], "csd")


class NameTests(unittest.TestCase):
    def test_normalized_exact_names_keep_collisions_and_provincial_scope(self):
        rows = [school_row("O11", "École d’Arts & Design", "ON", "Ottawa"),
                school_row("O11", "Campus A", "QC", "Gatineau"),
                school_row("O22", "Campus A", "ON", "Toronto"),
                school_row("O33", "Campus A", "ON", "Hamilton")]
        alias = {"province": "ON", "directoryName": "École d’Arts & Design", "workbookName": "Former Name",
                 "dliNumber": "O11", "reason": "Documented alternative name"}
        names = matching.SchoolNames(rows, [alias])
        self.assertEqual(names.match("ON", "Ecole d'Arts and Design"), ("exact", ["O11"]))
        self.assertEqual(names.match("ON", "Campus A"), ("ambiguous", ["O22", "O33"]))
        self.assertEqual(names.match("QC", "Campus A"), ("exact", ["O11"]))
        self.assertEqual(names.match("ON", "Former Name"), ("alias", ["O11"]))
        self.assertEqual(names.match("ON", "Former Name", allow_aliases=False), ("unmatched", []))
        self.assertEqual(names.match("QC", "Former Name"), ("unmatched", []))
        self.assertEqual(names.match("QC", "École d’Arts & Design"), ("unmatched", []))
        schools = [{"dliNumber": number, "name": "Test", "provinces": provinces} for number, provinces in
                   [("O11", ["ON", "QC"]), ("O22", ["ON"]), ("O33", ["ON"])]]
        report = matching.assign_types(schools, names, [("ON", "Former Name", "College"), ("QC", "Campus A", "College"),
                                      ("ON", "Ecole d'Arts and Design", "University"), ("ON", "Campus A", "University")])
        self.assertTrue(all(s["institutionType"] is None for s in schools))
        self.assertEqual(report["ambiguousInstitutionNames"][0]["candidateDliNumbers"], ["O22", "O33"])
        self.assertEqual(report["unmatchedInstitutionNames"][0]["name"], "Former Name")


if __name__ == "__main__":
    unittest.main()
