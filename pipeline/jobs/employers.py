"""Publish occupation-specific employer feeds alongside the GitHub collections."""
from __future__ import annotations

from collections import defaultdict
from collections.abc import Callable, Iterable
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from importlib import import_module
import math
import sys

from jobs.sections import ACTIVE
from jobs.sources import posted_date, safe_url


RETENTION = timedelta(days=7)
FIELDS = {
    "ece": "Early childhood educators & assistants",
    "behaviour": "Behaviour intervention & autism support",
    "cannabis": "Cannabis",
    "project": "Project management",
    "campaign": "Campaign management",
}


@dataclass(frozen=True)
class Opening:
    id: str
    title: str
    employer: str
    url: str
    locations: list[tuple[str, str | None]]
    posted_date: str | None = None
    workplace: str | None = None
    international: str | None = None
    valid_through: str | None = None
    description: str | None = None
    pay_cad: list[dict] | None = None


@dataclass(frozen=True)
class Feed:
    id: str
    name: str
    url: str
    field: str | None
    load: Callable[[], Iterable[Opening]]
    all_roles: bool = False

    @property
    def international_only(self):
        return self.field is None and not self.all_roles


def configured_feeds():
    return [feed for module in ACTIVE for feed in import_module(f"jobs.sections.{module}").FEEDS]


def request(url, payload=None):
    import requests
    from common.fetch import CA_BUNDLE, UA
    response = requests.request("GET" if payload is None else "POST", url, json=payload,
                                headers={"User-Agent": UA}, timeout=(8, 25), verify=CA_BUNDLE)
    if response.status_code in (404, 410):
        return None
    response.raise_for_status()
    return response


def read_json(url, *, payload=None):
    response = request(url, payload)
    return response.json() if response is not None else None


def read_text(url):
    response = request(url)
    return response.text if response is not None else None


def retry_deadline(header, now):
    """The server's earliest allowed retry, including across scheduled runs."""
    value = (header or "").strip()
    if value.isascii() and value.isdigit():
        try:
            return now + timedelta(seconds=int(value))
        except (ValueError, OverflowError):
            return datetime.max.replace(tzinfo=timezone.utc)
    try:
        target = parsedate_to_datetime(value)
    except (TypeError, ValueError, OverflowError):
        return None
    return target if target.tzinfo is not None else target.replace(tzinfo=timezone.utc)


def valid_pay(item):
    return (isinstance(item, dict) and item.get("period") in ("hour", "day", "week", "month", "year")
            and all(type(item.get(k)) in (int, float) and math.isfinite(item[k]) for k in ("min", "max"))
            and 0 < item["min"] <= item["max"]
            and (item.get("tier") is None or isinstance(item["tier"], str)))


def still_open(deadline, at):
    if deadline is None:
        return True
    expires = datetime.fromisoformat(deadline)
    if expires.utcoffset() is None:
        raise ValueError("An employer deadline needs its time zone")
    return expires > at


def load_source(feed, checked, locate):
    jobs = {}
    at = datetime.fromisoformat(checked)
    for item in feed.load():
        locations, place_ids = locate(item.locations)
        if not locations or not still_open(item.valid_through, at):
            continue
        if (len(item.id.split("/")) != 3 or not all(item.id.split("/")) or not item.title.strip()
                or not item.employer.strip() or not safe_url(item.url)
                or item.workplace not in (None, "Remote", "Hybrid", "On-site")):
            raise ValueError(f"Invalid employer opening: {item.id}")
        job = {"id": item.id, "title": item.title.strip(), "employer": item.employer.strip(),
               "location": " · ".join(locations), "placeIds": place_ids, "url": item.url,
               "postedDate": posted_date(item.posted_date), "workplace": item.workplace,
               "collections": [feed.id], "retrievedAt": checked}
        if item.valid_through:
            job["validThrough"] = item.valid_through
        if item.description:
            job["description"] = item.description
        if item.international:
            if not isinstance(item.international, str) or not 12 <= len(item.international.strip()) <= 1200:
                raise ValueError(f"Invalid overseas hiring evidence: {item.id}")
            job["international"] = {"quote": item.international.strip(), "url": item.url}
        elif feed.international_only:
            continue
        if item.pay_cad:
            job["payCAD"] = item.pay_cad
        if item.id in jobs and job != jobs[item.id]:
            raise ValueError(f"Conflicting employer openings: {item.id}")
        jobs[item.id] = job
    return jobs.values()


def occupation_fields(job, sources, enabled):
    fields = {sources[key]["field"] for key in job["collections"] if sources[key].get("field")}
    if job.get("international"):
        from jobs.sections.abroad import matching_fields
        fields.update(matching_fields(job["title"], job["id"]).intersection(enabled))
    return sorted(fields)


def repeat_groups(postings):
    """Identical text can represent separate requisitions. Keep every application URL."""
    groups = defaultdict(list)
    for job in postings:
        if job.get("description"):
            key = tuple(" ".join(job[field].casefold().split())
                        for field in ("employer", "title", "location", "description"))
            groups[key].append(job["id"])
    return {key: min(ids) for ids in groups.values() if len(ids) > 1 for key in ids}


def finalize_postings(postings, at):
    from jobs.sections.campaign import NOT_AN_OPEN_ROLE

    # A week of failed checks retires an unconfirmed listing, even without a deadline.
    current = [job for job in postings if at - datetime.fromisoformat(job["retrievedAt"]) < RETENTION
               and not NOT_AN_OPEN_ROLE.search(job["title"])]
    repeats = repeat_groups(current)
    for job in current:
        job.pop("repeatGroup", None)
        if job["id"] in repeats:
            job["repeatGroup"] = repeats[job["id"]]
    return sorted(current, key=lambda j: j["id"])


def add_employer_feeds(data, previous, feeds, locate):
    """Read each source as a unit. Its own verification time survives an outage."""
    checked = data["checkedAt"]
    sources = data["sources"]
    at = datetime.fromisoformat(checked)
    jobs = {j["id"]: {k: v for k, v in j.items() if k not in ("fields", "international")}
            for j in data["postings"] if still_open(j.get("validThrough"), at)}
    if len({feed.id for feed in feeds} | set(sources)) != len(feeds) + len(sources):
        raise ValueError("Duplicate job source identifier")
    with ThreadPoolExecutor(max_workers=3) as pool:
        pending = []
        for feed in feeds:
            prior = previous.get("sources", {}).get(feed.id, {})
            resume = prior.get("retryAfter")
            deferred = resume is not None and datetime.fromisoformat(resume) > at
            future = None if deferred else pool.submit(load_source, feed, checked, locate)
            pending.append((feed, future))
        for feed, future in pending:
            prior = previous.get("sources", {}).get(feed.id, {})
            try:
                if future is None:
                    raise OSError(f"Source requested a pause until {prior['retryAfter']}")
                rows = list(future.result())
                status = {"available": True, "lastReadAt": checked, "supportedCandidates": len(rows)}
            except (OSError, ValueError, KeyError, TypeError, RuntimeError) as error:
                print(f"Could not refresh {feed.id}: {error}", file=sys.stderr)
                status = {"available": False, "lastReadAt": prior.get("lastReadAt"),
                          "supportedCandidates": prior.get("supportedCandidates")}
                if future is None:
                    status["retryAfter"] = prior["retryAfter"]
                else:
                    response = getattr(error, "response", None)
                    if response is not None and response.status_code == 429:
                        now = datetime.now(timezone.utc)
                        resume = retry_deadline(response.headers.get("Retry-After"), now)
                        if resume is not None and resume > now:
                            status["retryAfter"] = resume.isoformat()
                # Re-display the prior position, but withdraw an unverified overseas invitation.
                rows = [{**{k: v for k, v in j.items() if k not in ("fields", "international")},
                         "collections": [feed.id]}
                        for j in previous.get("postings", [])
                        if feed.id in j["collections"] and still_open(j.get("validThrough"), at)]
            sources[feed.id] = {"name": feed.name, "url": feed.url, "field": feed.field, **status}
            for row in rows:
                prior_job = jobs.get(row["id"])
                if prior_job:
                    origins = sorted(set(row["collections"]) | set(prior_job["collections"]))
                    evidence = row.get("international") or prior_job.get("international")
                    # The employer's most recently verified record supplies the display fields.
                    newest, other = sorted((row, prior_job), key=lambda item: datetime.fromisoformat(item["retrievedAt"]), reverse=True)
                    row = dict(newest)
                    if (not row.get("description") and newest["retrievedAt"] == other["retrievedAt"]
                            and other.get("description")):
                        row["description"] = other["description"]
                    row["collections"] = origins
                    if evidence:
                        row["international"] = evidence
                jobs[row["id"]] = row
    data["fields"] = {field: label for field, label in FIELDS.items() if any(f.field == field for f in feeds)}
    data["internationalSearch"] = any(f.international_only for f in feeds)
    for job in jobs.values():
        job["fields"] = occupation_fields(job, sources, data["fields"])
    data["postings"] = finalize_postings(jobs.values(), at)
    return data
