"""Canadian vacancies and published salary tiers from selected employer boards."""
from functools import partial
import re

from jobs.employers import Feed, Opening, read_json, valid_pay
from jobs.sections.campaign import NOT_AN_OPEN_ROLE
from jobs.sources import Key, listing_description, listing_fields, posting_key


def salary_ranges(row):
    """Avoid the board summary, which can combine different locations and currencies."""
    ranges = []
    if row.get("shouldDisplayCompensationOnJobPostings") is not True:
        return ranges
    for tier in (row.get("compensation") or {}).get("compensationTiers", []):
        for component in tier["components"]:
            if component.get("compensationType") != "Salary" or component.get("currencyCode") != "CAD":
                continue
            # Some components marked Salary are actually performance targets or US rates.
            labels = " ".join(value or "" for value in (tier.get("title"), tier.get("tierSummary"),
                                                        tier.get("additionalInformation"), component.get("summary")))
            if re.search(r"\b(?:U\.?S\.?(?:A\.?)?|United States|USD|OTE|on[- ]target earnings)\b", labels, re.I):
                continue
            period = {"1 YEAR": "year", "1 HOUR": "hour"}.get(component.get("interval"))
            item = {"min": component.get("minValue"), "max": component.get("maxValue"),
                    "period": period, "tier": tier.get("title")}
            if valid_pay(item) and item not in ranges:
                ranges.append(item)
    return ranges


def openings(board, company, read=read_json):
    payload = read(f"https://api.ashbyhq.com/posting-api/job-board/{board}?includeCompensation=true")
    if not payload or not isinstance(payload.get("jobs"), list):
        raise ValueError("Missing employer board")
    for row in payload["jobs"]:
        if row["isListed"] is not True or NOT_AN_OPEN_ROLE.search(row["title"]):
            continue
        title, employer, url, published, mode, locations = listing_fields("ashby", row, company)
        locations = [(label, country) for label, country in locations if country in ("Canada", "CA")]
        if not locations:
            continue
        key = Key("ashby", board, row["id"].lower())
        if posting_key(url) != key:
            raise ValueError("Employer URL does not match posting")
        yield Opening(key.identifier(), title, employer, url, locations, published,
                      {"Remote": "Remote", "Hybrid": "Hybrid", "OnSite": "On-site"}.get(mode),
                      description=listing_description("ashby", row), pay_cad=salary_ranges(row))


FEEDS = [
    Feed(f"{board}-careers", company, f"https://jobs.ashbyhq.com/{board}", None,
         partial(openings, board, company), all_roles=True)
    for board, company in (("koho", "KOHO"), ("wealthsimple", "Wealthsimple"), ("cohere", "Cohere"))
]
