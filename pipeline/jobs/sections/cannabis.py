"""Canadian openings at Canopy Growth and SNDL's cannabis divisions on Workday."""

import re
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timezone
from functools import partial
from math import ceil
from time import sleep
from urllib.parse import urlsplit

from jobs.descriptions import description_text
from jobs.employers import Feed, Opening, read_json, retry_deadline


SNDL_FAMILIES = {
    "c399f0723ba71005b81fec2cd9d40000": "Cannabis Retail",
    "cc8100d7fc03100a00e54accd16c0000": "Cannabis Operations",
}
PAGE_SIZE = 20
CANOPY_INTERVAL = 2
CANOPY_DEFAULT_RETRY = 60
CANOPY_MAX_WAIT = 120
CANADIAN_SUFFIX = re.compile(
    r",\s*(?:AB|BC|MB|NB|NL|NS|NT|NU|ON|PE|QC|SK|YT|Alberta|British Columbia|Manitoba|"
    r"New Brunswick|Newfoundland and Labrador|Northwest Territories|Nova Scotia|Nunavut|Ontario|"
    r"Prince Edward Island|Qu[eé]bec|Saskatchewan|Yukon|Canada)(?:,\s*Canada)?\s*$", re.I
)


def _check_families(page, total):
    """A missing/changed SNDL filter must never import the liquor and shared-services board."""
    groups = [item for item in page["facets"] if item["facetParameter"] == "jobFamilyGroup"]
    if not groups and not total:
        return
    if len(groups) != 1:
        raise ValueError("SNDL job category filter is unavailable")
    selected = 0
    for item in groups[0]["values"]:
        if item["id"] in SNDL_FAMILIES:
            if item["descriptor"] != SNDL_FAMILIES[item["id"]]:
                raise ValueError("SNDL changed the meaning of a cannabis job category")
            selected += item["count"]
        elif item["descriptor"] in SNDL_FAMILIES.values():
            raise ValueError("SNDL changed a cannabis job category ID")
    if selected != total:
        raise ValueError("SNDL listing does not match its cannabis category counts")


def _retry_after_seconds(header, now):
    target = retry_deadline(header, now)
    return max(0, ceil((target - now).total_seconds())) if target is not None else CANOPY_DEFAULT_RETRY


class _CanopyReader:
    """Pace one complete Canopy check and allow a single rate-limit retry across it."""

    def __init__(self):
        self.started = False
        self.retried = False

    def __call__(self, url, *, payload=None):
        if self.started:
            sleep(CANOPY_INTERVAL)
        self.started = True
        try:
            return read_json(url, payload=payload)
        except OSError as error:
            # requests.HTTPError keeps the status and Retry-After on its response.
            response = getattr(error, "response", None)
            if response is None or response.status_code != 429 or self.retried:
                raise
            delay = _retry_after_seconds(response.headers.get("Retry-After"), datetime.now(timezone.utc))
            if delay > CANOPY_MAX_WAIT:
                raise
            self.retried = True
            sleep(max(CANOPY_INTERVAL, delay))
        return read_json(url, payload=payload)


def _listing_paths(api, families, read):
    paths = []
    seen = set()
    total = None
    while total is None or len(paths) < total:
        payload = {"appliedFacets": {"jobFamilyGroup": list(families)} if families else {},
                   "limit": PAGE_SIZE, "offset": len(paths), "searchText": ""}
        page = read(f"{api}/jobs", payload=payload)
        if not isinstance(page, dict) or not isinstance(page.get("jobPostings"), list):
            raise ValueError("Missing Workday job listings")
        rows = page["jobPostings"]
        if total is None:
            # Workday reports the total on page zero; subsequent pages often report zero.
            total = page.get("total")
            if type(total) is not int or total < 0:
                raise ValueError("Missing Workday posting total")
            if families:
                _check_families(page, total)
        if len(rows) != min(PAGE_SIZE, total - len(paths)):
            raise ValueError("Incomplete or changing Workday job list")
        for row in rows:
            path = row["externalPath"]
            if not path.startswith("/job/") or path in seen or urlsplit(path).path != path or ".." in path.split("/"):
                raise ValueError("Invalid or repeated Workday posting path")
            paths.append(path)
            seen.add(path)
    return paths


def _opening(path, *, api, board, employer, tenant, read=None):
    response = (read or read_json)(api + path)
    if response is None:  # A posting may have closed between listing and detail requests.
        return None
    info = response["jobPostingInfo"]
    if info["posted"] is not True or info["canApply"] is not True:
        return None
    today = datetime.now(timezone.utc).date()
    start = date.fromisoformat(info["startDate"][:10]) if info.get("startDate") else None
    end = date.fromisoformat(info["endDate"][:10]) if info.get("endDate") else None
    if (start and start > today) or (end and end < today):
        return None
    country = (info.get("country") or {}).get("descriptor")
    location_country = (info.get("jobRequisitionLocation") or {}).get("country") or {}
    code = location_country.get("alpha2Code")
    if (code and code != "CA") or (country and country != "Canada") or not (code == "CA" or country == "Canada"):
        return None
    url = info["externalUrl"]
    if url != board + path:
        raise ValueError("Workday canonical link differs from the listed posting")
    locations = [(info.get("location") or "Canada", "CA")]
    # Only the primary location has a structured country. Require Canadian evidence for each extra one.
    locations.extend((label, "CA") for label in info.get("additionalLocations", []) if CANADIAN_SUFFIX.search(label))
    description = description_text(info.get("jobDescription"))
    employment_type = description_text(info.get("timeType"))
    if description and employment_type:
        description = f"Employment type: {employment_type}\n\n{description}"
    return Opening(id=f"workday/{tenant}/{info['jobReqId']}", title=info["title"], employer=employer,
                   url=url, locations=locations, posted_date=start.isoformat() if start else None,
                   description=description)


def _workday(employer, tenant, host, site, families=()):
    board = f"https://{host}/{site}"
    api = f"https://{host}/wday/cxs/{tenant}/{site}"
    serial = tenant == "canopygrowth"
    read = _CanopyReader() if serial else read_json
    paths = _listing_paths(api, families, read)
    detail = partial(_opening, api=api, board=board, employer=employer, tenant=tenant, read=read)
    if serial:
        return [opening for opening in map(detail, paths) if opening is not None]
    with ThreadPoolExecutor(max_workers=3) as pool:
        return [opening for opening in pool.map(detail, paths) if opening is not None]


FEEDS = (
    Feed("canopy-growth-careers", "Canopy Growth", "https://canopygrowth.com/careers/", "cannabis",
         partial(_workday, "Canopy Growth", "canopygrowth", "canopygrowth.wd3.myworkdayjobs.com",
                 "Canopy_Growth_External_Career_Site")),
    Feed("sndl-cannabis-careers", "SNDL cannabis careers", "https://sndl.com/careers/", "cannabis",
         partial(_workday, "SNDL", "sundial", "sundial.wd10.myworkdayjobs.com", "sndl_careers", SNDL_FAMILIES)),
)
