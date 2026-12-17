"""Offline checks for published provincial round dates, counts and identity."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ingest import merge_source
from provincial_draws import NL_PAGE, PEI_PAGE, parse_nl, parse_pei

FIXTURES = Path(__file__).resolve().parent / "fixtures"


def fixture(name):
    return (FIXTURES / name).read_text(encoding="utf-8")


class ProvincialDrawTests(unittest.TestCase):
    def test_pei_uses_round_dates_and_excludes_annual_total(self):
        rows = parse_pei(fixture("pei-eoi.html"))
        self.assertEqual([item["publishedAt"] for item in rows],
                         ["2026-01-15", "2026-11-09", "2026-11-20"])
        self.assertEqual([item["id"] for item in rows],
                         ["pei-eoi-draws:" + item["publishedAt"] for item in rows])
        self.assertEqual({item["url"] for item in rows}, {PEI_PAGE})
        self.assertEqual(rows[-1]["programIds"], ["pe-pnp"])
        self.assertIn("116 invitations issued", rows[-1]["description"])
        self.assertIn("Business Work Permit Entrepreneur: 0", rows[-1]["description"])
        self.assertTrue(all("International graduates" not in item["description"] for item in rows))
        self.assertTrue(all(item["type"] == "provincial_draw" and "draw" not in item for item in rows))

    def test_pei_business_threshold_is_preserved_separately_from_labour_count(self):
        raw = fixture("pei-eoi.html").replace(
            "<td>0</td><td>-</td><td>26</td><td>26</td>",
            "<td>1</td><td>80</td><td>25</td><td>26</td>",
        )
        raw = raw.replace("<td>0</td><td>&nbsp;</td><td>334", "<td>1</td><td>&nbsp;</td><td>333")
        description = parse_pei(raw)[0]["description"]
        self.assertIn("Labour & Express Entry: 25", description)
        self.assertIn("Minimum point threshold for business invitations: 80", description)
        self.assertNotIn("CRS", description)

    def test_nl_uses_each_issued_date_and_only_programs_named_in_notes(self):
        rows = parse_nl(fixture("nl-ita.html"))
        self.assertEqual([item["id"] for item in rows],
                         ["nl-ita-updates:2026-11-13", "nl-ita-updates:2026-12-01",
                          "nl-ita-updates:2026-12-07"])
        self.assertEqual(rows[0]["programIds"], ["nl-nlpnp"])
        self.assertEqual(rows[-1]["programIds"], ["nl-nlpnp", "aip"])
        self.assertEqual(rows[-1]["description"], "34 invitations issued. NLPNP – 26, AIP – 8")
        self.assertNotIn("draw", rows[-1])
        self.assertEqual({item["url"] for item in rows}, {NL_PAGE})

    def test_round_correction_updates_one_entry_and_an_omitted_round_survives(self):
        raw = fixture("nl-ita.html")
        rows = parse_nl(raw)
        first, state = merge_source({}, rows, {"id": "nl-ita-updates"}, "2026-12-08T00:00:00Z")
        corrections = parse_nl(raw.replace("<td>34</td>", "<td>35</td>").replace("26, AIP", "27, AIP"))
        after, _ = merge_source({"entries": first, "sources": [state]}, corrections[-1:],
                                {"id": "nl-ita-updates"}, "2026-12-08T06:00:00Z")
        self.assertEqual(len(after), len(first))
        corrected = next(item for item in after if item["id"] == rows[-1]["id"])
        self.assertEqual(corrected["firstSeenAt"], "2026-12-08T00:00:00Z")
        self.assertEqual(corrected["contentChangedAt"], "2026-12-08T06:00:00Z")
        self.assertIn("35 invitations issued", corrected["description"])

    def test_empty_unrelated_or_damaged_tables_raise_for_source_isolation(self):
        pei, nl = fixture("pei-eoi.html"), fixture("nl-ita.html")
        for parser, raw in [(parse_pei, "<h1>Request blocked</h1>"),
                            (parse_nl, "<table><tr><td>Other statistics</td></tr></table>"),
                            (parse_pei, pei.replace("Invitation Date", "Year prior")),
                            (parse_pei, pei.replace("11/20/2026", "02/30/2026")),
                            (parse_pei, pei.replace("<td>116</td><td>116", "<td>116</td><td>117")),
                            (parse_nl, nl.replace("Number of ITAs Issued", "Invitations remaining")),
                            (parse_nl, nl.replace("<td>34</td>", "<td>34.1</td>"))]:
            with self.subTest(parser=parser.__name__, excerpt=raw[-80:]), self.assertRaises(ValueError):
                parser(raw)


if __name__ == "__main__":
    unittest.main()
