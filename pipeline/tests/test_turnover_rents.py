"""Keep the move-in sample reproducible without network access."""
import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from housing.turnover_rents import DATA, OUTPUT, read_table


class TurnoverTests(unittest.TestCase):
    def test_snapshot(self):
        snapshot = json.loads(OUTPUT.read_text(encoding="utf-8"))
        municipal = json.loads((DATA / "municipal-rents.json").read_text(encoding="utf-8"))
        self.assertTrue(snapshot["url"].startswith("https://assets.cmhc-schl.gc.ca/"))
        areas = snapshot["byArea"]
        self.assertEqual(len(areas), 39)
        for dguid, record in areas.items():
            self.assertRegex(dguid, r"^2021S050([34]\d{3}|5(24|35)505)$")
            self.assertEqual(set(record), {"Studio", "1 bedroom", "2 bedroom", "3 bedroom+"})
            for cell in record.values():
                self.assertEqual(cell["quality"] == "**", cell["value"] is None)
                if cell["value"] is not None:
                    self.assertIn(cell["quality"], ["a", "b", "c", "d"])
                    self.assertTrue(0 < cell["value"] <= 10000)
        if municipal["cmhc"]["period"] == snapshot["period"]:
            for extra in municipal["byCsd"].values():
                if "turnover2br" in extra:
                    self.assertEqual(areas[extra["censusDguid"]]["2 bedroom"], extra["turnover2br"]["changed"])

    def test_workbook_validation(self):
        rows = [[None] * 44 for _ in range(12)]
        rows[1][0] = "6.0 Average Rent for Turnover and Non-turnover Units"
        rows[3][0] = "Privately Initiated Apartment Structures of Three Units and Over"
        rows[6][10] = "Turnover units"
        rows[9][0], rows[10][0] = "Centre", "Example CMA"
        rows[11][0] = "§ 2026 and 2025 data are based on the 2021 census geographic definitions."
        for i, label in enumerate(["Studio", "1 Bedroom", "2 Bedroom", "3 Bedroom +"], start=1):
            k = i * 4
            rows[7][k - 1], rows[8][k - 2], rows[9][k] = label, "Average rent ($)", "Oct-26"
            rows[10][k], rows[10][k + 1] = "1,500", "a"
        centres = {"area": "Example CMA"}
        self.assertEqual(read_table(rows, "2026-10", centres)["area"]["2 bedroom"]["value"], 1500)
        for i, j, value in [(6, 10, "Non-turnover units"), (7, 7, "Studio"), (9, 12, "Oct-25"),
                            (10, 4, "25,000"), (10, 5, "e"), (10, 0, "Other CMA"), (11, 0, "2026 boundaries")]:
            original = rows[i][j]
            rows[i][j] = value
            with self.assertRaises(ValueError):
                read_table(rows, "2026-10", centres)
            rows[i][j] = original


if __name__ == "__main__":
    unittest.main()
