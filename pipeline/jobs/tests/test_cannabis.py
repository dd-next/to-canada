import unittest
from unittest.mock import patch

from jobs.sections import cannabis


BOARD = "https://sundial.wd10.myworkdayjobs.com/sndl_careers"
API = "https://sundial.wd10.myworkdayjobs.com/wday/cxs/sundial/sndl_careers"


def listing_page(paths, total, family_count=None):
    page = {"total": total, "jobPostings": [{"externalPath": p} for p in paths]}
    if family_count is not None:
        page["facets"] = [{"facetParameter": "jobFamilyGroup", "values": [
            {"id": next(iter(cannabis.SNDL_FAMILIES)), "descriptor": "Cannabis Retail", "count": family_count},
            {"id": "other", "descriptor": "Liquor Retail", "count": 64},
        ]}]
    return page


def detail(path, **overrides):
    info = {
        "jobReqId": path.split("_")[-1], "title": "Keyholder", "externalUrl": BOARD + path,
        "country": {"descriptor": "Canada"}, "jobRequisitionLocation": {"country": {"alpha2Code": "CA"}},
        "location": "Regina, SK", "additionalLocations": ["North York, ON", "Buffalo, NY"],
        "posted": True, "canApply": True, "startDate": "2025-01-10",
    }
    return {"jobPostingInfo": {**info, **overrides}}


class CannabisFeedTests(unittest.TestCase):
    def test_employer_filters_and_paginated_requisitions(self):
        paths = [f"/job/Regina-SK/Keyholder_R{i}" for i in range(21)]
        search_requests = []

        def read(url, *, payload=None):
            if payload is not None:
                self.assertEqual(url, API + "/jobs")
                self.assertEqual(payload["appliedFacets"], {"jobFamilyGroup": list(cannabis.SNDL_FAMILIES)})
                self.assertEqual(payload["limit"], 20)
                offset = payload["offset"]
                search_requests.append(offset)
                return listing_page(paths[offset:offset+20], 21 if offset == 0 else 0, 21)
            return detail(url.removeprefix(API))

        with patch.object(cannabis, "read_json", side_effect=read):
            jobs = cannabis.FEEDS[1].load()
        self.assertEqual(search_requests, [0, 20])
        self.assertEqual(len(jobs), 21)
        self.assertEqual(jobs[0].id, "workday/sundial/R0")
        self.assertEqual(jobs[0].posted_date, "2025-01-10")
        self.assertEqual(jobs[0].locations, [("Regina, SK", "CA"), ("North York, ON", "CA")])
        self.assertIsNone(jobs[0].international)

    def test_open_canadian_posting_and_sector_scope_required(self):
        path = "/job/Fort-McMurray/Retail_R7"
        cases = [
            {"posted": False}, {"canApply": False}, {"endDate": "2020-01-01"},
            {"country": {"descriptor": "Germany"}, "jobRequisitionLocation": {"country": {"alpha2Code": "DE"}}},
            {"country": {"descriptor": "Canada"}, "jobRequisitionLocation": {"country": {"alpha2Code": "US"}}},
            {"country": {}, "jobRequisitionLocation": {}},
        ]
        for update in cases:
            with self.subTest(update=update), patch.object(cannabis, "read_json", return_value=detail(path, **update)):
                self.assertIsNone(cannabis._opening(path, api=API, board=BOARD, employer="SNDL", tenant="sundial"))
        with patch.object(cannabis, "read_json", return_value=None):
            self.assertIsNone(cannabis._opening(path, api=API, board=BOARD, employer="SNDL", tenant="sundial"))
        with patch.object(cannabis, "read_json", return_value=listing_page([path], 1, 0)):
            with self.assertRaisesRegex(ValueError, "category counts"):
                cannabis.FEEDS[1].load()
        with patch.object(cannabis, "read_json", return_value=listing_page([], 0, 0)):
            self.assertEqual(cannabis.FEEDS[1].load(), [])

    def test_incomplete_or_duplicated_list_is_failure(self):
        path = "/job/Regina-SK/Keyholder_R0"
        for result in (None, listing_page([path], 2), listing_page([path, path], 2)):
            with self.subTest(result=result), patch.object(cannabis, "read_json", return_value=result):
                with self.assertRaises(ValueError):
                    cannabis.FEEDS[0].load()

    def test_uses_employer_canonical_url_and_facility_name(self):
        path = "/job/Value-Buds-Woodbine/Keyholder_R88"
        with patch.object(cannabis, "read_json", return_value=detail(path, externalUrl="https://example.com/job")):
            with self.assertRaisesRegex(ValueError, "canonical"):
                cannabis._opening(path, api=API, board=BOARD, employer="SNDL", tenant="sundial")
        with patch.object(cannabis, "read_json", return_value=detail(path, location="Value Buds Woodbine", additionalLocations=[])):
            opening = cannabis._opening(path, api=API, board=BOARD, employer="SNDL", tenant="sundial")
        self.assertEqual(opening.url, BOARD + path)
        self.assertEqual(opening.locations, [("Value Buds Woodbine", "CA")])


if __name__ == "__main__":
    unittest.main()
