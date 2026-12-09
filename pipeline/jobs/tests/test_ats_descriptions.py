"""Posting detail fields differ across ATS providers, especially Lever's sections."""
import unittest
from unittest.mock import Mock

from jobs.sources import Key, greenhouse_detail, listing_description


class AtsDescriptionTests(unittest.TestCase):
    def test_greenhouse_reads_the_selected_identified_detail(self):
        key = Key("greenhouse", "employer", "27")
        record = {"id": 27, "content": "&lt;p&gt;Design &amp;amp; build.&lt;/p&gt;"}
        read = Mock(return_value=record)
        self.assertEqual(greenhouse_detail(key, read), record)
        read.assert_called_once_with("https://boards-api.greenhouse.io/v1/boards/employer/jobs/27")
        self.assertEqual(listing_description("greenhouse", record), "Design & build.")
        self.assertIsNone(greenhouse_detail(key, lambda _: None))
        with self.assertRaises(ValueError):
            greenhouse_detail(key, lambda _: {"id": 12})

    def test_ashby_prefers_rich_paragraphs_and_handles_empty_markup(self):
        role = {"descriptionHtml": "<h2>Hours</h2><p>Friday nights.</p>", "descriptionPlain": "Other format"}
        self.assertEqual(listing_description("ashby", role), "Hours\n\nFriday nights.")
        self.assertEqual(listing_description("ashby", {**role, "descriptionHtml": "<p></p>"}), "Other format")

    def test_lever_preserves_qualifications_pay_and_closing_without_duplicating_opening(self):
        role = {"description": "<p>Opening</p><p>Role</p>", "opening": "Opening", "descriptionBody": "Role",
                "lists": [{"text": "Qualifications", "content": "<li>First aid</li><li>Vehicle</li>"}],
                "salaryRange": {"min": 20, "max": 30, "currency": "CAD", "interval": "per-hour-wage"},
                "salaryDescriptionPlain": "Based on experience.", "additionalPlain": "Relocation assistance is available."}
        text = listing_description("lever", role)
        self.assertEqual(text.count("Opening"), 1)
        self.assertEqual(text.count("Role"), 1)
        self.assertIn("Qualifications\n\n• First aid\n• Vehicle", text)
        self.assertIn("Compensation: CAD 20–30 per hour", text)
        self.assertTrue(text.endswith("Based on experience.\n\nRelocation assistance is available."))
        invalid_pay = {**role, "salaryRange": {**role["salaryRange"], "max": 10}}
        self.assertNotIn("20–10", listing_description("lever", invalid_pay))
        self.assertEqual(listing_description("lever", {"openingPlain": "Intro", "descriptionBodyPlain": "Duties"}),
                         "Intro\n\nDuties")
        self.assertIsNone(listing_description("lever", {}))
