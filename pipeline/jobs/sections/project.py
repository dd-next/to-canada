"""Canadian project-management jobs from public SmartRecruiters employer boards."""

import html
import re
import unicodedata
from datetime import datetime, timezone
from functools import partial
from urllib.parse import urlsplit

from jobs.descriptions import description_text
from jobs.employers import Feed, Opening, read_json


def _fold(value):
    return "".join(c for c in unicodedata.normalize("NFKD", value.casefold())
                   if not unicodedata.combining(c))


_ROLE = re.compile(
    r"\b(?:project|construction) managers?\b|\bdirector[ ,–-]+(?:of )?project management\b|"
    r"\b(?:gestionnaire|chef(?:fe|\(fe\))?|charge(?:e|[.·]e|\(e\))?)s?"
    r"(?: (?:senior|principal[e]?))? (?:de |des )?projets?\b"
)
_POOL = re.compile(r"\btalent (?:pool|pipeline|community)|expression (?:of|d['’])interest|"
                   r"future opportunit|banque de candidatures|manifestation d['’]interet")
_FOREIGN_TITLE = re.compile(r"\b(?:australia|australie|new zealand|united states|united kingdom)\b")
_FOREIGN_REQUIREMENT = re.compile(
    r"\b(?:authori[sz](?:ed|ation)|eligible|right|permit|ability)\s+to\s+work\s+in\s+"
    r"(?:the\s+)?(?:united states|u\.?s\.?a?\.?|united kingdom|australia|new zealand)\b"
    r"(?!\s+(?:or|and/or)\s+canada\b)|"
    r"\b(?:relocat(?:e|ing|ion)|move|moving)\s+to\s+(?:the\s+)?"
    r"(?:united states|united kingdom|australia|new zealand)\b"
)


def _relevant(title):
    value = _fold(" ".join(title.split()))
    return bool(_ROLE.search(value) and not _POOL.search(value) and not _FOREIGN_TITLE.search(value))


def listed_ids(base, relevant=_relevant):
    """Enumerate a complete Canadian SmartRecruiters board and select matching public titles."""
    seen = set()
    selected = []
    offset = 0
    expected = None
    while True:
        page = read_json(f"{base}?country=ca&limit=100&offset={offset}")
        if not isinstance(page, dict) or not isinstance(page.get("content"), list):
            raise ValueError("Missing SmartRecruiters listing page")
        rows, total = page["content"], page.get("totalFound")
        if (page.get("offset") != offset or not isinstance(total, int) or total < 0
                or (expected is not None and total != expected) or offset + len(rows) > total):
            raise ValueError("Inconsistent SmartRecruiters pagination")
        expected = total
        for row in rows:
            job_id = row["id"]
            if not isinstance(job_id, str) or not job_id.isdecimal() or job_id in seen:
                raise ValueError("Missing or duplicate SmartRecruiters ID")
            seen.add(job_id)
            if (row["location"]["country"].casefold() == "ca"
                    and row["visibility"] == "PUBLIC" and relevant(row["name"])):
                selected.append(job_id)
        offset += len(rows)
        if offset == total:
            return selected
        if not rows:
            raise ValueError("Incomplete SmartRecruiters listing")


def posting_description(job):
    """Read only this posting's role, qualifications and terms in the source language."""
    parts = []
    sections = job["jobAd"]["sections"]
    for key in ("jobDescription", "qualifications", "additionalInformation"):
        section = sections.get(key) or {}
        body = description_text(section.get("text"))
        if body:
            title = description_text(section.get("title"))
            parts.append(f"{title}\n{body}" if title else body)
    if not parts:
        return None

    # Some boards publish the pay range only in the posting's structured fields.
    pay = job.get("compensation") or {}
    low, high, currency = pay.get("min"), pay.get("max"), pay.get("currency")
    unit = {"HOURLY": "hour", "DAILY": "day", "WEEKLY": "week", "MONTHLY": "month",
            "YEARLY": "year"}.get(pay.get("period"))
    if (type(low) in (int, float) and type(high) in (int, float) and 0 < low <= high
            and isinstance(currency, str) and re.fullmatch(r"[A-Z]{3}", currency) and unit):
        amount = f"{low:,}" if low == high else f"{low:,}–{high:,}"
        parts.append(f"{currency} {amount} per {unit}")
    return "\n\n".join(parts)


def _opening(job, board, job_id):
    if job is None:
        return None
    if job["id"] != job_id:
        raise ValueError("Mismatched SmartRecruiters posting")
    if not job["active"] or job["visibility"] != "PUBLIC":
        return None
    deadline = job.get("unpublishOn")
    if deadline and datetime.fromisoformat(deadline.replace("Z", "+00:00")) <= datetime.now(timezone.utc):
        return None
    location = job["location"]
    title = " ".join(job["name"].split())
    if location["country"].casefold() != "ca" or not _relevant(title):
        return None
    sections = job["jobAd"]["sections"]
    # Qualifications can specify a foreign destination despite a Canadian recruiting office.
    requirements = " ".join(sections.get(key, {}).get("text", "") for key in
                            ("qualifications", "jobDescription", "additionalInformation"))
    if not requirements.strip():
        raise ValueError("Missing project posting description")
    plain = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", html.unescape(requirements)))
    if _FOREIGN_REQUIREMENT.search(_fold(plain)):
        return None
    url = job["postingUrl"]
    parts = urlsplit(url)
    expected = rf"/{re.escape(board)}/{job_id}(?:-[^/]*)?/?"
    if (parts.scheme != "https" or parts.netloc != "jobs.smartrecruiters.com"
            or not re.fullmatch(expected, parts.path, re.I)):
        raise ValueError("Invalid SmartRecruiters employer posting URL")
    parts = [str(location.get(key) or "").strip() for key in ("city", "region")]
    place = ", ".join([part for part in parts if part and part.casefold() != "canada"] + ["Canada"])
    workplace = ("Remote" if location.get("remote") is True else
                 "Hybrid" if location.get("hybrid") is True else
                 "On-site" if location.get("remote") is False and location.get("hybrid") is False else None)
    return Opening(id=f"smartrecruiters/{board.lower()}/{job_id}", title=title,
                   employer=job["company"]["name"], url=url, locations=[(place, "CA")],
                   posted_date=job["releasedDate"].split("T")[0], workplace=workplace,
                   description=posting_description(job))


def _load(board):
    base = f"https://api.smartrecruiters.com/v1/companies/{board}/postings"
    results = []
    for job_id in listed_ids(base):
        opening = _opening(read_json(f"{base}/{job_id}"), board, job_id)
        if opening is not None:
            results.append(opening)
    return results


FEEDS = tuple(
    Feed(id=f"project-{board.lower()}", name=f"{employer} careers",
         url=f"https://careers.smartrecruiters.com/{board}", field="project", load=partial(_load, board))
    for board, employer in (("Chandos", "Chandos"), ("TurnerTownsend", "Turner & Townsend"),
                            ("AECOM2", "AECOM"))
)
