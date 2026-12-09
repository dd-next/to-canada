"""Read the public careers index and individual applications at Behaviour Innovations."""

import html
import json
import re
import time
from datetime import date, datetime, timezone
from html.parser import HTMLParser
from urllib.parse import urljoin, urlsplit
from zoneinfo import ZoneInfo

from jobs.descriptions import description_text
from jobs.employers import Feed, Opening, read_text


BOARD = "https://behaviourinnovations.com/careers/"
DOMAIN = "behaviourinnovations.com"
EMPLOYER = "Behaviour Innovations"
ROLE = re.compile(r"\b(?:behaviou?r (?:therapist|interventionist|analyst)|(?:aba|instructor) therapist|"
                  r"aba (?:child |youth )?support worker)\b", re.I)
CLINICAL = re.compile(r"\b(?:applied behavio[u]?r analysis|aba)\b", re.I)
CLIENTS = re.compile(r"\b(?:child(?:ren|hood)?|youth|autis\w+|developmental disabilit\w+|complex needs)\b", re.I)


class JobsPage(HTMLParser):
    def __init__(self):
        super().__init__()
        self.board = self.empty = self.closed = self.application = self.submit = self.in_form = False
        self.rows = set()
        self.listings = {}
        self.row_id = self.next_page = self.canonical = self.post_id = self.form_id = None
        self.pending_more = False
        self.script = self.job = None
        self.text = []

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        classes = (a.get("class") or "").split()
        if "awsm-job-listings" in classes:
            self.board = True
        if "awsm-job-listing-item" in classes:
            row = re.fullmatch(r"awsm-(?:grid|list)-item-(\d+)", a.get("id", ""))
            if not row or row[1] in self.rows:
                raise ValueError("Unrecognised or duplicate careers listing")
            self.row_id = row[1]
            self.rows.add(self.row_id)
        if tag == "a" and "awsm-job-item" in classes:
            url = urljoin(BOARD, a["href"])
            parts = urlsplit(url)
            if (not self.row_id or parts.scheme != "https" or parts.netloc != DOMAIN
                    or parts.query or parts.fragment or not re.fullmatch(r"/jobs/[\w-]+/", parts.path)):
                raise ValueError("Unexpected employer job link")
            self.listings[self.row_id] = url
            self.row_id = None
        if tag == "a" and ("next" in (a.get("rel") or "").split() or
                           "awsm-load-more" in classes or "awsm-load-more" in a.get("id", "")):
            self.pending_more = True
            self.next_page = urljoin(BOARD, a.get("href", ""))
        if tag == "body":
            self.post_id = next((s[7:] for s in classes if re.fullmatch(r"postid-\d+", s)), None)
        if tag == "link" and "canonical" in a.get("rel", "").split():
            self.canonical = a.get("href")
        if tag == "script" and a.get("type") == "application/ld+json":
            self.script = []
        if tag == "form":
            self.in_form = a.get("id") == "awsm-application-form" and a.get("method", "").lower() == "post"
            self.application |= self.in_form
        if self.in_form and tag in ("input", "button") and "disabled" not in a:
            if a.get("type") == "submit":
                self.submit = True
            if a.get("type") == "hidden" and a.get("name") == "awsm_job_id":
                self.form_id = a.get("value")

    def handle_data(self, value):
        if self.script is not None:
            self.script.append(value)
        else:
            self.text.append(value)
            if re.search(r"\bno (?:jobs|openings|vacancies) (?:found|available)\b", value, re.I):
                self.empty = True
            if re.search(r"\b(?:this (?:job|position|vacancy) (?:is|has been) (?:closed|filled|expired)|"
                         r"(?:position|job) is no longer (?:available|accepting applications))\b", value, re.I):
                self.closed = True

    def handle_endtag(self, tag):
        if tag == "form":
            self.in_form = False
        if tag == "script" and self.script is not None:
            payload = json.loads("".join(self.script))
            for item in payload if isinstance(payload, list) else [payload]:
                if isinstance(item, dict) and item.get("@type") == "JobPosting":
                    self.job = item
            self.script = None


def _parse(source):
    parser = JobsPage()
    parser.feed(source)
    parser.close()
    return parser


def _location(address, description, page_text):
    if isinstance(address, dict):
        country = address.get("addressCountry")
        if isinstance(country, dict):
            country = country.get("name") or country.get("@id")
        if str(country).casefold() not in {"ca", "can", "canada"} or not address.get("addressLocality"):
            return None
        return ", ".join(part for part in (address["addressLocality"], address.get("addressRegion"), "Canada") if part)
    # These two current ads name only the service area in JobPosting. Their office address
    # and description independently establish the Canadian province.
    if address == "Fort Frances" and re.search(r"Fort Frances[^.!?]{0,100}\bOntario\b", description, re.I):
        return "Fort Frances, ON, Canada"
    if (address == "Greater Hamilton Area" and re.search(r"\bHamilton (?:area|region)\b", description, re.I)
            and re.search(r"\bHamilton,\s*Ontario\b", page_text, re.I)):
        return "Greater Hamilton Area, ON, Canada"
    return None


def _opening(page, identifier, url, now):
    job = page.job
    if page.closed or (page.board and page.canonical == BOARD):
        return None
    if not isinstance(job, dict) or page.post_id != identifier or page.canonical != url:
        raise ValueError("Unrecognised Behaviour Innovations posting")
    if not page.application or not page.submit:
        return None
    if page.form_id != identifier or job["hiringOrganization"]["name"] != EMPLOYER:
        raise ValueError("Employer or application form does not match the posting")
    title = html.unescape(job["title"]).strip()
    description = description_text(job["description"]) or ""
    # The original application link already supplies the recruiter's contact instructions.
    description = re.sub(r"(?im)^to apply:[ \t]*(?:please )?email\b[^\n]*@[^\n]*$", "", description).strip()
    searchable_text = " ".join(description.split())
    if not ROLE.search(title) or not CLINICAL.search(searchable_text) or not CLIENTS.search(searchable_text):
        return None
    expiry = job.get("validThrough")
    if expiry:
        local_zone = ZoneInfo("America/Toronto")
        if len(expiry) == 10:
            if date.fromisoformat(expiry) < now.astimezone(local_zone).date():
                return None
        else:
            end = datetime.fromisoformat(expiry.replace("Z", "+00:00"))
            if (end if end.tzinfo else end.replace(tzinfo=local_zone)) <= now:
                return None
    place = _location(job["jobLocation"]["address"], searchable_text, " ".join(page.text))
    if not place:
        return None
    return Opening(id=f"wordpress/behaviourinnovations/{identifier}", title=title, employer=EMPLOYER,
                   url=url, locations=[(place, "CA")], posted_date=date.fromisoformat(job["datePosted"][:10]).isoformat(),
                   description=description)


def openings(read=read_text, sleep=time.sleep, now=None):
    now = now or datetime.now(timezone.utc)
    next_page = BOARD
    pages, candidates = set(), {}
    while next_page:
        parts = urlsplit(next_page)
        if (parts.scheme != "https" or parts.netloc != DOMAIN or parts.query or parts.fragment
                or not re.fullmatch(r"/careers/(?:page/\d+/)?", parts.path) or next_page in pages):
            raise ValueError("Unsupported Behaviour Innovations pagination")
        if pages:
            sleep(3)
        pages.add(next_page)
        source = read(next_page)
        if source is None:
            raise ValueError("Behaviour Innovations directory unavailable")
        page = _parse(source)
        if (not page.board or page.rows != set(page.listings) or not (page.rows or page.empty)
                or candidates.keys() & page.listings.keys()):
            raise ValueError("Incomplete Behaviour Innovations directory")
        candidates.update(page.listings)
        next_page = page.next_page if page.pending_more else None
    for identifier, url in candidates.items():
        if not ROLE.search(urlsplit(url).path.split("/")[-2].replace("-", " ")):
            continue
        sleep(3)  # The employer requests at least three seconds between page requests.
        detail = read(url)
        if detail is not None:
            job = _opening(_parse(detail), identifier, url, now)
            if job:
                yield job


FEEDS = (Feed(id="behaviour-innovations-careers", name="Behaviour Innovations careers",
              url=BOARD, field="behaviour", load=openings),)
