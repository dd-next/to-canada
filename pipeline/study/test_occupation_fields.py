"""Tests on original national rows, WDS member notes and the CIP 2021 alternative hierarchy."""
import csv
import io
import json
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from study import fields, occupation_fields as census

FIXTURES = Path(__file__).with_name("fixtures")


class OccupationFieldTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with (FIXTURES / "cip-structure.csv").open(newline="", encoding="utf-8") as source:
            cls.hierarchy, _ = fields.parse_structure(source)
        with (FIXTURES / "cip-alternative.csv").open(newline="", encoding="utf-8") as source:
            cls.groups = census.alternative_groups(source, cls.hierarchy)
        cls.metadata = json.loads((FIXTURES / "occupation-field-metadata.json").read_text(encoding="utf-8"))
        cls.nocs, cls.members, cls.coverage = census.census_members(cls.metadata, cls.groups)
        cls.source = (FIXTURES / "occupation-field-rows.csv").read_bytes()

    def transformed(self, modify):
        rows = list(csv.reader(io.StringIO(self.source.decode())))
        modify(rows)
        output = io.StringIO(newline="")
        csv.writer(output, lineterminator="\n").writerows(rows)
        return census.read_slice(io.BytesIO(output.getvalue().encode()), self.nocs, self.members)

    def test_each_credential_uses_its_own_all_fields_count_and_published_count_limits(self):
        values = census.read_slice(io.BytesIO(self.source), self.nocs, self.members)
        self.assertEqual(set(values), {"00010", "31301", "33102"})
        expected = {
            ("31301", "college"): (88820, 87020, 97.9734, 86018, 88034),
            ("31301", "bachelors"): (193165, 174190, 90.1768, 172820, 175570),
            ("33102", "college"): (116110, 85890, 73.973, 85029, 86760),
            ("33102", "bachelors"): (59190, 23090, 39.01, 22497, 23699),
        }
        for (noc, credential), published in expected.items():
            pop = values[noc][credential]
            health = next(s for s in pop["series"] if s["code"] == "51")
            self.assertEqual((pop["total"], health["count"], health["share"], health["ciLow"], health["ciHigh"]),
                             published)
        self.assertNotIn("13", [s["code"] for s in values["31301"]["college"]["series"]])
        self.assertIn("13", [s["code"] for s in values["33102"]["college"]["series"]])

    def test_census_exception_and_split_series_have_only_verified_members(self):
        self.assertEqual(self.coverage["excludedOccupationAggregates"][0]["includes"],
                         ["00011", "00012", "00013", "00014", "00015"])
        self.assertNotIn("Education", self.members)
        group = next(v for v in self.members.values() if v["code"] == "30C")
        self.assertEqual(len(group["cipPrefixes"]), 11)
        self.assertIn("30.19", group["cipPrefixes"])
        self.assertNotIn("30.01", group["cipPrefixes"])
        self.assertNotIn("30.99", group["cipPrefixes"])
        damaged = json.loads(json.dumps(self.metadata))
        footnote = next(n for n in damaged["footnote"] if n["link"]["footnoteId"] == 5)
        footnote["footnotesEn"] = footnote["footnotesEn"].replace("'30.19 ", "'30.01 ")
        with self.assertRaisesRegex(ValueError, "footnote memberships disagree"):
            census.census_members(damaged, self.groups)
        bad_parent = (FIXTURES / "cip-alternative.csv").read_text(encoding="utf-8").replace(
            "30.1901,30.19,", "30.1901,30.01,")
        with self.assertRaisesRegex(ValueError, "conflicts"):
            census.alternative_groups(io.StringIO(bad_parent), self.hierarchy)

    def test_missing_count_or_interval_symbol_overrides_numeric_placeholder(self):
        def flag(rows):
            for row in rows[1:]:
                if row[7].startswith("31301 ") and row[3].startswith("51. "):
                    if row[6] == "Count":
                        row[21:23] = ["0", "x"]
                    elif row[6].startswith("95% confidence interval lower"):
                        row[17:19] = ["0", "..."]
        values = self.transformed(flag)["31301"]
        health = next(s for s in values["college"]["series"] if s["code"] == "51")
        self.assertEqual(health["count"], 87020)
        self.assertIsNone(health["ciLow"])
        self.assertEqual(health["ciLowFlags"], ["not_available"])
        self.assertEqual(values["bachelors"]["unavailableSeries"], {"51": ["suppressed"]})
        self.assertNotIn("51", [s["code"] for s in values["bachelors"]["series"]])

    def test_thresholds_use_unrounded_proportions_and_missing_denominators_are_unranked(self):
        def set_population(rows):
            for row in rows[1:]:
                if row[6] != "Count" or not row[7].startswith("00010 "):
                    continue
                if row[3] == census.ALL_FIELDS:
                    row[17], row[21] = "2500", "2501"
                elif row[3].startswith("13. "):
                    row[17], row[21] = "25", "25"
                elif row[3].startswith("51. "):
                    row[17] = "24"
        result = self.transformed(set_population)["00010"]
        self.assertIn("13", [s["code"] for s in result["college"]["series"]])
        self.assertNotIn("51", [s["code"] for s in result["college"]["series"]])
        self.assertNotIn("13", [s["code"] for s in result["bachelors"]["series"]])
        def suppress_total(rows):
            for row in rows[1:]:
                if row[7].startswith("00010 ") and row[6] == "Count" and row[3] == census.ALL_FIELDS:
                    row[17:19] = ["0", "x"]
        self.assertEqual(self.transformed(suppress_total)["00010"]["college"],
                         {"total": None, "flags": ["suppressed"], "series": []})

    def test_selects_named_credential_columns_and_requires_complete_unique_cells(self):
        def swap(rows):
            for row in rows:
                row[17:19], row[21:23] = row[21:23], row[17:19]
        self.assertEqual(self.transformed(swap), census.read_slice(io.BytesIO(self.source), self.nocs, self.members))
        for duplicate in (True, False):
            def change(rows):
                match = next(r for r in rows if r[7].startswith("33102 ") and r[3] == census.ALL_FIELDS)
                if duplicate:
                    rows.append(match)
                else:
                    rows.remove(match)
            with self.subTest(duplicate=duplicate), self.assertRaisesRegex(ValueError, "Duplicate|Incomplete"):
                self.transformed(change)

    def test_unexpected_numeric_members_cannot_disappear_if_metadata_is_partial(self):
        incomplete_nocs = {label: code for label, code in self.nocs.items() if code != "31301"}
        with self.assertRaisesRegex(ValueError, "Unrecognized five-digit"):
            census.read_slice(io.BytesIO(self.source), incomplete_nocs, self.members)
        incomplete_fields = {label: group for label, group in self.members.items() if group["code"] != "51"}
        with self.assertRaisesRegex(ValueError, "Unrecognized coded Census field"):
            census.read_slice(io.BytesIO(self.source), self.nocs, incomplete_fields)


if __name__ == "__main__":
    unittest.main()
