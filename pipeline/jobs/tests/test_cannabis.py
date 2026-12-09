import unittest
from datetime import datetime, timezone
from types import SimpleNamespace
from unittest.mock import call, patch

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
    def test_description_comes_from_the_verified_workday_detail(self):
        path = "/job/Regina-SK/Keyholder_R99-1"
        body = "<p>Responsabilités</p><ul><li>Aider les clients &amp; former le personnel.</li></ul>"
        for original, expected in ((body, "Employment type: Part time\n\nResponsabilités\n\n• Aider les clients & former le personnel."),
                                   ("<p>&nbsp;</p>", None)):
            with self.subTest(original=original):
                response = detail(path, jobReqId="R99", jobDescription=original, timeType="Part time")
                with patch.object(cannabis, "read_json", return_value=response) as read:
                    job = cannabis._opening(path, api=API, board=BOARD, employer="SNDL", tenant="sundial")
                read.assert_called_once_with(API + path)
                self.assertEqual(job.id, "workday/sundial/R99")
                self.assertEqual(job.description, expected)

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


def http_error(status, retry_after=None):
    error = OSError(f"HTTP {status}")
    headers = {} if retry_after is None else {"Retry-After": retry_after}
    error.response = SimpleNamespace(status_code=status, headers=headers)
    return error


class CanopyRequestTests(unittest.TestCase):
    def test_serial_spacing_includes_list_pages_and_details(self):
        paths = ["/job/Toronto-ON/Inventory_JR1", "/job/Barrie-ON/Inventory_JR2"]
        board = "https://canopygrowth.wd3.myworkdayjobs.com/Canopy_Growth_External_Career_Site"
        events = []

        def read(url, *, payload=None):
            if payload is not None:
                offset = payload["offset"]
                events.append(("POST", offset))
                return listing_page([paths[offset]], 2 if offset == 0 else 0)
            path = url[url.index("/job/"):]
            events.append(("GET", path))
            return detail(path, externalUrl=board + path)

        with (patch.object(cannabis, "PAGE_SIZE", 1), patch.object(cannabis, "read_json", side_effect=read),
              patch.object(cannabis, "sleep", side_effect=lambda n: events.append(("wait", n))),
              patch.object(cannabis, "ThreadPoolExecutor") as pool):
            jobs = cannabis.FEEDS[0].load()
        pool.assert_not_called()
        self.assertEqual([job.id for job in jobs], ["workday/canopygrowth/JR1", "workday/canopygrowth/JR2"])
        self.assertEqual(events, [("POST", 0), ("wait", 2), ("POST", 1), ("wait", 2),
                                  ("GET", paths[0]), ("wait", 2), ("GET", paths[1])])

    def test_rate_limited_search_retries_the_same_public_request(self):
        for header, delay in (("9", 9), (None, 60), ("malformed", 60), ("0", 2)):
            with self.subTest(header=header), patch.object(cannabis, "sleep") as pause:
                with patch.object(cannabis, "read_json", side_effect=[http_error(429, header), listing_page([], 0)]) as read:
                    self.assertEqual(cannabis.FEEDS[0].load(), [])
                self.assertEqual(read.call_count, 2)
                self.assertEqual(read.call_args_list[0], read.call_args_list[1])
                self.assertTrue(read.call_args.args[0].endswith("/jobs"))
                self.assertEqual(read.call_args.kwargs["payload"]["offset"], 0)
                pause.assert_called_once_with(delay)

    def test_rate_limited_detail_honours_full_http_date(self):
        now = datetime(2026, 12, 9, 18, 0, 0, 500_000, tzinfo=timezone.utc)
        header = "Wed, 09 Dec 2026 18:01:01 GMT"
        url = ("https://canopygrowth.wd3.myworkdayjobs.com/wday/cxs/canopygrowth/"
               "Canopy_Growth_External_Career_Site/job/Toronto-ON/Inventory_JR1")
        with (patch.object(cannabis, "datetime", wraps=datetime) as clock, patch.object(cannabis, "sleep") as pause,
              patch.object(cannabis, "read_json", side_effect=[http_error(429, header), {"ok": True}]) as read):
            clock.now.return_value = now
            self.assertEqual(cannabis._CanopyReader()(url), {"ok": True})
        self.assertEqual(read.call_args_list, [call(url, payload=None), call(url, payload=None)])
        pause.assert_called_once_with(61)

    def test_long_delay_or_unrelated_status_propagates_without_retry(self):
        now = datetime(2026, 12, 9, 18, 0, 0, tzinfo=timezone.utc)
        for error in (http_error(429, "121"), http_error(429, "Wed, 09 Dec 2026 18:06:00 GMT"), http_error(503)):
            with (self.subTest(error=error), patch.object(cannabis, "datetime", wraps=datetime) as clock,
                  patch.object(cannabis, "sleep") as pause,
                  patch.object(cannabis, "read_json", side_effect=error) as read):
                clock.now.return_value = now
                with self.assertRaises(OSError) as captured:
                    cannabis.FEEDS[0].load()
                self.assertIs(captured.exception, error)
                read.assert_called_once()
                pause.assert_not_called()

    def test_second_rate_limit_aborts_the_pass(self):
        # Covers both a rejected retry and a second limit on a different URL after recovery.
        for recovered in (False, True):
            second_error = http_error(429, "90")
            replies = [http_error(429, "4")]
            if recovered:
                replies.append(listing_page(["/job/Toronto-ON/Inventory_JR1"], 1))
            replies.append(second_error)
            with (self.subTest(recovered=recovered), patch.object(cannabis, "sleep") as pause,
                  patch.object(cannabis, "read_json", side_effect=replies) as read):
                with self.assertRaises(OSError) as captured:
                    cannabis.FEEDS[0].load()
                self.assertIs(captured.exception, second_error)
                self.assertEqual(read.call_count, len(replies))
                self.assertEqual(pause.call_args_list, [call(4), call(2)] if recovered else [call(4)])


if __name__ == "__main__":
    unittest.main()
