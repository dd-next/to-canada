"""Current child behaviour support openings on Monarch House's public JazzHR board."""
from datetime import date, datetime, timezone
from html.parser import HTMLParser
import json
import re
from urllib.parse import urljoin, urlsplit
from zoneinfo import ZoneInfo

from jobs.descriptions import description_text
from jobs.employers import Feed, Opening, read_text


BOARD = "https://monarchhouse.applytojob.com/apply"
ROLE = re.compile(
    r"\b(?:behaviou?r(?:al)? (?:interventionist|consultant|therapist|analyst|technician)"
    r"|instructor therapist|autism (?:support worker|interventionist)|ABA (?:therapist|interventionist)|BCBA)\b", re.I
)
PROVINCES = set("AB BC MB NB NL NS NT NU ON PE QC SK YT".split())
POSTAL = re.compile(r"[ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTVWXYZ] ?\d[ABCEGHJ-NPRSTVWXYZ]\d", re.I)
# These are the three provinces served by Monarch House.
LOCAL_ZONE = {"AB": "America/Edmonton", "BC": "America/Vancouver", "ON": "America/Toronto"}
# Monarch House lists these exact clinic addresses at https://monarchhouse.ca/locations/.
# Keep the district supplied by JazzHR and append its municipality only for the same clinic.
CLINIC_MUNICIPALITIES = {
    ("leaside", "ON", "M4G1Z2"): "East York, Toronto",
    ("burquitlam", "BC", "V3J1R4"): "Burnaby",
}


def job_id(url):
    parts = urlsplit(url)
    if (parts.scheme, parts.netloc) != ("https", "monarchhouse.applytojob.com"):
        return None
    match = re.fullmatch(r"/apply/([a-zA-Z0-9]+)/[^/?#]+/?", parts.path)
    return match[1] if match else None


def relevant(title):
    return ROLE.search(title) and not re.search(r"\b(?:volunteer|talent pool)\b", title, re.I)


class BoardPage(HTMLParser):
    def __init__(self):
        super().__init__()
        self.board = self.listed = self.empty_notice = False
        self.rows = 0
        self.links = {}
        self.anchor = None
        self.next_page = None

    def handle_starttag(self, tag, attrs):
        info = dict(attrs)
        classes = (info.get("class") or "").split()
        if tag == "div" and "jobs-list" in classes:
            self.board = True
        elif tag == "ul" and "list-group" in classes:
            self.listed = True
        elif tag == "li" and "list-group-item" in classes:
            self.rows += 1
        elif tag == "a":
            url = urljoin(BOARD + "/", info.get("href") or "")
            if "next" in (info.get("rel") or "").lower().split():
                self.next_page = url
            if job_id(url):
                self.anchor = (url, [])

    def handle_data(self, value):
        if self.anchor:
            self.anchor[1].append(value)
        if re.search(r"\bno (?:current |open |available )?(?:openings|positions|jobs)\b", value, re.I):
            self.empty_notice = True

    def handle_endtag(self, tag):
        if tag == "a" and self.anchor:
            url, text = self.anchor
            self.links[job_id(url)] = (url, " ".join(" ".join(text).split()))
            self.anchor = None


class DetailPage(HTMLParser):
    def __init__(self):
        super().__init__()
        self.form = self.closed = False
        self.script = None
        self.record = None

    def handle_starttag(self, tag, attrs):
        info = dict(attrs)
        if tag == "script" and info.get("type") == "application/ld+json":
            self.script = []
        elif tag == "form" and info.get("id") == "form_submit_new_resume":
            self.form = True

    def handle_data(self, value):
        if self.script is not None:
            self.script.append(value)
        elif re.search(r"\b(?:no longer (?:available|accepting applications)|(?:job|position) (?:has been|is) (?:closed|filled)|current openings)\b", value, re.I):
            self.closed = True

    def handle_endtag(self, tag):
        if tag == "script" and self.script is not None:
            data = json.loads("".join(self.script))
            for node in data if isinstance(data, list) else [data]:
                if isinstance(node, dict) and node.get("@type") == "JobPosting":
                    self.record = node
            self.script = None


def opening(detail, identifier, now):
    page = DetailPage()
    page.feed(detail)
    page.close()
    job = page.record
    if not page.form and (job or page.closed):
        return None
    if not job or not page.form:
        raise ValueError("Unrecognised Monarch House posting")
    url = job["url"]
    employer = job["hiringOrganization"]["name"]
    if job_id(url) != identifier or employer.casefold() != "monarch house":
        raise ValueError("Monarch House posting identity changed")
    if not relevant(job["title"]):
        return None
    address = job["jobLocation"]["address"]
    city, region = address.get("addressLocality"), address.get("addressRegion") or ""
    country = address.get("addressCountry")
    if isinstance(country, dict):
        country = country.get("name") or country.get("@id")
    if country:
        if country.casefold() not in {"ca", "can", "canada"}:
            return None
    elif region not in PROVINCES or not POSTAL.fullmatch(address.get("postalCode") or ""):
        return None
    if not city or not job.get("validThrough"):
        return None
    valid_through = job["validThrough"]
    zone = ZoneInfo(LOCAL_ZONE.get(region, "America/Toronto"))
    if len(valid_through) == 10:
        if date.fromisoformat(valid_through) < now.astimezone(zone).date():
            return None
    else:
        expiry = datetime.fromisoformat(valid_through.replace("Z", "+00:00"))
        if (expiry if expiry.tzinfo else expiry.replace(tzinfo=zone)) < now:
            return None
    postal_code = (address.get("postalCode") or "").upper().replace(" ", "")
    municipality = CLINIC_MUNICIPALITIES.get((city.strip().casefold(), region, postal_code))
    label = ", ".join(part for part in (city, municipality, region, "Canada") if part)
    published = job.get("datePosted")
    return Opening(id=f"jazzhr/monarchhouse/{identifier}", title=job["title"], employer=employer,
                   url=url, locations=[(label, "CA")], posted_date=date.fromisoformat(published[:10]).isoformat() if published else None,
                   description=description_text(job.get("description")))


def openings(read=read_text, now=None):
    now = now or datetime.now(timezone.utc)
    next_page = BOARD
    seen_pages, candidates = set(), {}
    while next_page:
        parts = urlsplit(next_page)
        if (parts.scheme, parts.netloc, parts.path.rstrip("/")) != ("https", "monarchhouse.applytojob.com", "/apply") or next_page in seen_pages:
            raise ValueError("Unexpected Monarch House pagination")
        seen_pages.add(next_page)
        body = read(next_page)
        if body is None:
            raise ValueError("Monarch House board unavailable")
        page = BoardPage()
        page.feed(body)
        page.close()
        if not page.board or not (page.listed or page.empty_notice) or page.rows != len(page.links):
            raise ValueError("Incomplete Monarch House board")
        candidates.update((key, url) for key, (url, title) in page.links.items() if relevant(title))
        next_page = page.next_page
    for identifier, url in candidates.items():
        detail = read(url)
        if detail is not None:
            job = opening(detail, identifier, now)
            if job:
                yield job


FEEDS = (Feed(id="monarch-house-careers", name="Monarch House careers", url=BOARD, field="behaviour", load=openings),)
