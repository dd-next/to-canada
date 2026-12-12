"""Coverage for mixed-location, multi-currency public employer boards."""
from unittest import TestCase

from jobs.employers import Feed, add_employer_feeds
from jobs.sections.direct import openings, salary_ranges


UUID = "abcdefab-1234-1234-1234-000000000001"
URL = f"https://jobs.ashbyhq.com/example/{UUID}"
CANADA = {"location": "Toronto", "address": {"postalAddress": {"addressCountry": "Canada"}}}
JOB = {"id": UUID, "jobUrl": URL, "title": "Analyst", "isListed": True,
       "location": "London", "address": {"postalAddress": {"addressCountry": "United Kingdom"}},
       "secondaryLocations": [CANADA], "workplaceType": "Remote"}
PAY = {"compensationType": "Salary", "interval": "1 YEAR", "currencyCode": "CAD",
       "minValue": 71000, "maxValue": 79000}
COMP = {"shouldDisplayCompensationOnJobPostings": True,
        "compensation": {"compensationTiers": [
            {"title": "Toronto", "components": [PAY, PAY, {**PAY, "currencyCode": "USD"}]},
            {"title": "Canada", "components": [{**PAY, "interval": "1 HOUR", "minValue": 30, "maxValue": 40}]},
        ]}}


def load(*rows):
    return list(openings("example", "Example", lambda _: {"jobs": list(rows)}))


class DirectTests(TestCase):
    def test_only_active_canadian_openings_with_matching_links(self):
        row, = load(JOB, {**JOB, "isListed": False}, {**JOB, "secondaryLocations": []},
                    {**JOB, "title": "Future Opportunities"})
        self.assertEqual(row.locations, [("Toronto", "Canada")])
        self.assertEqual(row.workplace, "Remote")
        self.assertIsNone(row.international)
        with self.assertRaises(ValueError):
            load({**JOB, "jobUrl": URL.replace("/example/", "/other/")})

    def test_only_public_cad_salary_components_with_separate_tiers(self):
        self.assertEqual(salary_ranges(COMP), [
            {"tier": "Toronto", "period": "year", "min": 71000, "max": 79000},
            {"tier": "Canada", "period": "hour", "min": 30, "max": 40},
        ])
        self.assertFalse(salary_ranges({**COMP, "shouldDisplayCompensationOnJobPostings": False}))
        for invalid in ({"minValue": 99999}, {"minValue": True}, {"interval": "NONE"},
                        {"summary": "USA - All Other States CA$71K"}, {"summary": "On-Target Earnings (OTE)"},
                        {"maxValue": float("inf")}, {"compensationType": "EquityCashValue"}):
            tier = {"components": [{**PAY, **invalid}]}
            self.assertFalse(salary_ranges({**COMP, "compensation": {"compensationTiers": [tier]}}))

    def test_merge_without_implying_overseas_eligibility_and_limit_outage_carryover(self):
        checked = "2026-12-01T12:00:00Z"
        feed = Feed("example", "Example", URL, None, lambda: load({**JOB, **COMP}), all_roles=True)
        data = {"checkedAt": checked, "sources": {"collection": {}}, "postings": [
            {"id": f"ashby/example/{UUID}", "collections": ["collection"], "retrievedAt": checked}
        ]}
        def locate(_):
            return ["Toronto"], ["toronto"]
        fresh = add_employer_feeds(data, {}, [feed], locate)
        row, = fresh["postings"]
        self.assertEqual(row["collections"], ["collection", "example"])
        self.assertEqual(row["payCAD"], salary_ranges(COMP))
        self.assertFalse(fresh["internationalSearch"])
        def failed():
            raise OSError("outage")
        empty = {"checkedAt": "2026-12-08T12:00:00Z", "sources": {}, "postings": []}
        broken = Feed("example", "Example", URL, None, failed, all_roles=True)
        self.assertEqual(add_employer_feeds(empty, fresh, [broken], locate)["postings"], [])
