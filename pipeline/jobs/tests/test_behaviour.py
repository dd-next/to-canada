import json
import unittest
from datetime import datetime, timezone

from jobs.sections import behaviour


BOARD = behaviour.BOARD
NOW = datetime(2026, 12, 9, 18, tzinfo=timezone.utc)
TITLE = "Behaviour Interventionist - Calgary"
KEY = "cCv93ZhtkF"
URL = f"{BOARD}/{KEY}/Behaviour-Interventionist-Calgary"


def board(links=(), next_page=None):
    rows = "".join(f'<li class="list-group-item"><a href="{url}">{title}</a></li>' for url, title in links)
    more = f'<a rel="next" href="{next_page}">Next</a>' if next_page else ""
    return f'<div class="jobs-list"><ul class="list-group">{rows}</ul>{more}</div>'


def posting(url=URL, title=TITLE, address=None, expires="2026-12-09", form=True, description=None):
    address = address if address is not None else {"addressLocality": "Calgary", "addressRegion": "AB", "postalCode": "T2E 7W7"}
    record = {"@type": "JobPosting", "url": url, "title": title, "jobLocation": {"address": address},
              "hiringOrganization": {"name": "Monarch House"}, "datePosted": "2026-10-07", "validThrough": expires}
    if description is not None:
        record["description"] = description
    application = '<form id="form_submit_new_resume"></form>' if form else ""
    return f'<script type="application/ld+json">{json.dumps(record)}</script>{application}'


class BehaviourTest(unittest.TestCase):
    def test_category_country_and_attribution(self):
        unrelated = f"{BOARD}/Other01/Occupational-Therapist"
        volunteer = f"{BOARD}/Other02/Volunteer-Behaviour-Interventionist"
        fixtures = {BOARD: board([(URL, TITLE), (unrelated, "Occupational Therapist"), (volunteer, "Volunteer Behaviour Interventionist")]), URL: posting()}
        jobs = list(behaviour.openings(fixtures.__getitem__, NOW))
        self.assertEqual(len(jobs), 1)
        job = jobs[0]
        self.assertEqual(job.id, f"jazzhr/monarchhouse/{KEY}")
        self.assertEqual(job.locations, [("Calgary, AB, Canada", "CA")])
        self.assertEqual(job.posted_date, "2026-10-07")
        self.assertEqual(job.url, URL)
        self.assertIsNone(job.international)

    def test_description_uses_only_the_matching_job_record(self):
        source = posting(description='<p>Implement the child’s behavioural plan.</p><ul><li>Evenings from 3–7 pm.</li>'
                                     '<li>Starts at $23.50 per hour.</li></ul>') + '<footer>Application form questions</footer>'
        description = behaviour.opening(source, KEY, NOW).description
        self.assertIn('Implement the child’s behavioural plan.', description)
        self.assertIn('• Evenings from 3–7 pm.\n• Starts at $23.50 per hour.', description)
        self.assertNotIn('Application form questions', description)
        self.assertIsNone(behaviour.opening(posting(), KEY, NOW).description)

    def test_foreign_unconfirmed_country_closed_and_expired(self):
        records = [
            posting(address={"addressLocality": "Columbus", "addressRegion": "OH", "addressCountry": {"name": "US"}}),
            posting(address={"addressLocality": "Calgary", "addressRegion": "AB"}),
            posting(address={"addressLocality": "Calgary", "addressRegion": "AB", "postalCode": "90210"}),
            posting(expires="2026-12-08"), posting(expires="2026-12-09T17:00:00+00:00"),
            posting(form=False), "<p>This position has been filled.</p>", None,
        ]
        for record in records:
            with self.subTest(record=str(record)[:70]):
                responses = {BOARD: board([(URL, TITLE)]), URL: record}
                self.assertEqual(list(behaviour.openings(responses.__getitem__, NOW)), [])

    def test_expiry_in_employers_local_time(self):
        # Late evening in Calgary on the employer's final application date.
        midnight_utc = datetime(2026, 12, 10, 1, tzinfo=timezone.utc)
        self.assertIsNotNone(behaviour.opening(posting(), KEY, midnight_utc))
        self.assertIsNone(behaviour.opening(posting(), KEY, datetime(2026, 12, 10, 12, tzinfo=timezone.utc)))

    def test_neighbourhood_is_linked_only_at_its_confirmed_clinic_address(self):
        cases = [
            ("Leaside", "ON", "M4G 1Z2", "Leaside, East York, Toronto, ON, Canada"),
            ("Burquitlam", "BC", "V3J 1R4", "Burquitlam, Burnaby, BC, Canada"),
            ("Leaside", "BC", "M4G 1Z2", "Leaside, BC, Canada"),
            ("Burquitlam", "BC", "V3J 9Z9", "Burquitlam, BC, Canada"),
        ]
        for city, province, postal, expected in cases:
            with self.subTest(city=city, province=province, postal=postal):
                address = {"addressCountry": "CA", "addressLocality": city, "addressRegion": province, "postalCode": postal}
                self.assertEqual(behaviour.opening(posting(address=address), KEY, NOW).locations, [(expected, "CA")])

    def test_complete_board_and_pagination(self):
        second = BOARD + "?page=2"
        rows = {BOARD: board([], second), second: board([(URL, TITLE)]), URL: posting()}
        self.assertEqual(len(list(behaviour.openings(rows.__getitem__, NOW))), 1)
        self.assertEqual(list(behaviour.openings(lambda _: board(), NOW)), [])
        for broken in [None, "<p>Service unavailable</p>", '<div class="jobs-list"><ul class="list-group"><li class="list-group-item">missing</li></ul></div>', board([], BOARD)]:
            with self.subTest(broken=broken), self.assertRaises(ValueError):
                list(behaviour.openings(lambda _, body=broken: body, NOW))
        with self.assertRaises(ValueError):
            behaviour.opening(posting(url=f"{BOARD}/OtherID/Changed"), KEY, NOW)
        with self.assertRaises(ValueError):
            behaviour.opening("<h1>Unexpected response</h1>", KEY, NOW)


if __name__ == "__main__":
    unittest.main()
