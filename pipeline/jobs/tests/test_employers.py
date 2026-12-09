"""Regression tests for combining collections, occupations and employer evidence."""
import unittest

from jobs.employers import Feed, Opening, add_employer_feeds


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
