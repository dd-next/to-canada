"""Tests on fragments of IRCC's lookup and the two CIP Canada 2021 structure CSVs."""
import io
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from study import fields

FIXTURES = Path(__file__).with_name("fixtures")
TABLE = (FIXTURES / "field-rows.html").read_text(encoding="utf-8")
FRAGMENT_INVENTORY = {
    ("Agriculture and agri-food", "01.0000"), ("Agriculture and agri-food", "01.9999"),
    ("Education", "13.1202"), ("Education", "13.1207"), ("Healthcare and social services", "60.0299"),
    ("Science, technology, engineering and math (STEM)", "01.9999"),
}


def page(table=TABLE, edition="2027-01-01"):
    # Use a separate test edition for a deliberately shortened, originally dated table.
    return f'<time property="dateModified">{edition}</time>' + table


def parse_fragment(table=TABLE):
    with patch.object(fields, "reviewed_inventory", return_value=("2026-03-09", FRAGMENT_INVENTORY)), \
            patch.object(fields, "previous_snapshot", return_value=None):
        return fields.parse_page(page(table))


class IrccFieldTests(unittest.TestCase):
    def test_original_cells_duplicate_category_memberships_and_unknown_class(self):
        edition, raw = parse_fragment()
        with (FIXTURES / "cip-structure.csv").open(newline="", encoding="utf-8") as source:
            hierarchy, _ = fields.parse_structure(source)
        entries, report = fields.classify_rows(raw, hierarchy)
        self.assertEqual(edition, "2027-01-01")
        self.assertEqual([r["cip"] for r in entries], [r["cip"] for r in raw])
        self.assertEqual((report["sourceRows"], report["uniqueCodes"], report["classifiedCodes"]), (6, 5, 4))
        self.assertEqual(report["multipleCategories"]["01.9999"],
                         ["Agriculture and agri-food", "Science, technology, engineering and math (STEM)"])
        self.assertEqual(report["unclassifiedCodes"], ["60.0299"])
        missing = next(row for row in entries if row["cip"] == "60.0299")
        self.assertIsNone(missing["series"])
        self.assertIsNone(missing["subseries"])
        first = entries[0]
        self.assertEqual(first["cip"], "01.0000")
        self.assertEqual(first["series"]["code"], "01")
        self.assertEqual(first["subseries"], {"code": "01.00", "title": "Agriculture, general"})
        self.assertEqual(first["studyPermitEligibility"], "Your CIP code is eligible.")
        self.assertIsNone(first["studyPermitWindows"])
        self.assertEqual(first["pgwpEligibility"], "Your CIP code is eligible.")

    def test_preserves_text_and_each_of_the_two_published_window_patterns(self):
        _, rows = parse_fragment()
        by_code = {r["cip"]: r for r in rows}
        for code, end, after in (("13.1202", "June 25, 2025", "2025-06-25"),
                                 ("13.1207", "December 17, 2024", "2024-12-17")):
            row = by_code[code]
            for prefix, application in (("studyPermit", "study permit"), ("pgwp", "PGWP")):
                self.assertEqual(row[prefix + "Eligibility"],
                                 f"Your program is eligible if you submitted your {application} application\n"
                                 f"Before November 1, 2024\nAfter {end}")
                self.assertEqual(row[prefix + "Windows"], [{"relation": "before", "date": "2024-11-01"},
                                                           {"relation": "after", "date": after}])
        ambiguous = TABLE.replace("After June 25, 2025", "On or after June 25, 2025")
        _, rows = parse_fragment(ambiguous)
        row = next(r for r in rows if r["cip"] == "13.1202")
        self.assertIn("On or after June 25, 2025", row["studyPermitEligibility"])
        self.assertIsNone(row["studyPermitWindows"])
        self.assertIsNone(row["pgwpWindows"])

    def test_incomplete_tables_and_a_subset_of_the_known_edition_fail(self):
        for broken in (TABLE.replace("</table>", ""), TABLE.replace("PGWP eligibility", "Changed heading"),
                       TABLE.replace("<td>01.0000</td>", ""), TABLE.replace("01.0000", "1.0000"),
                       TABLE + TABLE):
            with self.subTest(fragment=broken[:20]), self.assertRaises(ValueError):
                fields.parse_page(page(broken))
        with self.assertRaisesRegex(ValueError, "reviewed edition"):
            fields.parse_page(page(edition="2026-03-09"))
        with self.assertRaisesRegex(ValueError, "omitted"):
            fields.parse_page(page(edition="2027-01-01"))

    def test_duplicate_membership_or_substituted_category_preserving_counts_fails(self):
        stem = "Science, technology, engineering and math (STEM)"
        with self.assertRaisesRegex(ValueError, "duplicate"):
            parse_fragment(TABLE.replace(stem, "Agriculture and agri-food"))
        with self.assertRaisesRegex(ValueError, "omitted"):
            parse_fragment(TABLE.replace(stem, "Transport"))

    def test_new_editions_may_add_memberships_and_must_retain_prior_additions(self):
        _, original = parse_fragment()
        first = {"sourceId": fields.SOURCE_ID, "sourceUpdated": "2026-03-09", "rows": original}
        added = [*original, {**original[0], "category": "Transport"}]
        with patch.object(fields, "reviewed_inventory", return_value=("2026-03-09", FRAGMENT_INVENTORY)):
            digest = fields.verify_inventory("2027-01-01", added, first)
            previous = {**first, "sourceUpdated": "2027-01-01", "rows": added, "membershipSha256": digest}
            self.assertEqual(fields.verify_inventory("2027-02-01", list(reversed(added)), previous), digest)
            with self.assertRaisesRegex(ValueError, "omitted"):
                fields.verify_inventory("2027-02-01", original, previous)
            with self.assertRaisesRegex(ValueError, "prior .*cannot be verified"):
                fields.verify_inventory("2027-02-01", original, {**previous, "rows": original})
            with self.assertRaisesRegex(ValueError, "predates"):
                fields.verify_inventory("2026-03-09", original, previous)
        # An independently verified inventory of the complete new edition authorizes the removal.
        with patch.object(fields, "reviewed_inventory", return_value=("2027-02-01", FRAGMENT_INVENTORY)):
            self.assertEqual(fields.verify_inventory("2027-02-01", original, previous),
                             fields.membership_digest(FRAGMENT_INVENTORY))

    def test_missing_or_conflicting_taxonomy_parents_cannot_be_guessed_from_digits(self):
        source = (FIXTURES / "cip-structure.csv").read_text(encoding="utf-8")
        for bad_parent in ("01.99", "92.01"):
            data = source.replace("3,Class,01.0000,01.00,", f"3,Class,01.0000,{bad_parent},")
            with self.assertRaisesRegex(ValueError, "parent"):
                fields.parse_structure(io.StringIO(data))


if __name__ == "__main__":
    unittest.main()
