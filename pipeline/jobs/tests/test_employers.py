"""Regression tests for combining collections, occupations and employer evidence."""
import unittest
from datetime import datetime, timedelta, timezone
from email.utils import format_datetime
from unittest.mock import Mock

import requests

from jobs.employers import Feed, Opening, add_employer_feeds, finalize_postings


DAY = "2026-12-08T12:00:00+00:00"
NEXT = "2026-12-09T12:00:00+00:00"
URL = "https://jobs.example.ca/123"
QUOTE = "We welcome applications from outside Canada for this position."


def opening(quote=None):
    return Opening("lever/example/123", "Manager", "Company", URL, [("Toronto", "CA")], international=quote)


def locate(locations):
    return [name for name, country in locations if country == "CA"], ["toronto"]


def snapshot(date=DAY):
    return {"schemaVersion": 1, "checkedAt": date, "failedBoards": [], "postings": [], "sources": {}}


def unavailable():
    raise OSError("Fixture source unavailable")


class EmployerFeedTests(unittest.TestCase):
    def test_repeat_flags_survive_only_while_both_requisitions_are_open(self):
        now = datetime.fromisoformat(DAY)
        job = {"title": "Cook", "employer": "Example", "description": "Prepare meals.",
               "location": "Toronto", "retrievedAt": DAY}
        rows = finalize_postings([{**job, "id": "1"}, {**job, "id": "2", "title": " COOK "},
                                  {**job, "id": "3", "location": "Ottawa"},
                                  {**job, "id": "4", "title": "Apply for future opportunities"}], now)
        self.assertEqual([row.get("repeatGroup") for row in rows], ["1", "1", None])
        self.assertNotIn("repeatGroup", finalize_postings(rows[1:], now)[0])

    def test_a_server_pause_survives_the_next_scheduled_refresh(self):
        start = datetime.now(timezone.utc).replace(microsecond=0)
        resume = start + timedelta(hours=12)
        source = Feed("example", "Careers", URL, "project", lambda: [opening()])
        first = add_employer_feeds(snapshot(start.isoformat()), {}, [source], locate)
        response = requests.Response()
        response.status_code = 429
        response.headers["Retry-After"] = format_datetime(resume, usegmt=True)
        load = Mock(side_effect=requests.HTTPError("Too Many Requests", response=response))
        feed = Feed(source.id, source.name, source.url, source.field, load)
        throttled = add_employer_feeds(snapshot((start + timedelta(seconds=1)).isoformat()), first, [feed], locate)
        self.assertEqual(throttled["sources"][feed.id]["retryAfter"], resume.isoformat())
        load.reset_mock()
        load.side_effect = None
        load.return_value = [opening()]
        mid = add_employer_feeds(snapshot((start + timedelta(hours=6)).isoformat()), throttled, [feed], locate)
        load.assert_not_called()
        self.assertEqual(mid["postings"][0]["retrievedAt"], start.isoformat())
        self.assertEqual(mid["sources"][feed.id]["retryAfter"], resume.isoformat())
        recovered = add_employer_feeds(snapshot(resume.isoformat()), mid, [feed], locate)
        load.assert_called_once_with()
        self.assertTrue(recovered["sources"][feed.id]["available"])
        self.assertNotIn("retryAfter", recovered["sources"][feed.id])

    def test_merge_multiple_sources_and_only_fresh_overseas_evidence(self):
        feed = Feed("example-pm", "Careers", URL, "project", lambda: [opening()])
        foreign = Feed("example-permits", "International hiring", URL, None, lambda: [opening(QUOTE)])
        verified = add_employer_feeds(snapshot(), {}, [feed, foreign], locate)
        job, = verified["postings"]
        self.assertEqual(job["fields"], ["project"])
        self.assertEqual(job["collections"], ["example-permits", "example-pm"])
        self.assertEqual(job["international"], {"quote": QUOTE, "url": URL})
        broken = Feed(foreign.id, foreign.name, foreign.url, None, unavailable)
        refreshed = add_employer_feeds(snapshot(NEXT), verified, [feed, broken], locate)
        job, = refreshed["postings"]
        self.assertNotIn("international", job)
        self.assertFalse(refreshed["sources"][foreign.id]["available"])
        self.assertEqual(refreshed["sources"][foreign.id]["lastReadAt"], DAY)

    def test_international_opening_can_match_an_occupation_from_its_own_title(self):
        role = Opening("lever/example/42", "Project Manager", "Example", URL, [("Toronto", "CA")], international=QUOTE)
        overseas = Feed("example-abroad", "Overseas", URL, None, lambda: [role])
        professional = Feed("example-pm", "Project jobs", URL, "project", lambda: [])
        job, = add_employer_feeds(snapshot(), {}, [overseas, professional], locate)["postings"]
        self.assertEqual(job["collections"], ["example-abroad"])
        self.assertEqual(job["fields"], ["project"])
        self.assertEqual(job["international"]["quote"], QUOTE)

    def test_confirmed_closure_removes_job_and_failed_source_preserves_date(self):
        feed = Feed("example", "Example", URL, "project", lambda: [opening()])
        initial = add_employer_feeds(snapshot(), {}, [feed], locate)
        failed = Feed(feed.id, feed.name, URL, feed.field, unavailable)
        partial = add_employer_feeds(snapshot(NEXT), initial, [failed], locate)
        self.assertEqual(partial["postings"][0]["retrievedAt"], DAY)
        empty = Feed(feed.id, feed.name, URL, feed.field, lambda: [])
        self.assertEqual(add_employer_feeds(snapshot(NEXT), initial, [empty], locate)["postings"], [])

    def test_expired_deadlines_are_removed_even_during_a_feed_outage(self):
        deadline = "2026-12-09T00:00:00-08:00"
        role = Opening("example/board/2", "Educator", "Centre", URL, [("Vancouver", "CA")], valid_through=deadline)
        feed = Feed("educators", "Educators", URL, "ece", lambda: [role])
        initial = add_employer_feeds(snapshot(), {}, [feed], locate)
        self.assertEqual(initial["postings"][0]["validThrough"], deadline)
        failed = Feed(feed.id, feed.name, URL, feed.field, unavailable)
        self.assertEqual(add_employer_feeds(snapshot(NEXT), initial, [failed], locate)["postings"], [])
        self.assertEqual(add_employer_feeds(snapshot(NEXT), initial, [feed], locate)["postings"], [])

    def test_international_feed_requires_job_specific_evidence_and_canadian_job(self):
        abroad = Opening("lever/example/999", "Chef", "Company", URL, [("Boston", "US")], international=QUOTE)
        feed = Feed("example", "Careers", URL, None, lambda: [opening(), abroad])
        self.assertEqual(add_employer_feeds(snapshot(), {}, [feed], locate)["postings"], [])
