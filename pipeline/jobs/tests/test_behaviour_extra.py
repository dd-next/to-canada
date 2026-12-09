import json
import unittest
from datetime import datetime, timezone
from unittest.mock import Mock, call

from jobs.sections import behaviour_extra as source


NOW = datetime(2026, 12, 9, 16, tzinfo=timezone.utc)
ROOT = "https://behaviourinnovations.com"
DETAIL = ROOT + "/jobs/aba-child-support-worker/"
SECOND = ROOT + "/jobs/complex-needs-behaviour-therapist-aba/"


def index(rows, extra=""):
    return '<div class="awsm-job-listings">' + "".join(
        f'<div class="awsm-job-listing-item" id="awsm-grid-item-{key}"><a class="awsm-job-item" href="{url}">Job</a></div>'
        for key, url in rows) + extra + "</div>"


def detail(identifier="1538", url=DETAIL, address="Fort Frances", title="ABA Child Support Worker",
           description="Work with children through applied behaviour analysis in Fort Frances, North Western Ontario.",
           footer="", form=True, submit=True, form_id=None, **options):
    data = {"@type": "JobPosting", "title": title, "description": description,
            "jobLocation": {"address": address}, "datePosted": "2026-02-05T11:21:08-05:00",
            "hiringOrganization": {"name": source.EMPLOYER}, **options}
    application = (f'<form method="post" id="awsm-application-form"><input type="hidden" name="awsm_job_id" '
                   f'value="{form_id or identifier}">') if form else ""
    if form:
        application += ('<input type="submit">' if submit else '<input type="submit" disabled>') + "</form>"
    return (f'<link rel="canonical" href="{url}"><body class="postid-{identifier}">'
            f'<script type="application/ld+json">{json.dumps(data)}</script>{application}<footer>{footer}</footer></body>')


class BehaviourInnovationsTests(unittest.TestCase):
    def read(self, pages, **kwargs):
        return list(source.openings(read=pages.__getitem__, sleep=kwargs.get("sleep", lambda _: None), now=NOW))

    def test_paginated_read_verifies_ontario_and_every_form(self):
        next_page = source.BOARD + "page/2/"
        pages = {source.BOARD: index([("1538", DETAIL)], f'<a rel="next" href="{next_page}">Next</a>'),
                 next_page: index([("1493", SECOND), ("111", ROOT + "/jobs/administrator/")]),
                 DETAIL: detail(), SECOND: detail(identifier="1493", url=SECOND, address="Greater Hamilton Area",
                         title="Complex Needs Behaviour Therapist (ABA)", footer="Hamilton, Ontario",
                         description="Implement ABA plans for clients with complex needs in the Hamilton area.")}
        delay = Mock()
        jobs = self.read(pages, sleep=delay)
        self.assertEqual([j.id for j in jobs], ["wordpress/behaviourinnovations/1538", "wordpress/behaviourinnovations/1493"])
        self.assertEqual([j.locations for j in jobs], [[("Fort Frances, ON, Canada", "CA")], [("Greater Hamilton Area, ON, Canada", "CA")]])
        self.assertEqual(jobs[0].posted_date, "2026-02-05")
        self.assertTrue(all(j.international is None for j in jobs))
        self.assertEqual(delay.call_args_list, [call(3)] * 3)

    def test_description_retains_conditions_without_application_contacts(self):
        body = ('<p>Provide individual ABA support to children with autism in Fort Frances, Ontario.</p>'
                '<p>Part-time, 6–12 hours a week. Starting pay is $22 per hour.</p>'
                '<p>To Apply: please email your resume to recruiting@example.org</p>')
        pages = {source.BOARD: index([('1538', DETAIL)]), DETAIL: detail(description=body, footer='Office phone')}
        job, = self.read(pages)
        self.assertIn('support to children with autism', job.description)
        self.assertIn('6–12 hours a week. Starting pay is $22 per hour.', job.description)
        self.assertNotIn('@', job.description)
        self.assertNotIn('Office phone', job.description)
        self.assertEqual(job.url, DETAIL)

    def test_closed_expired_unrelated_or_foreign_posts_are_omitted(self):
        for response in (None, detail(form=False), detail(submit=False), "<p>This position has been filled.</p>",
                         detail(validThrough="2026-12-08"), detail(validThrough="2026-12-09T09:00:00-05:00"),
                         detail(address={"addressLocality":"Hamilton", "addressCountry":"NZ"}),
                         detail(address="Hamilton", description="A New Zealand ABA school serving children."),
                         detail(title="ABA Clinic Administrator"), detail(description="Corporate planning in Fort Frances, Ontario.")):
            with self.subTest(response=response):
                self.assertEqual(self.read({source.BOARD:index([("1538",DETAIL)]), DETAIL:response}), [])
        current = detail(validThrough="2026-12-09")
        self.assertEqual(len(self.read({source.BOARD:index([("1538",DETAIL)]), DETAIL:current})), 1)

    def test_form_link_and_board_structure_must_be_recognisable(self):
        for page in (detail(form_id="999"), detail(identifier="999"),
                     detail(url=ROOT+"/jobs/another-opening/"), "<html>Maintenance.</html>"):
            with self.subTest(page=page), self.assertRaises(ValueError):
                self.read({source.BOARD:index([("1538",DETAIL)]), DETAIL:page})
        for board in (None, "<html>Changed index</html>", index([], "<p></p>"),
                      index([("1538","https://other.invalid/jobs/abc/")]),
                      index([("1538",DETAIL)], '<a rel="next" href="/careers/?page=2">Next</a>')):
            with self.subTest(board=board), self.assertRaises(ValueError):
                self.read({source.BOARD:board})
        self.assertEqual(self.read({source.BOARD:index([], "No jobs found.")}), [])


if __name__ == "__main__":
    unittest.main()
