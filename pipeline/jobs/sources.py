"""Discover posting identifiers in the starred collections and read employers' public boards."""
from __future__ import annotations

import html
import json
import math
import re
import sys
from collections import defaultdict
from datetime import date
from typing import NamedTuple
from urllib.parse import urlsplit

from jobs.descriptions import description_text


# Collection names and followed repository links are also shown in the directory.
SOURCES = {
    "zapply-jobs": ("Zapply · Canada Jobs", "zapplyjobs/Canada-Jobs-2027", ["README.md"]),
    "zapply-internships": ("Zapply · Canada Internships", "zapplyjobs/Canada-Internships-2027", ["README.md"]),
    "frogg": ("Frogg · Canadian Internships", "seun-ipaye/frogg-canadian-internships", ["listings.json"]),
    "intern-radar": ("Intern Radar · Internships & New Grad", "Francklin9999/canada-internship", ["INTERNSHIPS.md", "NEW_GRAD.md"]),
    "negarprh": ("Canadian Tech Internships · negarprh", "negarprh/Canadian-Tech-Internships-2027", ["README.md"]),
    "bobwillrule": ("Canadian Internship List · Bobwillrule", "Bobwillrule/Canadian-Internship-List", ["README.md"]),
}

BOARD = r"[a-zA-Z0-9][a-zA-Z0-9._-]*"
UUID = r"[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}"
HOSTS = {
    "job-boards.greenhouse.io": "greenhouse", "boards.greenhouse.io": "greenhouse",
    "jobs.ashbyhq.com": "ashby", "jobs.lever.co": "lever",
}


class Key(NamedTuple):
    provider: str
    board: str
    vacancy: str

    def identifier(self):
        return "/".join(self)


def posting_key(url: str) -> Key | None:
    parts = urlsplit(url)
    if parts.scheme != "https" or parts.username or parts.password:
        return None
    if parts.hostname == "zapply.jobs":
        match = re.fullmatch(rf"/l/d/(greenhouse)-({BOARD})-(\d+)/?", parts.path)
        if not match:
            match = re.fullmatch(rf"/l/d/(ashby|lever)-({BOARD})-({UUID})/?", parts.path)
        if match:
            return Key(match[1], match[2].lower(), match[3].lower())
        return None
    provider = HOSTS.get(parts.hostname)
    if not provider:
        return None
    path = rf"/({BOARD})/jobs/(\d+)/?" if provider == "greenhouse" else rf"/({BOARD})/({UUID})(?:/apply|/application)?/?"
    match = re.fullmatch(path, parts.path)
    return Key(provider, match[1].lower(), match[2].lower()) if match else None


def table_links(body):
    apply_column, company, rows = None, "", 0
    for line in body.splitlines():
        line = line.strip()
        if not line.startswith("|"):
            apply_column = None
            continue
        cells = [cell.strip() for cell in re.split(r"(?<!\\)\|", line.strip().strip("|"))]
        if cells[0].strip("*").lower() == "company":
            header = [value.strip("*").lower() for value in cells]
            apply_column = header.index("apply") if "role" in header and "apply" in header else None
            company = ""
            continue
        if apply_column is None or cells[0].startswith(("-", ":--")):
            continue
        if apply_column >= len(cells):
            raise ValueError("Truncated job table row")
        rows += 1
        name = html.unescape(cells[0].strip("*~ "))
        if name and name != "↳":
            company = name
        apply = cells[apply_column]
        if company and "🔒" not in apply and not re.search(r"\bclosed\b", apply, re.I):
            for url in re.findall(r"""https://[^)\s"'><]+""", apply):
                yield html.unescape(url), company
    if not rows:
        raise ValueError("Expected a job table with company, role and apply columns")


def candidates(source: str, body: str) -> dict[Key, str]:
    if source == "frogg":
        rows = json.loads(body)
        if not isinstance(rows, list) or any(not isinstance(row, dict) or row.get("status") not in ("open", "closed") for row in rows):
            raise ValueError("Unrecognised Frogg listing format")
        pairs = ((row["link"], row["company"]) for row in rows if row["status"] == "open")
    else:
        pairs = table_links(body)
    result = {}
    for url, company in pairs:
        key = posting_key(url)
        if key:
            result[key] = company or key.board
    return result


def discover(previous, checked, read=None):
    from common.fetch import FetchError, fetch_text
    if read is None:
        read = fetch_text
    grouped = defaultdict(dict)
    sources = {}
    for source, (name, repo, paths) in SOURCES.items():
        try:
            found = {}
            for path in paths:
                body = read(f"https://raw.githubusercontent.com/{repo}/HEAD/{path}", max_age_days=0, retries=2, timeout=25)
                found.update(candidates(source, body))
            status = {"available": True, "lastReadAt": checked, "supportedCandidates": len(found)}
        except (FetchError, OSError, ValueError, KeyError, TypeError) as error:
            print(f"Could not read {repo}: {error}", file=sys.stderr)
            old = previous.get("sources", {}).get(source, {})
            status = {"available": False, "lastReadAt": old.get("lastReadAt"), "supportedCandidates": old.get("supportedCandidates")}
            found = {Key(*job["id"].split("/")): job["employer"] for job in previous.get("postings", [])
                     if source in job["collections"]}
        sources[source] = {"name": name, "url": f"https://github.com/{repo}", **status}
        for key, company in found.items():
            grouped[key.provider, key.board].setdefault(key, {})[source] = company
    if not any(s["available"] for s in sources.values()):
        raise ValueError("All source collections were unavailable")
    return grouped, sources


def public_json(url):
    import requests
    from common.fetch import CA_BUNDLE, UA
    response = requests.get(url, headers={"User-Agent": UA}, timeout=(6, 25), verify=CA_BUNDLE)
    if response.status_code in (404, 410):
        return None
    response.raise_for_status()
    return response.json()


def greenhouse_detail(key, read=public_json):
    row = read(f"https://boards-api.greenhouse.io/v1/boards/{key.board}/jobs/{key.vacancy}")
    if row is not None and str(row["id"]) != key.vacancy:
        raise ValueError("Greenhouse returned a different vacancy")
    return row


def board_jobs(board_key, keys, read=public_json):
    provider, board = board_key
    if provider == "lever":
        result = {}
        for key in keys:
            row = read(f"https://api.lever.co/v0/postings/{board}/{key.vacancy}?mode=json")
            if row is not None:
                if row["id"].lower() != key.vacancy:
                    raise ValueError("Lever returned a different posting")
                result[key.vacancy] = row
        return result
    base = ("https://boards-api.greenhouse.io/v1/boards/" + board + "/jobs" if provider == "greenhouse"
            else "https://api.ashbyhq.com/posting-api/job-board/" + board)
    payload = read(base)
    if payload is None:
        return {}
    rows = payload["jobs"]
    if not isinstance(rows, list) or (provider == "greenhouse" and payload.get("meta", {}).get("total", len(rows)) != len(rows)):
        raise ValueError("Incomplete employer job board")
    return {str(row["id"]).lower(): row for row in rows if provider != "ashby" or row["isListed"] is True}


def listing_fields(provider, row, company):
    """Return original employer fields. A creation timestamp is not a posting date."""
    if provider == "greenhouse":
        locations = [(row["location"]["name"], None)]
        return row["title"], row.get("company_name") or company, row["absolute_url"], row.get("first_published"), None, locations
    if provider == "ashby":
        locations = [(item.get("location"), (item.get("address") or {}).get("postalAddress", {}).get("addressCountry"))
                     for item in [row, *(row.get("secondaryLocations") or [])]]
        return row["title"], company, row["jobUrl"], row.get("publishedAt"), row.get("workplaceType"), locations
    categories = row["categories"]
    # Lever's country is for its primary location only.
    locations = [(categories.get("location"), row.get("country"))]
    locations += [(name, None) for name in (categories.get("allLocations") or []) if name != categories.get("location")]
    return row["text"], company, row["hostedUrl"], None, row.get("workplaceType"), locations


def listing_description(provider, row):
    if provider == "greenhouse":
        return description_text(row.get("content"))
    if provider == "ashby":
        return description_text(row.get("descriptionHtml")) or description_text(row.get("descriptionPlain"))

    # Lever's combined description already contains opening and descriptionBody.
    def section(key):
        return description_text(row.get(key)) or description_text(row.get(key + "Plain"))

    body = section("description")
    parts = [body] if body else [section("opening"), section("descriptionBody")]
    for item in row.get("lists") or []:
        content = description_text(item.get("content"))
        if content:
            heading = description_text(item.get("text"))
            parts.append(f"{heading}\n\n{content}" if heading else content)
    salary = row.get("salaryRange") or {}
    if isinstance(salary, dict):
        low, high = salary.get("min"), salary.get("max")
        if (all(type(n) in (int, float) and math.isfinite(n) and n > 0 for n in (low, high))
                and low <= high and salary.get("currency") and salary.get("interval")):
            amount = str(low) if low == high else f"{low}–{high}"
            period = {"per-hour-wage": "per hour", "per-year-salary": "per year"}.get(salary["interval"], salary["interval"])
            parts.append(f"Compensation: {salary['currency']} {amount} {period}")
    parts.extend((section("salaryDescription"), section("additional") or section("closing")))
    return "\n\n".join(dict.fromkeys(part for part in parts if part)) or None


def posted_date(value):
    if not value:
        return None
    return date.fromisoformat(value[:10]).isoformat()


def safe_url(value):
    parts = urlsplit(value)
    return parts.scheme == "https" and bool(parts.hostname) and not parts.username and not parts.password and not re.search(r"[\x00-\x20\\]", value)
