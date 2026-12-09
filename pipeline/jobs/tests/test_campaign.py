"""Offline campaign source and category regressions."""
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from jobs.sections import campaign


def greenhouse(job_id, title, location, content=None):
    row = {"id": job_id, "title": title, "absolute_url": f"https://job-boards.greenhouse.io/agency/jobs/{job_id}",
           "location": {"name": location}, "first_published": "2026-09-19T09:00:00Z"}
    if content is not None:
        row["content"] = content
    return row


class CampaignJobsTests(unittest.TestCase):
    def test_exact_greenhouse_match_loads_its_description_and_rechecks_the_detail(self):
        row = greenhouse(21, "Senior Campaigns Manager", "Toronto, ON")
        board = {"jobs": [row], "meta": {"total": 1}}
        detail = {**row, "content": "&lt;p&gt;Lead campaigns across Canada.&lt;/p&gt;"}
        def load(detail):
            with patch.object(campaign, "read_json", side_effect=[board, detail]) as fetch:
                result = list(campaign.load_board("greenhouse", "agency", "Agency", r"media planning"))
                self.assertEqual(fetch.call_count, 2)
                return result
        self.assertEqual(load(detail)[0].description, "Lead campaigns across Canada.")
        self.assertEqual(load({**detail, "title": "Software Engineer"}), [])
        self.assertEqual(load({**detail, "location": {"name": "Denver, Colorado"}}), [])

    def test_listed_ashby_openings_match_canadian_location_and_original_id(self):
        role = {"id": "Board-Record", "title": "Senior Campaigns Manager",
                "jobUrl": "https://jobs.ashbyhq.com/example/Board-Record", "isListed": True,
                "location": "Remote (United States | Canada)", "workplaceType": "Remote",
                "publishedAt": "2026-12-01T12:10:00Z"}
        foreign = {**role, "id": "foreign", "location": "London", "address": {"postalAddress": {"addressCountry": "GB"}}}
        with patch.object(campaign, "read_json", return_value={"jobs": [
            role, foreign, {**role, "id": "unlisted", "isListed": False},
            {**role, "id": "generic", "title": "Talent Community - Campaigns Manager"},
        ]}):
            items = list(campaign.load_board("ashby", "example", "Example", "performance marketing manager"))
        self.assertEqual([j.id for j in items], ["ashby/example/board-record"])
        self.assertEqual((items[0].posted_date, items[0].workplace, items[0].international),
                         ("2026-12-01", "Remote", None))

    def test_adjacent_role_requires_employers_current_campaign_duties(self):
        active = greenhouse(10, "Manager, Media Planning", "Toronto, Canada")
        unrelated = greenhouse(11, "Manager, Media Planning", "Montréal, QC")
        closed = greenhouse(12, "Manager, Media Planning", "Toronto, ON")
        foreign = greenhouse(13, "Manager, Media Planning", "London, on site")
        board = {"jobs": [active, unrelated, closed, foreign], "meta": {"total": 4}}
        with patch.object(campaign, "read_json", side_effect=[
            board, {**active, "content": "&lt;p&gt;You will develop cross-channel media plans.&lt;/p&gt;"},
            {**unrelated, "content": "Our clients manage digital campaigns. You will maintain customer records."}, None,
        ]) as fetch:
            items = list(campaign.load_board("greenhouse", "agency", "Agency", r"manager, media planning"))
        self.assertEqual([(j.id, j.locations) for j in items], [("greenhouse/agency/10", [("Toronto, Canada", None)])])
        self.assertEqual(fetch.call_count, 4)

    def test_require_related_title_as_well_as_campaign_duties(self):
        coordinator = greenhouse(1, "Media Planning Coordinator", "Toronto, Canada")
        marketing = greenhouse(2, "Product Marketing Manager", "Toronto, Canada")
        with patch.object(campaign, "read_json", return_value={"jobs": [coordinator, marketing], "meta": {"total": 2}}) as fetch:
            self.assertEqual(list(campaign.load_board("greenhouse", "agency", "Agency", r"manager, media planning")), [])
        self.assertEqual(fetch.call_count, 1)

    def test_complete_empty_board_is_distinct_from_unavailable_or_truncated(self):
        with patch.object(campaign, "read_json", return_value={"jobs": [], "meta": {"total": 0}}):
            self.assertEqual(list(campaign.load_board("greenhouse", "agency", "Agency", "programmatic manager")), [])
        for invalid in [None, {"jobs": []}, {"jobs": [], "meta": {"total": 17}}]:
            with self.subTest(invalid=invalid), patch.object(campaign, "read_json", return_value=invalid):
                with self.assertRaises(ValueError):
                    list(campaign.load_board("greenhouse", "agency", "Agency", "programmatic manager"))

    def test_changed_job_details_and_country_evidence(self):
        row = greenhouse(81, "Programmatic Manager", "Toronto, Canada")
        payload = {"jobs": [row], "meta": {"total": 1}}
        moved = {**row, "location": {"name": "London, England"}, "content": "Lead integrated campaigns."}
        with patch.object(campaign, "read_json", side_effect=[payload, moved]):
            self.assertEqual(list(campaign.load_board("greenhouse", "agency", "Agency", "programmatic manager")), [])
        self.assertFalse(campaign.canadian([("San Francisco, CA", None), ("Vancouver", "US")]))
        self.assertTrue(campaign.canadian([("London, Ontario or Remote", None)]))

    def test_adjacent_manager_needs_role_duties_not_mentions_of_campaign_staff(self):
        self.assertFalse(campaign.campaign_duties("You will manage onboarding for campaign managers."))
        self.assertFalse(campaign.campaign_duties("Our clients create marketing campaigns."))
        self.assertTrue(campaign.campaign_duties("Develop strategic influencer marketing plans for your brands."))
        self.assertTrue(campaign.campaign_duties("The programmatic manager is responsible for overseeing day-to-day campaign activity."))


if __name__ == "__main__":
    unittest.main()
