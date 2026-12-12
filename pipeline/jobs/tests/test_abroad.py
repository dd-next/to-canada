import json
import unittest
from unittest.mock import patch
from uuid import UUID

from jobs.sections import abroad


def structured(data):
    return '<script type="application/ld+json">' + json.dumps(data) + '</script>'


def market_url(number):
    return f"{abroad.MARKET}/jobs/{number}/food-counter-attendant-line-cook/toronto-on"


def posting(number=1, *, country="CA", named="Example Foods", title="Food counter attendant"):
    return {
        "@type": "JobPosting", "title": title, "url": market_url(number),
        "datePosted": "2026-12-08T15:52:59+00:00", "hiringOrganization": {"name": named},
        "jobLocation": {"address": {"addressCountry": country, "addressRegion": "ON", "addressLocality": "Toronto"}},
    }


def field(name, value):
    return f'<div class="info-cell"><div class="label">{name}</div><div class="value">{value}</div></div>'


def page(job, *, eligibility="Yes", apply=True, extra=""):
    number = abroad.market_id(job["url"])
    cta = f'<a href="/jobs/apply/{number}">Apply Now</a>' if apply else ""
    return structured(job) + field("International applicants", eligibility) + extra + cta


def board(items, next_page=None):
    body = structured({"@type": "ItemList", "itemListElement": [{"item": j} for j in items]})
    return body if next_page is None else body + f'<a href="?page={next_page}" rel="next">Next</a>'


QUOTE = ("In-house, licensed Immigration team at Flynn who will assist you with the following:\n"
         "-Work permit application (at no cost to you)\n"
         "-Permits for your spouse/common-law partner and dependent children to relocate with you to Canada\n"
         "-Permanent residency application for you and your family once you qualify")
FLIGHT = "Reimbursement for your flight to Canada"


def flynn_row(number, *, country="CA", title="Hiring in Canada: Developer", text=QUOTE):
    key = str(UUID(int=number))
    return {"id": key, "country": country, "text": title, "descriptionPlain": text,
            "categories": {"location": "Mississauga, ON" if country == "CA" else "London"},
            "hostedUrl": f"{abroad.FLYNN_JOBS}/{key}", "workplaceType": "onsite"}


class InternationalTests(unittest.TestCase):
    def test_market_description_uses_role_and_requirements_not_page_navigation(self):
        job = {**posting(), "description": "A condensed SEO copy of the requirements.",
               "employmentType": "FULL_TIME",
               "baseSalary": {"currency": "CAD", "value": {"minValue": 17.2, "maxValue": 19.5, "unitText": "HOUR"}}}

        def section(title, markup):
            return f'<section class="section-card"><h2>{title}</h2><div class="rich-text">{markup}</div></section>'

        markup = page(job, extra=(
            section("About this role", "<ul><li><p>Prepare meals.</p></li><li><b>Serve</b> guests.</li></ul>") +
            section("Requirements", "<p>Food handler certificate.</p>") +
            section("Benefits", "Staff meals<br>On-the-job training") +
            section("Similar jobs", "Kitchen positions elsewhere.") +
            '<section class="job-disclosure"><h3>Site notice</h3>Terms for browsing</section>' +
            field("Hours per week", "54 hrs") + field("Language requirement", "English")))
        with patch.object(abroad, "read_text", return_value=markup):
            opening = abroad.market_detail(job["url"])
        self.assertEqual(opening.international, "International applicants Yes")
        self.assertEqual(opening.pay_cad, [{"min": 17.2, "max": 19.5, "period": "hour", "tier": None}])
        self.assertIn("About this role\n• Prepare meals.\n• Serve guests.", opening.description)
        self.assertIn("Requirements\nFood handler certificate.", opening.description)
        self.assertIn("Staff meals\nOn-the-job training", opening.description)
        for fact in ("Employment type: Full time", "Pay: CAD 17.20–19.50 per hour",
                     "Hours per week: 54 hrs", "Language requirement: English"):
            self.assertIn(fact, opening.description)
        for unrelated in ("condensed SEO", "Similar jobs", "elsewhere", "browsing", "Apply Now"):
            self.assertNotIn(unrelated, opening.description)

    def test_monthly_pay_stays_monthly_and_only_cad_is_indexed(self):
        for currency in ("CAD", "USD"):
            salary = {"currency": currency, "value": {"minValue": 7800, "maxValue": 8800, "unitText": "MONTH"}}
            job = {**posting(), "baseSalary": salary}
            with patch.object(abroad, "read_text", return_value=page(job)):
                result = abroad.market_detail(job["url"])
            expected = [{"min": 7800, "max": 8800, "period": "month", "tier": None}]
            self.assertEqual(result.pay_cad, expected if currency == "CAD" else None)

    def test_market_structured_fallback_omits_inconsistent_pay(self):
        job = {**posting(), "description": "<p>Support adults at home.</p>",
               "baseSalary": {"currency": "CAD", "value": {"minValue": 19.12, "maxValue": 17.75, "unitText": "HOUR"}}}
        with patch.object(abroad, "read_text", return_value=page(job)):
            result = abroad.market_detail(job["url"])
        self.assertIsNone(result.pay_cad)
        self.assertEqual(result.description, "Support adults at home.")
        self.assertIsNone(abroad.market_pay({"currency": "CAD", "value": {"unitText": None}}))

    def test_cross_filter_uses_explicit_occupation_titles(self):
        confirmed = {
            "Early Childhood Education Assistant": {"ece"}, "ECE Assistant": {"ece"},
            "Éducatrice de la petite enfance": {"ece"}, "Behaviour Interventionist": {"behaviour"},
            "Supervised Instructor Therapist": {"behaviour"}, "ABA Child Support Worker": {"behaviour"},
            "Cannabis Cultivation Technician": {"cannabis"}, "Budtender": {"cannabis"},
            "Senior Construction Project Manager": {"project"}, "Chargée de projets": {"project"},
            "Campaign Manager": {"campaign"}, "Gestionnaire de campagnes": {"campaign"},
            "Campaign Manager – Cannabis": {"campaign", "cannabis"},
        }
        for title, expected in confirmed.items():
            with self.subTest(title=title):
                self.assertEqual(abroad.matching_fields(title), expected)
        for title in ("Farm Labourer", "Home Support Worker", "Product Manager", "Project Coordinator",
                      "Assistant to the Campaign Manager", "Performance Marketing Manager",
                      "Consumer Behaviour Analyst", "ECE Assistant Engineer", "Director of Early Childhood Education",
                      "Cannabis-free workplace coordinator", "Volunteer Behaviour Interventionist",
                      "Talent Pool: Project Manager", "Planning Director (Lead) – Nuclear Projects"):
            with self.subTest(title=title):
                self.assertEqual(abroad.matching_fields(title), set())

    def test_each_page_and_detail_needs_current_individual_evidence(self):
        one, two, three = (posting(n) for n in (1, 2, 3))
        pages = {abroad.SEARCH: board([one], 2), f"{abroad.SEARCH}&page=2": board([two, three]),
                 one["url"]: page(one), two["url"]: page(two, eligibility="No"), three["url"]: None}
        with patch.object(abroad, "read_text", side_effect=pages.__getitem__):
            rows = list(abroad.international_market())
        self.assertEqual([r.id for r in rows], ["immigrate/jobs/1"])
        self.assertEqual(rows[0].international, "International applicants Yes")
        self.assertEqual(rows[0].employer, "Example Foods")
        self.assertEqual(rows[0].posted_date, "2026-12-08")
        self.assertEqual(rows[0].locations, [("Toronto, ON, Canada", "CA")])

    def test_all_thirteen_canadian_regions_are_eligible(self):
        self.assertEqual(len(abroad.PROVINCES), 13)
        for city, region in (("Iqaluit", "NU"), ("Yellowknife", "NT")):
            job = posting()
            job["jobLocation"]["address"].update(addressLocality=city, addressRegion=region)
            with patch.object(abroad, "read_text", return_value=page(job)):
                self.assertEqual(abroad.market_detail(job["url"]).locations, [(f"{city}, {region}, Canada", "CA")])

    def test_expiry_closed_geography_and_contradictions_withdraw_invitation(self):
        job = posting()
        invalid = (page(job, apply=False), page(job, eligibility="No", extra="<p>International applicants Yes</p>"),
                   page(job, extra=field("End date", "Jan 1, 2000")), page({**job, "validThrough": "2001-12-31"}),
                   page(posting(country="US")), page(posting(named="Confidential employer")),
                   page(posting(title="Expression of interest — cook")), page(job, extra=field("Posting type", "Expression of interest")),
                   page(job, extra="You must already be authorized to work in Canada."),
                   page(job, extra="Only candidates currently living in Canada may apply."),
                   page(job, extra="Visa sponsorship is not available."), page(job, extra=field("International applicants", "No")),
                   page(job, extra="International applicants must hold an existing permit."), page(posting(number=2)))
        for source in invalid:
            with self.subTest(source=source), patch.object(abroad, "read_text", return_value=source):
                self.assertIsNone(abroad.market_detail(job["url"]))

    def test_empty_board_is_distinct_from_incomplete_or_unavailable(self):
        with patch.object(abroad, "read_text", return_value=board([])):
            self.assertEqual(list(abroad.international_market()), [])
        for broken in (None, "<h1>Temporary outage</h1>", board([], 90)):
            with self.subTest(source=broken), patch.object(abroad, "read_text", return_value=broken):
                with self.assertRaises(ValueError):
                    list(abroad.international_market())

    def test_lever_pagination_rechecks_the_detail_and_preserves_exact_conditional_quote(self):
        sample = flynn_row(101)
        first = [flynn_row(n, title="Domestic position") for n in range(1, 101)]
        closed = flynn_row(102)
        feed = {f"{abroad.FLYNN}?mode=json&limit=100&skip=0": first,
                f"{abroad.FLYNN}?mode=json&limit=100&skip=100": [sample, closed],
                f"{abroad.FLYNN}/{sample['id']}?mode=json": sample,
                f"{abroad.FLYNN}/{closed['id']}?mode=json": None}
        with patch.object(abroad, "read_json", side_effect=feed.__getitem__):
            rows = list(abroad.flynn_jobs())
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0].international, QUOTE)
        self.assertEqual(rows[0].locations, [("Mississauga, ON", "CA")])
        self.assertEqual(rows[0].url, sample["hostedUrl"])

    def test_overseas_recruiting_city_is_not_the_work_site(self):
        eligible = flynn_row(1, country="GB", text=QUOTE + "\n\n" + FLIGHT)
        eligible["lists"] = [{"text": "Your responsibilities", "content": "<ul><li>Install metal cladding.</li></ul>"}]
        opening = abroad.flynn_opening(eligible, eligible["id"])
        self.assertEqual(opening.locations, [("Canada", "CA")])
        self.assertIn("Your responsibilities", opening.description)
        self.assertIn("Install metal cladding.", opening.description)
        self.assertIn(FLIGHT, opening.description)
        for row in (flynn_row(1, country="GB"), flynn_row(1, country="US", text=QUOTE + "\n\n" + FLIGHT),
                    flynn_row(1, title="Hiring in London", text=QUOTE + "\n\n" + FLIGHT),
                    flynn_row(1, text="Relocation to Toronto offered."),
                    flynn_row(1, text="We offer US visa sponsorship."),
                    flynn_row(1, text="Can you legally work here? Do you need sponsorship?"),
                    {**flynn_row(1), "additionalPlain": "No visa sponsorship."},
                    {**flynn_row(1), "lists": [{"content": "<b>Must already have a valid Canadian work permit.</b>"}]},
                    flynn_row(1, text=QUOTE + "\n\nYou must currently be located in Canada.")):
            with self.subTest(title=row["text"], text=row["descriptionPlain"]):
                self.assertIsNone(abroad.flynn_opening(row, row["id"]))

    def test_turner_nuclear_lead_has_project_duties_site_and_qualified_sponsorship(self):
        from jobs.sections import project

        key = "744000144843859"
        url = "https://jobs.smartrecruiters.com/TurnerTownsend/" + key + "-planning-director-lead-nuclear-projects"
        title = "Planning Director (Lead) – Nuclear Projects"
        site = ("This position is primarily project-site focused. Reasonable flexibility and hybrid working "
                "arrangements are available; however, regular presence (3 days per week) at the Kincardine project site is required.")
        description = (f"<p>Lead planning and scheduling; ensure compliance with project controls.</p>"
                       f"<p>Location: Kincardine, Ontario (Hybrid)</p><p>{site}</p><p>{abroad.TURNER_INVITATION}</p>")
        job = {"id": key, "name": title, "location": {"country": "ca", "city": "Toronto"},
               "visibility": "PUBLIC", "active": True, "company": {"identifier": "TurnerTownsend", "name": "Turner & Townsend"},
               "postingUrl": url, "applyUrl": url + "?oga=true", "releasedDate": "2026-10-08T00:00:00Z",
               "jobAd": {"sections": {"jobDescription": {"text": description},
                                      "qualifications": {"title": "Qualifications", "text": "<p>Project controls experience.</p>"}}}}
        with patch.object(project, "listed_ids", return_value=[key]), patch.object(abroad, "read_json", return_value=job):
            opening, = abroad.turner_jobs()
        self.assertEqual(opening.locations, [("Kincardine, ON, Canada", "CA")])
        self.assertEqual(opening.workplace, "Hybrid")
        self.assertEqual(opening.international, site + " " + abroad.TURNER_INVITATION)
        self.assertIn("Project controls experience.", opening.description)
        self.assertIn(abroad.TURNER_INVITATION, opening.description)
        self.assertEqual(abroad.matching_fields(opening.title, opening.id), {"project"})
        self.assertEqual(abroad.matching_fields(title, "smartrecruiters/other/" + key), set())
        without = lambda text: {"sections": {"jobDescription": {"text": text}}}
        for changed in ({"active": False}, {"applyUrl": None}, {"visibility": "PRIVATE"},
                        {"unpublishOn": "2000-12-01T00:00:00Z"}, {"location": {"country": "us"}},
                        {"name": "Risk Manager"}, {"jobAd": without(description.replace("Kincardine, Ontario", "Toronto, Ontario"))},
                        {"jobAd": without(description.replace("project controls", "gap reports"))},
                        {"jobAd": without(description.replace("may be available for exceptional candidates", "is not available"))},
                        {"jobAd": without(description + "You must currently live in Canada.")}):
            with self.subTest(change=changed), patch.object(project, "listed_ids", return_value=[key]), \
                    patch.object(abroad, "read_json", return_value={**job, **changed}):
                self.assertEqual(list(abroad.turner_jobs()), [])


if __name__ == "__main__":
    unittest.main()
