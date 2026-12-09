import unittest
from unittest.mock import patch

from jobs.sections import project


def listing(job_id="1", title="Project Manager", country="ca"):
    return {"id": job_id, "name": title, "visibility": "PUBLIC", "location": {"country": country}}


def detail(job_id="1", title="Project Manager", **overrides):
    return {**listing(job_id, title), "active": True, "company": {"name": "Chandos"},
            "postingUrl": f"https://jobs.smartrecruiters.com/Chandos/{job_id}-job",
            "releasedDate": "2026-05-01T01:02:03.000Z",
            "jobAd": {"sections": {"jobDescription": {"text": "<p>Lead the delivery of local projects.</p>"}}},
            "location": {"country": "ca", "city": "Toronto", "region": "Canada", "hybrid": True},
            **overrides}


class ProjectJobsTests(unittest.TestCase):
    @patch.object(project, "read_json")
    def test_paginated_ca_directory_and_detail_404(self, read):
        read.side_effect = [
            {"content": [listing("1"), listing("2", country="us")], "offset": 0, "totalFound": 4},
            {"content": [listing("3"), listing("4", "Project Coordinator")], "offset": 2, "totalFound": 4},
            detail(), None,
        ]
        jobs = project._load("Chandos")
        self.assertEqual(len(jobs), 1)
        self.assertEqual(jobs[0].id, "smartrecruiters/chandos/1")
        self.assertEqual(jobs[0].posted_date, "2026-05-01")
        self.assertEqual(jobs[0].locations, [("Toronto, Canada", "CA")])
        self.assertEqual(jobs[0].workplace, "Hybrid")
        self.assertEqual(jobs[0].description, "Lead the delivery of local projects.")
        self.assertIsNone(jobs[0].international)
        self.assertIn("offset=2", read.call_args_list[1].args[0])
        self.assertTrue(read.call_args_list[-1].args[0].endswith("/3"))

    def test_description_keeps_localized_sections_pay_and_conditional_hiring_terms(self):
        job = detail(jobAd={"sections": {
            "qualifications": {"title": "Qualifications", "text": "<ul><li>Diplôme en génie.</li></ul>"},
            "companyDescription": {"text": "Company history"},
            "additionalInformation": {"title": "Informations complémentaires",
                                      "text": "<p>Visa support may be available for exceptional candidates.</p>"},
            "jobDescription": {"title": "Description du poste", "text": "<p>Planifier les travaux.</p>"},
        }}, compensation={"min": 102000, "max": 137000, "currency": "CAD", "period": "YEARLY"})
        opening = project._opening(job, "Chandos", "1")
        self.assertEqual(opening.description,
                         "Description du poste\nPlanifier les travaux.\n\n"
                         "Qualifications\n• Diplôme en génie.\n\n"
                         "Informations complémentaires\nVisa support may be available for exceptional candidates.\n\n"
                         "CAD 102,000–137,000 per year")

    def test_empty_or_missing_section_does_not_produce_an_orphan_heading(self):
        sections = {"qualifications": {"title": "Qualifications", "text": "<p>&nbsp;</p>"},
                    "companyDescription": {"text": "Company history"}}
        self.assertIsNone(project.posting_description(detail(jobAd={"sections": sections})))

    def test_roles_match_in_english_and_french_without_coordinator_or_talent_pool(self):
        for title in ["Senior Construction Project Manager – Highways", "Chargé(e) de projets",
                      "Gestionnaire senior de projet", "Ingénieure / cheffe de projet", "Assistant Project Manager"]:
            with self.subTest(title=title):
                self.assertTrue(project._relevant(title))
        for title in ["Project Coordinator", "Project Management Intern", "Project Controls Officer",
                      "Project Manager – Future Opportunities", "Ports & Maritime Design and Project Manager Opportunities Australia"]:
            with self.subTest(title=title):
                self.assertFalse(project._relevant(title))

    def test_detail_controls_expiry_and_contradictory_foreign_requirement(self):
        conflict = {"sections": {"qualifications": {"text": "<p>Applicants must be currently authorized "
                                                        "to work in the United States without visa sponsorship.</p>"}}}
        for row in [None, detail(active=False), detail(visibility="INTERNAL"),
                    detail(unpublishOn="2020-01-01T00:00:00.000Z"), detail(jobAd=conflict),
                    detail(location={"country":"us", "city":"Buffalo"}),
                    detail(title="Project Manager - Relocation to Australia")]:
            with self.subTest(posting=row):
                self.assertIsNone(project._opening(row, "Chandos", "1"))
        current = project._opening(detail(unpublishOn="2099-01-01T00:00:00Z"), "Chandos", "1")
        self.assertEqual(current.title, "Project Manager")

    @patch.object(project, "read_json")
    def test_corrupt_or_partial_lists_raise_and_successful_empty_list_is_valid(self, read):
        cases = [
            [None],
            [{"content": [listing()], "offset": 0, "totalFound": 2},
             {"content": [], "offset": 1, "totalFound": 2}],
            [{"content": [listing()], "offset": 0, "totalFound": 2},
             {"content": [listing()], "offset": 1, "totalFound": 2}],
        ]
        for case in cases:
            with self.subTest(case=case), self.assertRaises(ValueError):
                read.side_effect = case
                project._load("Chandos")
        read.side_effect = [{"content": [], "offset": 0, "totalFound": 0}]
        self.assertEqual(project._load("Chandos"), [])

    def test_invalid_destination_url_fails_the_source(self):
        with self.assertRaises(ValueError):
            project._opening(detail(postingUrl="https://jobs.smartrecruiters.com/Other/1-job"), "Chandos", "1")


if __name__ == "__main__":
    unittest.main()
