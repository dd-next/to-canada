import json
import unittest
from datetime import datetime, timezone

from jobs.sections import ecebc


BOARD = ecebc.BOARD
NOW = datetime(2026, 12, 9, 18, tzinfo=timezone.utc)
TITLE = "Early Childhood Educator / Early Childhood Educator Assistant (ECEA)"
POST = BOARD + "/2733"
SECOND = BOARD + "/search?ccm_paging_p=2"


def index(rows, next_url=None, other_page=None):
    markup = ['<div id="search-results"><div class="search-row search-header">Jobs</div>']
    for identifier, title in rows:
        markup.append(f'<div class="search-row"><div><p class="job-title">{title}</p></div>')
        markup.append(f'<div><a href="{BOARD}/{identifier}">View Details</a></div></div>')
    if next_url:
        markup.append(f'<a href="{next_url}" rel="next">Next</a>')
    if other_page:
        markup.append(f'<a href="{other_page}">2</a>')
    if not rows:
        markup.append("<p>No matching postings</p>")
    return "".join(markup) + "</div>"


def detail(*, title=TITLE, country="CA", region="BC", postal=None, employer="Example Community Childcare",
           closes="until filled", valid_through="2027-01-04T23:59:59-0800", instructions="Please email your resume to hr@example.ca.",
           contact="", description="Child-facing infant and toddler program"):
    record = {"@type": "JobPosting", "title": title, "hiringOrganization": {"name": employer},
              "jobLocation": {"address": {"addressLocality": "Lumby", "addressRegion": region, "addressCountry": country, "postalCode": postal}},
              "datePosted": "2026-12-01", "validThrough": valid_through, "description": description}
    markup = [f'<script type="application/ld+json">{json.dumps(record)}</script>']
    for key, value in (("Closing Date", closes), ("Instructions", instructions), ("Contact Info", contact)):
        markup.append(f'<div class="row"><div class="col-sm-12"><strong>{key}:</strong></div>')
        markup.append(f'<div class="col-sm-12"><p>{value}</p></div></div>')
    return "".join(markup)


class EcebcTests(unittest.TestCase):
    def test_complete_pages_suitable_roles_and_crawl_delay(self):
        rows = {BOARD: index([("2733", TITLE), ("2734", "Professional Development Registration Coordinator")], SECOND),
                SECOND: index([("2613", "Infant Toddler Educator"), ("2714", "Program Manager")]),
                POST: detail(), BOARD+"/2613": detail(title="Infant Toddler Educator")}
        calls, delays = [], []
        def read(url):
            calls.append(url)
            return rows[url]
        jobs = list(ecebc.openings(read=read, pause=delays.append, now=NOW))
        self.assertEqual(calls, [BOARD, SECOND, POST, BOARD+"/2613"])
        self.assertEqual(delays, [10, 10, 10])
        self.assertEqual([j.id for j in jobs], ["ecebc/job-postings/2733", "ecebc/job-postings/2613"])
        job = jobs[0]
        self.assertEqual((job.url, job.title, job.employer, job.locations, job.posted_date),
                         (POST, TITLE, "Example Community Childcare", [("Lumby, BC, Canada", "CA")], "2026-12-01"))
        self.assertIsNone(job.international)

    def test_assistant_variants_keep_their_own_titles(self):
        for title in ("Early Childhood Assistant", "Early Childhood Educator Assistant",
                      "ECEA", "Childcare ECA", "ECA", "Early Childhood Education Assistant"):
            with self.subTest(title=title):
                self.assertTrue(ecebc.eligible_title(title))
                self.assertEqual(ecebc.opening(POST, detail(title=title), NOW).title, title)
        self.assertFalse(ecebc.eligible_title("ECA Program Director"))

    def test_inline_facts_keep_work_authorization_certificates_and_pay_conditions(self):
        body = detail(description="<p>Support infants and toddlers during play.</p>"
                      "<p>Hold a valid BC ECE certificate or ECEA certificate.</p>"
                      "<p>Canadian citizenship or permanent resident status is required.</p>")
        body += ('<div class="row job-posting-content">'
                 '<div class="row"><div><h3 class="title">Hours Per Week:</h3><p>Monday - Friday</p></div>'
                 '<div><h3 class="title">Type of Child Care:</h3><p>Infant/Toddler</p></div></div>'
                 '<div class="row"><div><h3 class="title">Qualifications:</h3></div><div>Basic ECE</div></div>'
                 '<div class="row"><div><h3 class="title">Salary &amp; Benefits:</h3></div>'
                 '<div><p>$22.00–$28.50 per hour, depending on qualifications.</p>'
                 '<p>Benefits after probation.</p><p>Contact private@example.ca</p></div></div></div>'
                 '<footer>Private footer text</footer>')
        opening = ecebc.opening(POST, body, NOW)
        for part in ("Support infants and toddlers", "ECE certificate or ECEA certificate", "permanent resident",
                     "Schedule: Monday - Friday", "Infant/Toddler", "$22.00–$28.50 per hour, depending",
                     "Benefits after probation."):
            self.assertIn(part, opening.description)
        for fragment in ("Basic ECE", "Hours per week: Monday", "@", "Private footer", "Please email"):
            self.assertNotIn(fragment, opening.description)
        self.assertIsNone(opening.international)

    def test_earliest_real_deadline_wins_including_instructions(self):
        newyear = "2027-01-04T23:59:59-0800"
        day_end = datetime(2026, 12, 16, 23, 59, 59, 999999, tzinfo=ecebc.PACIFIC).astimezone(timezone.utc).isoformat()
        timed = datetime(2026, 12, 12, 23, 59, tzinfo=ecebc.PACIFIC).astimezone(timezone.utc).isoformat()
        four_pm = datetime(2026, 12, 12, 16, tzinfo=ecebc.PACIFIC).astimezone(timezone.utc).isoformat()
        cases = [
            ("December 16th, 2026", newyear, "Email hr@example.ca", day_end),
            ("January 6th, 2027 (or until filled)", newyear, "Email hr@example.ca", "2027-01-05T07:59:59+00:00"),
            ("until filled", newyear, "Application closes December 12 at 11:59pm. Email hr@example.ca", timed),
            ("December 12th, 2026 at 4:00 p.m.", newyear, "Email hr@example.ca", four_pm),
        ]
        for close, schema, instructions, expected in cases:
            with self.subTest(close=close):
                job = ecebc.opening(POST, detail(closes=close, valid_through=schema, instructions=instructions), NOW)
                self.assertEqual(job.valid_through, expected)
        for text in ("December 4th, 2026", "November 19th, 2026 (or until filled)", "deadline pending confirmation"):
            self.assertIsNone(ecebc.opening(POST, detail(closes=text), NOW))

    def test_closed_ineligible_foreign_duplicate_and_missing_application(self):
        excluded = [detail(country="US"), detail(region="WA", postal="V1V 1V8"), detail(region=None, postal="M4G 1Z2"),
                    detail(title="Team Coordinator"),
                    detail(employer="BrightPath Kids Canada"), detail(employer="Private Family"),
                    detail(valid_through="2026-12-06T23:59:59-0800"), detail(instructions="Thank you for your interest"),
                    detail(instructions='Read our <a href="https://example.ca/about">about page</a>'),
                    detail(title="Early Childhood Program Supervisor"), "<p>This posting is closed.</p>", detail()+"<p>This position has been filled.</p>"]
        for body in excluded:
            with self.subTest(body=body[:125]):
                self.assertIsNone(ecebc.opening(POST, body, NOW))
        self.assertIsNotNone(ecebc.opening(POST, detail(instructions="Please submit your resume by email.", contact="hr@example.ca"), NOW))
        self.assertIsNotNone(ecebc.opening(POST, detail(region=None, postal="V1V 1V8"), NOW))
        self.assertIsNotNone(ecebc.opening(POST, detail(instructions='Apply via <a href="https://careers.example/jobs/764">the employer portal</a>'), NOW))
        self.assertIsNotNone(ecebc.opening(POST, detail(title="Early Childhood Program Supervisor", description="NOC 42202. Leads the infant classroom."), NOW))

    def test_removal_and_malformed_or_partial_catalogue(self):
        for fixtures in [
                {BOARD: index([])},
                {BOARD: index([("2733", TITLE)]), POST: None}]:
            self.assertEqual(list(ecebc.openings(read=fixtures.get, pause=lambda _: None, now=NOW)), [])
        for fixtures in [
                {BOARD: None}, {BOARD: "<p>Unavailable</p>"},
                {BOARD: index([("2733", TITLE)], SECOND), SECOND: index([("2733", TITLE)])},
                {BOARD: index([("2733", TITLE)], BOARD+"/search?ccm_paging_p=3")},
                {BOARD: index([("2733", TITLE)], other_page=SECOND)},
                {BOARD: index([("2733", TITLE)]), POST: "<html>Unexpected page</html>"}]:
            with self.subTest(fixtures=list(fixtures)), self.assertRaises(ValueError):
                list(ecebc.openings(read=fixtures.get, pause=lambda _: None, now=NOW))


if __name__ == "__main__":
    unittest.main()
