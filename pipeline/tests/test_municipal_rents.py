"""Offline CMHC and Statistics Canada municipal profile checks."""
import json
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from housing.municipal_rents import (ASKING_UNITS, DIRECTORY, OUTPUT, advertised_rents, cell,
                                     find_row, provincial_tables, turnover_record)


class MunicipalRentTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.snapshot = json.loads(OUTPUT.read_text())
        cls.rows = cls.snapshot["byCsd"]
        cls.places = {p["csduid"]: p for p in json.loads(DIRECTORY.read_text())}

    def test_dates_and_coverage(self):
        cmhc, asking = self.snapshot["cmhc"], self.snapshot["asking"]
        self.assertGreaterEqual((cmhc["period"], cmhc["released"]), ("2026-10", "2026-12-08"))
        self.assertGreaterEqual((asking["period"], asking["released"]), ("2026-Q2", "2026-09-09"))
        self.assertRegex(asking["period"], r"^20[0-9]{2}-Q[1-4]$")
        self.assertRegex(cmhc["period"], r"^20[0-9]{2}-10$")
        self.assertLessEqual(asking["released"], asking["retrieved"])
        self.assertEqual(len(cmhc["files"]), 11)
        for file in cmhc["files"].values():
            self.assertLessEqual(cmhc["released"], file["retrieved"])
            self.assertTrue(file["url"].startswith("https://assets.cmhc-schl.gc.ca/"))
        self.assertEqual(len(self.rows), 72)
        if self.snapshot["cmhc"]["released"] == "2026-12-08":
            self.assertEqual(sum(r["stock"]["total"]["value"] is not None for r in self.rows.values()), 70)
            self.assertEqual(sum(r["vacancy"]["value"] is not None for r in self.rows.values()), 64)
        self.assertEqual(sum("asking" in r for r in self.rows.values()), 12)
        for code, row in self.rows.items():
            self.assertEqual(row["province"], self.places[code]["province"])
            self.assertEqual(set(row["stock"]), {"studio", "1br", "2br", "3br", "total"})
            self.assertGreaterEqual(row["units"], 0)
            is_cma = row["censusDguid"].startswith("2021S0503")
            self.assertEqual("asking" in row, is_cma)
            self.assertEqual("turnover2br" in row, is_cma)
            if is_cma:
                self.assertTrue(row["centre"].endswith(" CMA"))
                self.assertEqual(set(row["asking"]), set(ASKING_UNITS.values()))
                for item in row["asking"].values():
                    self.assertIn(item["quality"], ["", "E", ".."])
                    self.assertEqual(item["quality"] == "..", item["value"] is None)
            elif row["censusDguid"].startswith("2021S0504"):
                self.assertTrue(row["centre"].endswith(" CA"))
            else:
                self.assertEqual(row["censusDguid"], "2021A0005" + code)
            for item in [*row["stock"].values(), *row.get("turnover2br", {}).values(), row["vacancy"]]:
                self.assertIn(item["quality"], ["a", "b", "c", "d", "**"])
                self.assertEqual(item["quality"] == "**", item["value"] is None)
                if item["value"] is not None:
                    self.assertGreaterEqual(item["value"], 0)
            if row["vacancy"]["value"] is not None:
                self.assertLessEqual(row["vacancy"]["value"], 100)

    def test_separate_rental_concepts(self):
        nanaimo = self.rows["5921007"]
        self.assertEqual((nanaimo["centre"], nanaimo["censusDguid"]), ("Nanaimo CMA", "2021S0503938"))
        if self.snapshot["cmhc"]["released"] == "2026-12-08":
            self.assertEqual(nanaimo["units"], 5932)
        if self.snapshot["asking"]["released"] == "2026-09-09":
            self.assertEqual(nanaimo["asking"]["room"]["value"], 830)
            self.assertEqual(nanaimo["asking"]["2br"]["value"], 2080)
        if self.snapshot["cmhc"]["released"] == "2026-12-08":
            self.assertEqual(nanaimo["stock"]["2br"]["value"], 1993)
            self.assertEqual(nanaimo["vacancy"]["value"], 4.1)
            self.assertEqual(nanaimo["turnover2br"]["changed"]["value"], 2265)
            self.assertEqual(nanaimo["turnover2br"]["unchanged"]["value"], 1907)
        if self.snapshot["asking"]["released"] == "2026-09-09":
            self.assertEqual(self.rows["5933042"]["asking"]["3br"], {"value": 2400, "quality": "E"})
        self.assertEqual(self.rows["3512005"]["centre"], "Belleville - Quinte West CMA")
        self.assertEqual(self.rows["1314014"]["coverage"], "New Brunswick workbook")
        if self.snapshot["cmhc"]["released"] == "2026-12-08":
            self.assertEqual(self.rows["1314014"]["stock"]["2br"]["value"], 1042)
        self.assertEqual(self.rows["2403005"]["centre"], "Gaspé V")

    def test_suppression_zero_and_missing_geography(self):
        if self.snapshot["cmhc"]["released"] == "2026-12-08":
            self.assertEqual(self.rows["4815023"]["vacancy"], {"value": 0.0, "quality": "d"})
            self.assertEqual(self.rows["4802012"]["vacancy"], {"value": None, "quality": "**"})
            self.assertEqual(self.rows["5931020"]["stock"]["total"], {"value": None, "quality": "**"})
            self.assertEqual(self.rows["5949011"]["stock"]["total"]["value"], 1149)
            self.assertIsNone(self.rows["5949011"]["stock"]["2br"]["value"])
        for code in ("5923025", "5923019", "4815035", "1202006", "1206006", "4812002", "6204020"):
            self.assertNotIn(code, self.rows)

    def test_workbook_guards(self):
        for value, flag, rate in [("**", "a", False), ("1,2", "a", False), ("", None, False),
                                  ("1,800", "e", False), ("100.1", "b", True), ("-1.0", "d", True)]:
            with self.assertRaises(ValueError):
                cell([value, flag], 0, rate)
        for rows in [[], [["Town CA"], ["Town CA"]], [["Town CMA"]]]:
            with self.assertRaises(ValueError):
                find_row(rows, "Town CA")
        rows = [[None] * 26 for _ in range(8)]
        rows[2][0] = "1.1.1 Private Apartment Vacancy Rates (%), by Bedroom Type - Alberta 10,000+"
        rows[5][1] = "Studio"
        rows[6][0], rows[6][3] = "Centre", "Oct-25"
        with self.assertRaisesRegex(ValueError, "Missing Studio"):
            provincial_tables({"Table 1.1.1": SimpleNamespace(values=rows)}, "Alberta", "Oct-26")
        rows = [[None] * 44 for _ in range(11)]
        rows[1][0] = "6.0 Average Rent for Turnover and Non-turnover Units"
        rows[9][0], rows[10][0] = "Centre", "Town CMA"
        with self.assertRaisesRegex(ValueError, "turnover columns"):
            turnover_record(rows, "Town CMA", "Oct-26")

    def test_brandon_provincial_workbook(self):
        # A second CA follows Brandon. Choosing the last row would use its prices.
        import openpyxl
        from housing.municipal_rents import cmhc
        book = openpyxl.Workbook()
        for key, title, span, offset in [
            ("1.1.1", "Private Apartment Vacancy Rates (%)", 5, 2),
            ("1.1.2", "Private Apartment Average Rents ($)", 4, 2),
            ("1.1.3", "Number of Private Apartment Units in the Universe", 2, 1),
        ]:
            sheet = book.create_sheet("Table " + key)
            sheet["A3"] = f"{key} {title}, by Bedroom Type - Manitoba 10,000+"
            sheet["A7"], sheet["A8"], sheet["A9"] = "Centre", "Brandon CA", "Other CA"
            for i, group in enumerate(["Studio", "1 Bedroom", "2 Bedroom", "3 Bedroom +", "Total"]):
                col = 2 + span * i
                sheet.cell(6, col, group)
                sheet.cell(7, col, "Oct-25")
                sheet.cell(7, col + offset, "Oct-26")
                sheet.cell(8, col + offset, "1.9" if key == "1.1.1" else "860")
                sheet.cell(9, col + offset, "99")
                if span > 2:
                    sheet.cell(8, col + offset + 1, "a")
            sheet["A10"] = "§ based on the 2021 census geographic definitions"
        place = dict(id="brandon", province="MB", cma=dict(id="610", level="ca", name="Brandon"), part=None)
        rent, vacancy = cmhc.read_centre(book, place, "Oct-26")
        self.assertEqual(rent["1br"]["Oct-26"], ("860", "a"))
        self.assertEqual(vacancy["total"]["Oct-26"], ("1.9", "a"))
        with self.assertRaisesRegex(ValueError, "geography"):
            cmhc.read_centre(book, place | {"province": "ON"}, "Oct-26")
        with self.assertRaisesRegex(ValueError, "Missing Studio"):
            cmhc.read_centre(book, place, "Oct-27")
        prices = book["Table 1.1.2"]
        prices["I8"] = "z"
        with self.assertRaisesRegex(ValueError, "quality code"):
            cmhc.read_centre(book, place, "Oct-26")
        prices["I8"], prices["A9"] = "a", "Brandon CA"
        with self.assertRaisesRegex(ValueError, "found 2"):
            cmhc.read_centre(book, place, "Oct-26")
        book.close()

    def test_brandon_snapshot(self):
        observations = json.loads((Path(__file__).resolve().parents[2] / "public/data/observations.json").read_text())
        rows = [o for o in observations if o["placeId"] == "brandon" and o["sourceId"].startswith("cmhc-rms-")]
        self.assertEqual(len(rows), 5)
        self.assertTrue(all(o["geo"]["dguid"] == "2021S0504610" and "Brandon CA" in o["note"] for o in rows))
        if rows[0]["period"] == "2026-10":
            self.assertEqual({o["metricId"]: o["value"] for o in rows}, {
                "rent_cmhc_avg_studio": 639, "rent_cmhc_avg_1br": 860, "rent_cmhc_avg_2br": 1121,
                "rent_cmhc_avg_3br": 1465, "rent_vacancy_rate": 1.9,
            })

    def test_asking_guards(self):
        rows = [{"REF_DATE": "2026-04", "GEO": "Nanaimo, Census metropolitan area (CMA)",
                 "Estimates": "Average asking rent", "UOM": "Dollars", "SCALAR_FACTOR": "units",
                 "SYMBOL": "", "TERMINATED": "", "Rental unit type": unit, "VALUE": "890", "STATUS": ""}
                for unit in ASKING_UNITS]
        self.assertEqual(advertised_rents(rows, "Nanaimo", "2026-04")["room"]["value"], 890)
        for change in [{"Estimates": "Average paid rent"}, {"STATUS": "F"}, {"STATUS": ".."},
                       {"GEO": "Nanaimo"}, {"REF_DATE": "2025-04"}, {"UOM": "Percent"}, {"VALUE": ""}]:
            with self.subTest(change=change), self.assertRaises(ValueError):
                advertised_rents([rows[0] | change, *rows[1:]], "Nanaimo", "2026-04")
        for invalid in (rows[:-1], rows + rows):
            with self.assertRaises(ValueError):
                advertised_rents(invalid, "Nanaimo", "2026-04")


if __name__ == "__main__":
    unittest.main()
