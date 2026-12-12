"""Offline checks for discovery, employer verification and geographic attribution."""
import json
from pathlib import Path
import sys
import unittest

import requests

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from jobs.run import area_patterns, build_snapshot, canadian_locations
from jobs.sources import Key, board_jobs, candidates, discover, posting_key

PLACES = json.loads((Path(__file__).resolve().parents[2] / "public/data/places.json").read_text())
OLD = "2026-12-01T10:00:00+00:00"
NOW = "2026-12-08T10:00:00+00:00"
A = Key("greenhouse", "example", "101")
B = Key("greenhouse", "second", "102")
POST = {"id": 101, "company_name": "Example", "title": "Developer", "location": {"name": "Toronto, ON"},
        "absolute_url": "https://example.com/jobs/101", "first_published": "2026-11-20T08:01:00Z"}
HEADER = "| Company | Role | Location | Posted | Visa | **Apply** |\n|--|--|--|--|--|--|\n"
ROW = "| **Example** | Developer | Toronto | 3d | | [Apply](https://zapply.jobs/l/d/greenhouse-example-101?s=source) |"


class JobsTests(unittest.TestCase):
    def test_discover_markdown_json_and_tracking_duplicates(self):
        self.assertEqual(candidates("zapply-jobs", HEADER + ROW), {A: "Example"})
        tracked = "https://job-boards.greenhouse.io/example/jobs/101?gh_src=abc"
        body = json.dumps([{"status": "open", "company": "Example", "link": tracked},
                           {"status": "closed", "company": "Other", "link": tracked.replace("101", "999")}])
        self.assertEqual(candidates("frogg", body), {A: "Example"})
        html_table = ('| Company | Role | Apply |\n|---|---|---|\n| Example | Dev | Closed |\n'
                      f'  | ↳ | Eng | <a href="{tracked}">Apply</a> | <!--row:101-->')
        self.assertEqual(candidates("intern-radar", html_table), {A: "Example"})
        self.assertIsNone(posting_key(tracked.replace("greenhouse.io", "greenhouse.io.evil.example")))
        self.assertIsNone(posting_key("https://jobs.lever.co/a/../../admin"))
        with self.assertRaises(ValueError):
            candidates("zapply-jobs", "This page has moved")

    def test_location_uses_employer_country_and_does_not_confuse_city_with_province(self):
        areas = area_patterns(PLACES)
        def check(label, country=None):
            return canadian_locations([(label, country)], areas)
        self.assertEqual(check("Vancouver, WA", "US"), ([], []))
        self.assertEqual(check("London"), ([], []))
        self.assertEqual(check("Vancouver, BC")[1], ["vancouver"])
        self.assertEqual(check("Mississauga", "CA")[1], ["toronto"])
        self.assertEqual(check("Montréal, Québec, Canada")[1], ["montreal"])
        self.assertEqual(check("Québec City, QC")[1], ["quebec-city"])
        self.assertEqual(check("London, UK / Toronto, Canada")[1], ["toronto"])
        self.assertEqual(check("Remote (US | Canada)")[1], [])

    def test_qualified_localities_and_spelling_variants(self):
        areas = area_patterns(PLACES)
        for label, expected in [
            ("Sudbury, ON, Canada", ["sudbury"]), ("Sudbury, MA", []),
            ("Pointe-Claire, Québec", ["montreal"]), ("Caledon, ON", ["toronto"]),
            ("North York, ON", ["toronto"]), ("Etobicoke, Ontario", ["toronto"]),
            ("St John's, NL", ["st-johns"]), ("St. John’s, Newfoundland and Labrador", ["st-johns"]),
            ("Saint John, NB", ["saint-john"]), ("Kingston, ON, Canada", []),
            ("Kingston, PE, Canada", ["charlottetown"]), ("Kingston, NB, Canada", ["saint-john"]),
        ]:
            with self.subTest(label=label):
                self.assertEqual(canadian_locations([(label, None)], areas)[1], expected)

    def test_employer_state_wins_and_unknown_boards_keep_the_previous_check(self):
        groups = {(A.provider, A.board): {A: {"zapply-jobs": "Example", "frogg": "Example"}},
                  (B.provider, B.board): {B: {"frogg": "Second"}}}
        def success(board, keys):
            return {key.vacancy: POST for key in keys}
        old = build_snapshot(groups, {}, PLACES, {}, OLD, success, lambda key: {**POST, "content": "<p>Develop the product.</p>"})
        self.assertEqual(len(old["postings"]), 2)
        self.assertEqual(old["postings"][0]["collections"], ["frogg", "zapply-jobs"])
        def refresh(board, keys):
            if board[1] == A.board:
                raise requests.Timeout("test timeout")
            return {}  # employer removed B even though the collection still lists it
        updated = build_snapshot(groups, {}, PLACES, old, NOW, refresh)
        self.assertEqual([job["id"] for job in updated["postings"]], [A.identifier()])
        self.assertEqual(updated["postings"][0]["retrievedAt"], OLD)
        self.assertEqual(updated["postings"][0]["description"], "Develop the product.")
        self.assertEqual(updated["failedBoards"], ["greenhouse/example"])

    def test_restricted_and_unlisted_roles(self):
        uuid = "abcdefab-1234-1234-1234-000000000001"
        key = posting_key(f"https://zapply.jobs/l/d/ashby-company-{uuid}")
        self.assertEqual(key, Key("ashby", "company", uuid))
        def read(_url):
            return {"jobs": [{"id": uuid, "isListed": False}]}
        self.assertEqual(board_jobs(("ashby", "company"), [key], read), {})
        def incomplete(_url):
            return {"jobs": [POST], "meta": {"total": 200}}
        with self.assertRaises(ValueError):
            board_jobs(("greenhouse", "example"), [A], incomplete)

    def test_broken_collection_keeps_discoveries_for_a_fresh_employer_check(self):
        previous = {"sources": {"frogg": {"lastReadAt": OLD, "supportedCandidates": 1}},
                    "postings": [{"id": B.identifier(), "employer": "Second", "collections": ["frogg"]}]}
        def read(url, **kwargs):
            if url.endswith("listings.json"):
                raise OSError("test outage")
            return HEADER + ROW
        groups, sources = discover(previous, NOW, read)
        self.assertFalse(sources["frogg"]["available"])
        self.assertEqual(sources["frogg"]["lastReadAt"], OLD)
        self.assertIn(B, groups[B.provider, B.board])
        self.assertIn(A, groups[A.provider, A.board])


def load_tests(loader, tests, pattern):
    adapters = loader.discover(str(Path(__file__).resolve().parent / "tests"), pattern="test_*.py")
    return unittest.TestSuite([tests, adapters])


if __name__ == "__main__":
    unittest.main()
