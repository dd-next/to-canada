"""Offline excerpts from the five official cost sources and their classifications."""
from datetime import date
import io
import json
import os
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from common.fetch import FetchError
from study import applicant_costs as applicants
from study import cost_fields, cost_tables, outcomes, tuition

FIXTURES = Path(__file__).with_name("fixtures")
METADATA = json.loads((FIXTURES / "cost-table-metadata.json").read_text())


class CostTableTests(unittest.TestCase):
    def test_academic_years_actual_geography_and_publisher_preliminary_note(self):
        with (FIXTURES / "tuition-cost-cells.csv").open("rb") as stream:
            result = tuition.read_table(tuition.MAIN, None, METADATA["37100045"], stream)
        self.assertEqual(result["periods"], [f"{i}/{i+1}" for i in range(2016, 2027)])
        rows = {s["coordinate"]: s for s in result["series"]}
        on = rows["7.3"]
        self.assertEqual((on["geo"], on["studentStatus"], on["level"], on["fieldId"], on["vector"]),
                         ("ON", "international", "undergraduate", None, "v96320878"))
        self.assertEqual(on["byPeriod"]["2026/2027"], {"value": 50088, "status": "", "symbol": "",
                                                       "flags": ["preliminary"]})
        self.assertEqual(on["byPeriod"]["2025/2026"]["flags"], [])
        self.assertEqual(rows["7.4"]["byPeriod"]["2026/2027"]["value"], 28900)
        yukon = rows["12.3"]["byPeriod"]
        self.assertNotIn("2016/2017", yukon)
        self.assertEqual(yukon["2026/2027"], {"value": None, "status": "..", "symbol": "",
                                              "flags": ["not_available", "preliminary"]})
        self.assertEqual(cost_tables.missing_point()["status"], "not_published")
        self.assertEqual(result["geographies"]["YT"]["dguid"], "2021A000260")

    def test_count_median_other_population_and_duplicate_education_labels(self):
        with (FIXTURES / "graduate-cost-cells.csv").open("rb") as stream:
            horizon, geos, _, members, _, _ = outcomes.read_horizon("2", METADATA["37100281"], stream)
        self.assertEqual((horizon["cohort"], horizon["earningsYear"], horizon["priceBasis"]),
                         ("2022", 2024, "2024 constant dollars"))
        cells = horizon["cells"]
        ontario = cells["ON.7.1.international"]
        self.assertEqual((ontario["count"], ontario["median"], ontario["medianVector"]), (8340, 53000, "v1665905795"))
        self.assertEqual((members["2"]["label"], members["3"]["label"]), ("Education", "Education"))
        self.assertEqual(members["3"]["parentId"], "2")
        self.assertNotEqual(cells["CA.7.2.all"]["medianVector"], cells["CA.7.3.all"]["medianVector"])
        self.assertEqual((cells["CA.1.43.international"]["count"], cells["CA.1.1.all"]["medianStatus"]),
                         (0, "not_published"))
        territories = cells["TE.7.1.all"]
        self.assertEqual((territories["count"], territories["median"], territories["medianStatus"]), (20, None, "x"))
        self.assertEqual((territories["countFlags"], territories["medianFlags"]), (["rounded"], ["suppressed"]))
        self.assertNotIn("TE.7.1.international", cells)
        self.assertEqual(geos["TE"], {"id": "12", "label": "Territories (combined)", "dguid": "2021A00016"})

    def test_corrupt_or_truncated_cube_does_not_publish(self):
        data = (FIXTURES / "graduate-cost-cells.csv").read_bytes()
        for corrupt in (data.rsplit(b"\n", 2)[0] + b"\n", data.replace(b"Education [13]", b"Education [1]"),
                        data.replace(b'"2024 constant dollars"', b'"Dollars"')):
            with self.subTest(), self.assertRaises(ValueError):
                outcomes.read_horizon("2", METADATA["37100281"], io.BytesIO(corrupt))
        data = (FIXTURES / "tuition-cost-cells.csv").read_bytes()
        for corrupt in (data.rsplit(b"\n", 2)[0] + b"\n", data + data.splitlines(keepends=True)[-1]):
            with self.subTest(), self.assertRaises(ValueError):
                tuition.read_table(tuition.MAIN, None, METADATA["37100045"], io.BytesIO(corrupt))

    def test_source_symbols_and_explicit_zero(self):
        base = {"VALUE": "0", "SCALAR_FACTOR": "units", "TERMINATED": "", "STATUS": "0s", "SYMBOL": "r"}
        self.assertEqual(cost_tables.read_point(base), {"value": 0, "status": "0s", "symbol": "r",
                                                       "flags": ["revised", "rounded"]})
        self.assertIsNone(cost_tables.read_point({**base, "STATUS": "F"})["value"])
        with self.assertRaisesRegex(ValueError, "Unrecognized WDS flag"):
            cost_tables.read_point({**base, "STATUS": "?"})

    def test_metadata_and_zip_failures_report_the_actual_table(self):
        for failed in ("cube_metadata", "table_zip"):
            with self.subTest(failed=failed), TemporaryDirectory() as directory:
                path = Path(directory) / "source-failure.json"
                with patch.dict(os.environ, {"NORTHWARD_SOURCE_FAILURE_REPORT": str(path)}), \
                        patch.object(cost_tables, "cube_metadata", return_value=METADATA["37100045"]), \
                        patch.object(cost_tables, failed, side_effect=FetchError("HTTP 503")), \
                        self.assertRaises(FetchError):
                    with cost_tables.open_table(tuition.MAIN):
                        self.fail("Missing table was exposed as readable")
                self.assertEqual(json.loads(path.read_text()), [{"sourceId": "statcan-37-10-0045-01",
                                  "url": cost_tables.table_url(tuition.MAIN), "reason": "Statistics Canada returned HTTP 503."}])


class CostFieldTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.guide = cost_fields.Appendix()
        cls.html = (FIXTURES / "tlac-appendix-excerpt.html").read_text()
        cls.guide.feed(cls.html)
        labels = {"04": ("4", "4"), "05": ("5", "5"), "06": ("6", "6"), "08": ("8", "10"),
                  "09": ("9", "11"), "10": ("10", "12"),
                  "12": ("13", "15"), "13": ("17", "19"), "16": ("12", "14"), "17": ("14", "16"),
                  "18": ("15", "17"), "19": ("16", "18"),
                  "20": (None, "7"), "21": (None, "8")}
        cls.members = {"undergraduate": [], "graduate": []}
        for group, pair in labels.items():
            for level, value in zip(cls.members, pair):
                if value:
                    label = cls.guide.groups[group]["label"].removesuffix(" (graduate programs)")
                    cls.members[level].append({"id": value, "label": label})

    def test_tlac_specific_health_law_data_science_and_mba_rules(self):
        self.assertTrue(self.guide.complete)
        codes = ["22.0001", "22.0101", "22.0215", "30.7001", "51.1201", "51.1202", "51.3203", "51.3801",
                 "52.0201", "51.9998", "61.0101", "51.0501", "51.1401", "51.1402",
                 "51.3802", "51.3808", "51.2001", "51.2002", "01.8001", "01.8101"]
        standard = {c: {"subseries": {"code": c[:5]}} for c in codes if c != "51.9998"}
        links = cost_fields.tuition_crosswalk(codes, standard, self.guide.groups, self.members)
        self.assertEqual((links["51.3203"]["undergraduate"], links["51.3801"]["graduate"]), (["14"], ["16"]))
        self.assertEqual(links["51.1202"]["undergraduate"], ["17"])
        self.assertEqual((links["51.1201"]["undergraduate"], links["51.1201"]["graduate"]), (["13"], []))
        self.assertEqual((links["22.0101"]["undergraduate"], links["22.0101"]["graduate"]), (["5"], []))
        self.assertEqual((links["22.0215"]["undergraduate"], links["22.0215"]["graduate"]), ([], ["5"]))
        self.assertEqual(links["22.0001"]["graduate"], ["4"])
        self.assertEqual(links["30.7001"]["undergraduate"], ["8"])
        self.assertEqual(links["52.0201"]["graduate"], ["6", "7", "8"])
        self.assertEqual(links["52.0201"]["undergraduate"], ["6"])
        self.assertEqual(links["52.0201"]["reason"], cost_fields.MBA_REASON)
        for c in ("51.0501", "51.1401", "51.1402", "51.3802", "51.3808", "51.2002", "01.8101"):
            with self.subTest(cip=c):
                self.assertEqual(links[c]["undergraduate"], [])
                self.assertTrue(links[c]["graduate"])
                self.assertIn("graduate tuition group only", links[c]["reason"])
                self.assertEqual(links[c]["credentialEvidence"][0]["sourceId"], cost_fields.GUIDE_ID)
        self.assertEqual(links["51.0501"]["credentialEvidence"][0]["prefix"], "51.05")
        self.assertEqual(links["51.3801"]["undergraduate"], ["14"])
        self.assertEqual(links["51.3808"]["credentialEvidence"][0]["text"], "51.3808 Nursing science (MS, MSc, PhD)")
        self.assertEqual(links["51.2001"]["graduate"], [])
        self.assertIn("professional credential", links["51.2001"]["reason"])
        self.assertTrue(links["01.8001"]["graduate"])
        self.assertIn("reporting level", links["01.8001"]["reason"])
        self.assertIn("residency", links["61.0101"]["reason"])
        self.assertEqual(links["51.9998"]["reason"], cost_fields.UNCLASSIFIED)
        with self.assertRaisesRegex(ValueError, "Incomplete TLAC"):
            cost_fields.parse_guide(self.html, "2026/2027")

    def test_public_health_class_includes_bachelor_and_graduate_degrees(self):
        title = "Public health, general (BPH, MPH, DPH)"
        standard = {"51.2201": {"subseries": {"code": "51.22"}, "classTitle": title}}
        groups = {"13": {"label": self.guide.groups["13"]["label"], "prefixes": {"51.22"},
                         "entries": {"51.22": "51.22 Public Health"}}}
        link = cost_fields.tuition_crosswalk(["51.2201"], standard, groups, self.members)["51.2201"]
        self.assertEqual((link["undergraduate"], link["graduate"]), (["17"], ["19"]))
        self.assertEqual(link["credentialEvidence"], [{"sourceId": cost_fields.fields.CIP_ID, "prefix": "51.2201",
                                                       "text": title}])

    def test_named_program_examples_and_whole_subseries_credential_lists(self):
        # Six-digit CIP Canada 2021 titles distinguish general Geography from GIS and cartography.
        titles = {"45.0701": "Geography", "45.0702": "Geographic information science and cartography",
                  "45.0799": "Geography and cartography, other", "45.0603": "Econometrics and quantitative economics",
                  "14.3801": "Surveying engineering",
                  "04.0601": "Landscape architecture (BS, BSc, BSLA, BLA, MSLA, MLA, PhD)"}
        standard = {c: {"subseries": {"code": c[:5]}, "classTitle": title} for c, title in titles.items()}
        links = cost_fields.tuition_crosswalk(titles, standard, self.guide.groups, self.members)
        geog = "45.07 Geography and Cartography (Geomatics BA/BSc, Geographic Information Systems/Science BA/BSc)"
        for code in ("45.0701", "45.0702", "45.0799"):
            with self.subTest(cip=code):
                link = links[code]
                self.assertEqual((link["undergraduate"], link["graduate"]), (["4"], ["4"]))
                self.assertEqual(link["matchedPrefixes"], ["45.07"])
                self.assertEqual(link["credentialEvidence"], [{"sourceId": cost_fields.GUIDE_ID,
                                                               "prefix": "45.07", "text": geog}])
                self.assertIn("only to those programs", link["reason"])
                self.assertIn("average for the broader published field", link["reason"])
        self.assertNotIn("credentialEvidence", links["45.0603"])
        survey = links["14.3801"]
        self.assertEqual((survey["undergraduate"], survey["graduate"], survey["reason"]), (["9"], ["11"], None))
        arch = links["04.0601"]
        self.assertEqual((arch["undergraduate"], arch["graduate"]), (["10"], ["12"]))
        self.assertEqual(arch["credentialEvidence"][0]["prefix"], "04.06")
        self.assertNotIn("named programs", arch["reason"])

    def test_alternative_hierarchy_by_parent_and_professional_degree_footnote(self):
        path = FIXTURES / "cost-cip-alternative.csv"
        codes = set("13.1202 30.1001 30.1601 30.7001 51.1201 51.0401 01.8001 51.1701 51.2001 22.0101".split())
        with path.open() as f:
            parents = cost_fields.alternative_class_parents(f, codes)
        self.assertEqual(parents["30.1001"], ("06", "30C"))
        self.assertEqual(parents["30.1601"], ("05", "30.16"))
        field_members = {i: {"id": i, "parentId": parent, "classificationCode": code}
                         for i, parent, code in [("1", None, None), ("2", "1", "1"), ("3", "2", "13"),
                                                  ("28", "1", "6"), ("31", "28", "30C"),
                                                  ("50", "1", "10"), ("53", "50", "51")]}
        with patch.object(cost_fields, "fetch", return_value=path):
            links = cost_fields.outcome_crosswalk(sorted(codes | {"60.0299"}), codes, field_members,
                                                  {"9": {"id": "9", "label": "Professional degree"}},
                                                  METADATA["37100281"], outcomes.TABLES["2"])
        self.assertEqual(links["13.1202"]["fieldIds"], ["2", "3"])
        self.assertEqual(links["30.1001"]["fieldIds"], ["28", "31"])
        self.assertEqual(links["51.1201"]["professionalQualificationId"], "9")
        self.assertIn("undergraduate", links["51.1201"]["qualificationNote"])
        self.assertEqual(links["60.0299"], {"fieldIds": [], "reason": cost_fields.UNCLASSIFIED})


class ApplicantCostTests(unittest.TestCase):
    def setUp(self):
        self.html = (FIXTURES / "applicant-costs.html").read_text()
        self.page = applicants.ApplicantPage(self.html)

    def test_per_applicant_fees_family_cap_and_term_hours(self):
        self.assertEqual(applicants.parse_fees(self.page), {"permitFee": 150, "biometricsIndividual": 85,
                                                            "biometricsFamily": 170})
        self.assertEqual(applicants.parse_work_hours(self.page), 24)
        with self.assertRaisesRegex(ValueError, "family eligibility"):
            applicants.parse_fees(applicants.ApplicantPage(self.html.replace("applying at the same time", "applying separately")))

    def test_current_and_prior_operative_table_and_missing_row(self):
        now = date(2026, 9, 1)
        current = applicants.parse_funds(self.page, now)
        self.assertEqual(current, {"familyMinimums": [23448, 29192, 35888, 43572, 49419, 55736, 62054],
                                   "additionalPerson": 6318, "effectiveFrom": "2026-09-01", "fundsRegion": applicants.FUNDS_REGION})
        previous = applicants.parse_funds(self.page, date(2026, 8, 31))
        self.assertEqual(previous["effectiveFrom"], "2025-01-01")
        self.assertNotEqual(previous["familyMinimums"][0], current["familyMinimums"][0])
        with self.assertRaisesRegex(ValueError, "family-size"):
            applicants.parse_funds(applicants.ApplicantPage(self.html.replace("<td>7</td>", "<td>8</td>")), now)
        with self.assertRaisesRegex(ValueError, "unique applicable"):
            applicants.parse_funds(applicants.ApplicantPage(self.html.replace("on or after September 1, 2026",
                                                                             "on or after January 1, 2025")),
                                   date(2026, 8, 31))

    def test_manual_policy_date_and_edition_flags(self):
        src = {"id": applicants.FEE_ID, "url": "https://ircc.canada.ca/english/information/fees/fees.asp",
               "modified": "2026-12-01"}
        due = date(2027, 3, 10)
        def status(modified, today):
            html = f'<time property="dateModified">{modified}</time>'
            with patch.object(applicants, "meta_for", return_value={"retrievedAt": "2026-12-10T01:00:00Z"}):
                return applicants.policy_reference(src, html, Path("fees.asp"), due, today)["status"]
        self.assertEqual(status("2026-12-01", date(2026, 12, 10)), "ok")
        self.assertEqual(status("2026-12-02", date(2026, 12, 10)), "partial")
        self.assertEqual(status("2026-12-01", date(2027, 3, 11)), "partial")


if __name__ == "__main__":
    unittest.main()
