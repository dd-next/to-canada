"""Source excerpts and geographic/suppression edge cases for postsecondary permit flows."""
import json
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

from openpyxl import load_workbook

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from study import matching, permits


FIXTURE = Path(__file__).with_name("fixtures") / "permit-excerpts.xlsx"


class PermitWorkbookTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        workbook = load_workbook(FIXTURE, read_only=True, data_only=True)
        try:
            cls.raw = list(workbook["DLI excerpts"].values)
            cls.provincial = list(workbook["Intended destination"].values)
        finally:
            workbook.close()

    def test_uses_written_months_published_annual_and_single_national_total(self):
        table = permits.parse_admin(self.raw)
        size = len(table.columns.months)
        self.assertEqual((table.columns.months[0], table.columns.months[-1], size), ("2016-01", "2026-09", 129))
        self.assertEqual(table.columns.years, [str(y) for y in range(2016, 2026)])
        self.assertEqual((table.source_date, len(table.rows)), ("2026-09-30", 8))
        conestoga = table.rows["ON", "Public Institution", "Conestoga College"]
        year_column = size + table.columns.years.index("2023")
        self.assertEqual([conestoga[0].visible, conestoga[size-1].visible, conestoga[year_column].visible], [90, 325, 32490])
        self.assertEqual(permits.latest_sum(conestoga, size), permits.Tally(5960))
        self.assertEqual((permits.latest_sum(table.national, size).visible, table.national[year_column].visible), (239750, 525770))
        nursing = table.rows["NL", "Public Institution", "Centre for Nursing Studies"]
        self.assertEqual((nursing[0], nursing[5], nursing[size-1]), (permits.ZERO, permits.HIDDEN, permits.HIDDEN))
        self.assertEqual(permits.latest_sum(nursing, size), permits.Tally(0, 10))

    def test_historical_coverage_excludes_quarters_and_annual_totals(self):
        table = permits.parse_admin(self.raw)
        names = [{"province": "ON", "name": "Conestoga College", "dliNumber": "O19376158572"}]
        _, recent, report = permits.match_rows(table, matching.SchoolNames(names, []))
        self.assertEqual(recent["matched"]["visible"], 5960)
        historic = report["historicalCoverage"]
        self.assertEqual((historic["firstMonth"], historic["lastMonth"], historic["months"]), ("2016-01", "2026-09", 129))
        # Read the horizontal month labels directly from this source excerpt, excluding Qn and year totals.
        months = [i for i, label in enumerate(self.raw[3]) if label in permits.MONTHS]
        raw_school = next(r for r in self.raw if r[2] == "Conestoga College")
        visible = sum(int(str(raw_school[i]).replace(",", "")) for i in months if raw_school[i] != "--")
        self.assertEqual(historic["matched"]["visible"], visible)
        self.assertEqual(historic["national"], 3307550)

    def test_province_uses_effective_month_and_postsecondary_intended_destination(self):
        table = permits.parse_province(self.provincial)
        self.assertEqual(len(table.rows), 13)
        self.assertEqual(table.columns.months[0], "2015-01")
        start, end = (table.columns.months.index(s) for s in ("2016-01", "2026-09"))
        self.assertEqual((table.rows["ON"][start], table.rows["ON"][end]), (permits.Tally(4525), permits.Tally(10450)))
        self.assertEqual((table.rows["NU"][end], table.rows["NT"][end], table.rows["YT"][end]),
                         (permits.ZERO, permits.HIDDEN, permits.Tally(5)))
        without_ontario = [r for r in self.provincial if not (r[1] == "Post Secondary" and r[2] == "2,830")]
        with self.assertRaisesRegex(ValueError, "Post Secondary"):
            permits.parse_province(without_ontario)

    def test_rejects_incomplete_dates_groups_inventory_and_footer(self):
        table = permits.parse_admin(self.raw)
        inventory = [(p, n, "Type") for p, _, n in table.rows]
        permits.verify_name_inventory(table, (inventory, {"sourceDate": table.source_date}))
        with self.assertRaisesRegex(ValueError, "name inventory"):
            permits.verify_name_inventory(table, (inventory[:-1], {"sourceDate": table.source_date}))
        with self.assertRaisesRegex(ValueError, "editions"):
            permits.verify_name_inventory(table, (inventory, {"sourceDate": "2026-06-30"}))
        revised = [list(r) for r in self.raw]
        revised[3][4] = "Jan"
        with self.assertRaisesRegex(ValueError, "duplicate"):
            permits.parse_admin(revised)
        revised = [list(r) for r in self.raw]
        second_national = [r for r in revised if r[0] == "Total"][-1]
        second_national[3] = "0"
        with self.assertRaisesRegex(ValueError, "marginal|national"):
            permits.parse_admin(revised)
        without_source = [r for r in self.raw if not str(r[0]).startswith("Source: IRCC,")]
        with self.assertRaisesRegex(ValueError, "footnotes"):
            permits.parse_admin(without_source)
        no_subtotal = [r for r in self.raw if r[0] != "Ontario Total"]
        with self.assertRaises(ValueError):
            permits.verify_name_inventory(permits.parse_admin(no_subtotal), (inventory, {"sourceDate": table.source_date}))

    def test_blanks_open_endpoints_and_suppressed_cells_contribute_zero_to_five(self):
        self.assertEqual(permits.cell(None), permits.MISSING)
        self.assertEqual(permits.cell(""), permits.MISSING)
        self.assertEqual(permits.cell(0), permits.ZERO)
        self.assertEqual(permits.cell("1,205"), permits.Tally(1205))
        self.assertEqual(permits.cell("--"), permits.HIDDEN)
        for unknown in ["x", "1,0", 3, -5]:
            with self.subTest(unknown=unknown), self.assertRaises(ValueError):
                permits.cell(unknown)
        part = permits.period_point(permits.Tally(15, 2), permits.Tally(95, 3, 1))
        self.assertEqual(part, {"low": 15, "exclusiveHigh": 25, "inclusiveLow": None, "high": None,
                                "suppressedCells": 3, "missingCells": 1})
        self.assertTrue(permits.wide_range(part))


def campus(pr, city, pid, label=None):
    return {"province": pr, "city": city, "sourceCity": city, "campus": label or city,
            "placeId": pid, "matchStatus": "matched" if pid else "outside_coverage"}


def school(number, name, campuses):
    return {"dliNumber": number, "name": name, "campuses": campuses}


def place(pid, num):
    return {"id": pid, "geo": {"cma": {"level": "cma", "id": num, "dguid": "2021S0503" + num, "vintage": "2021"}}}


class PermitLocationTests(unittest.TestCase):
    def test_hidden_campus_and_unknown_location_exclude_a_school_from_exclusive_counts(self):
        east, west = place("east", "111"), place("west", "222")
        east["province"] = west["province"] = "ON"
        east["geo"]["principalCsd"] = {"id": "3500001"}
        west["geo"]["principalCsd"] = {"id": "3500002"}
        geo = matching.Geography([("3500001", "East"), ("3500002", "West"), ("3500003", "Other")],
                                 [("3500001", east["geo"]["cma"]["dguid"]), ("3500002", west["geo"]["cma"]["dguid"])],
                                 [east, west], [])
        unknown = {**campus("ON", "Unresolved", None), "matchStatus": "unresolved"}
        schools = [school("shared", "One School", [campus("ON", "East", "east", "East, West")]),
                   school("east", "Local", [campus("ON", "East", "east"), campus("ON", "East", "east")]),
                   school("uncertain", "Local and unknown", [campus("ON", "East", "east"), unknown]),
                   school("outside", "Outside", [campus("ON", "Other", None)])]
        correction = {"dliNumber": "shared", "province": "ON", "sourceCity": "East", "campus": "East, West",
                      "additionalCities": ["West"], "reason": "Both cities appear in the Campus field."}
        loc = permits.footprints(schools, [correction], geo)
        self.assertEqual((loc["shared"].place_ids, loc["shared"].exclusive), ({"east", "west"}, None))
        self.assertEqual(loc["east"].exclusive, "east")
        self.assertEqual((loc["uncertain"].exclusive, loc["uncertain"].unresolved), (None, ["Unresolved, ON"]))
        self.assertFalse(loc["outside"].place_ids)
        with self.assertRaisesRegex(ValueError, "changed campus evidence"):
            permits.footprints(schools, [{**correction, "campus": "Old evidence"}], geo)

    def test_join_counts_named_partnership_and_ambiguous_rows_once(self):
        periods = permits.Columns(permits.month_range("2023-01", "2023-12"), [], list(range(12)))
        values = (permits.Tally(10),) * 12
        admin = permits.Workbook(periods, {("ON", "Public Institution", "College legally named"): values,
                                          ("ON", "Public Institution", "College at Partner"): values,
                                          ("ON", "Private Institution", "Same Name"): (permits.HIDDEN,) * 12},
                                 (permits.Tally(20),) * 12, "2023-12-31")
        rows = [{"province": "ON", "name": n, "dliNumber": number} for n, number in
                [("College", "parent"), ("College at Partner", "partner"), ("Same Name", "1"), ("Same Name", "2")]]
        alias = {"province": "ON", "workbookName": "College legally named", "directoryName": "College",
                 "dliNumber": "parent", "reason": "Reviewed name."}
        matched, coverage, report = permits.match_rows(admin, matching.SchoolNames(rows, [alias]))
        self.assertEqual(set(matched), {"parent", "partner"})
        self.assertEqual(coverage["national"], 240)
        self.assertEqual(coverage["matchedPercent"], {"low": 100.0, "high": 100.0})
        self.assertEqual(coverage["unmatched"]["high"], 60)
        self.assertEqual(report["unmatchedInstitutionRows"][0]["candidateDliNumbers"], ["1", "2"])

    def test_rolling_series_base_year_count_bounds_rate_and_non_ranking(self):
        periods = permits.Columns(permits.month_range("2023-01", "2024-01"), ["2023"], list(range(14)))
        counts = {"local": (permits.Tally(10),) * 13 + (permits.Tally(115),),
                  "shared": (permits.HIDDEN,) * 13 + (permits.Tally(15),)}
        locations = {"local": permits.Footprint("Local", {"a"}, "a", ["A, ON"], []),
                     "shared": permits.Footprint("Shared", {"a", "b"}, None, ["A, ON", "B, ON"], [])}
        a, b = place("a", "111"), place("b", "222")
        pop = {"placeId": "a", "metricId": "pop_estimate", "geo": a["geo"]["cma"], "sourceId": permits.POPULATION,
               "period": "2024", "value": 2000}
        result = permits.place_series(a, periods, counts, locations, [pop])
        self.assertEqual(result["rolling12"][:11], [None] * 11)
        self.assertTrue(result["wideRange"])
        self.assertEqual(result["rolling12"][-1], {"low": 120, "high": 180, "inclusiveLow": 120, "exclusiveHigh": 120,
                                                   "suppressedCells": 12, "missingCells": 0})
        self.assertEqual((result["annual"]["2023"]["low"], result["annual"]["2023"]["high"]), (115, 130))
        self.assertAlmostEqual(result["change"]["low"], 100 * (120/130 - 1))
        self.assertAlmostEqual(result["change"]["high"], 100 * (180/115 - 1))
        self.assertEqual(result["per1000"], {"low": 60, "high": 90})
        self.assertEqual([(s["dliNumber"], s["low"], s["high"]) for s in result["multiCampus"]], [("shared", 0, 60)])
        bundle = {"coverage": {"firstMonth": "2023-02", "lastMonth": "2024-01"}, "directoryDate": "2026-11-23"}
        obs = permits.observations_for(a, result, bundle)
        for o in obs:
            self.assertTrue({"rounded", "preliminary", "partial_coverage", "suppressed", "use_with_caution"} <= set(o["flags"]))
        other = permits.place_series(b, periods, counts, locations, [{**pop, "placeId": "b"}])
        self.assertEqual(other["rolling12"][-1]["low"], 0)
        self.assertIsNone(other["population"]["value"])  # mismatched population geography
        self.assertIsNone(other["change"]["low"])  # 2023 exclusive lower bound is zero
        none = permits.place_series(place("c", "333"), periods, counts, locations, [])
        self.assertIsNone(none["rolling12"][-1]["low"])  # no matched workbook school
        self.assertIn("not_available", permits.observations_for(place("c", "333"), none, bundle)[0]["flags"])

    def test_unavailable_institution_reference_is_reported_with_its_prior_receipt(self):
        references = json.loads(permits.REVIEWED.read_text())
        with patch.object(permits, "fetch", side_effect=permits.FetchError("HTTP 403")):
            sources = permits.institution_sources(references)
        self.assertEqual(len(sources), 6)
        self.assertEqual({r["status"] for r in sources}, {"partial"})
        self.assertEqual([r["retrievedAt"] for r in sources], [r["reviewedRetrievedAt"] for r in references["sources"]])

    def test_strict_thresholds_and_reviewed_uncertain_aliases(self):
        self.assertFalse(permits.wide_range({"low": 75, "high": 100}))
        self.assertTrue(permits.wide_range({"low": 70, "high": 100}))
        self.assertFalse(permits.substantial_suppression({"high": 100, "suppressedCells": 2}))
        self.assertTrue(permits.substantial_suppression({"high": 100, "suppressedCells": 3}))
        choices = json.loads(permits.REVIEWED.read_text())
        names = {(a["province"], a["workbookName"]) for a in choices["institutionNames"]}
        self.assertNotIn(("BC", "VanWest College"), names)
        self.assertTrue(all(a["reason"] and a["evidenceUrl"].startswith("https://") for a in choices["institutionNames"]))


if __name__ == "__main__":
    unittest.main()
