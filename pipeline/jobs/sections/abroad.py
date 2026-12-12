"""Canadian openings whose own postings explicitly invite international applicants."""
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timezone
from html import escape
from html.parser import HTMLParser
import json
import math
import re
from urllib.parse import parse_qs, urljoin, urlsplit

from jobs.descriptions import description_text
from jobs.employers import Feed, Opening, read_json, read_text
from jobs.sources import listing_description, posted_date


MARKET = "https://app.immigrate.biz"
SEARCH = MARKET + "/jobs?internationalApplicants=yes&postingType=standard"
FLYNN = "https://api.lever.co/v0/postings/flynncompanies"
FLYNN_JOBS = "https://jobs.lever.co/flynncompanies"
TURNER = "https://api.smartrecruiters.com/v1/companies/TurnerTownsend/postings"
TURNER_INVITATION = ("We encourage applications from experienced nuclear professionals in Canada, the UK, and other international markets. "
                     "Candidates must be willing to relocate or commute regularly to the project site. "
                     "Relocation and visa sponsorship support may be available for exceptional candidates.")
TURNER_SITE = re.compile(r"This position is primarily project-site focused\. Reasonable flexibility and hybrid working arrangements "
                         r"are available; however, regular presence(?: \(\d+ days per week\))? at the Kincardine project site is required\.")
PROVINCES = set("AB BC MB NB NL NS NT NU ON PE QC SK YT".split())
FRENCH_ECE = re.compile(r"\b(?:aide[- ]?)?[ée]ducat(?:eur|rice)s? (?:de |en |à )?(?:la )?petite enfance\b", re.I)
CANNABIS_ROLE = re.compile(r"\bbud[- ]?tenders?\b|\b(?:cannabis|marijuana)\b", re.I)
TURNER_ROLE = re.compile(r"(?:director,? risk management|planning director \(lead\))\s*[-–—]\s*nuclear projects", re.I)
UNAVAILABLE = re.compile(
    r"(?:must (?:already |currently )?(?:be )?(?:already |currently |legally )*(?:authori[sz]ed|eligible|entitled) to work in Canada"
    r"|must (?:already |currently )?(?:live|reside|be(?: (?:already|currently|physically|living|residing|located))*) in Canada"
    r"|(?:Canadian citizens?(?:hip)?|permanent residents?|current Canadian work permit(?: holders?)?) only"
    r"|(?:open|limited|restricted) (?:only )?to (?:Canadian citizens?|permanent residents?|Canadian residents?)"
    r"|must (?:already |currently )?(?:possess|hold|have) (?:a )?(?:valid |Canadian |open )*work permit"
    r"|must be (?:a )?(?:Canadian citizen|permanent resident)"
    r"|only (?:candidates|applicants) (?:already |currently )?(?:residing |living |located )?in Canada"
    r"|(?:no|without) (?:visa |work permit |immigration )?sponsorship"
    r"|(?:cannot|can.t|does not|do not|unable to|not able to) (?:offer |provide )?(?:visa |work permit )?sponsor"
    r"|(?:visa |work permit )?sponsorship (?:is )?(?:unavailable|not (?:offered|available|provided))"
    r"|(?:international|overseas) applicants (?:must|only|are (?:only|not))"
    r"|(?:citizens|residents|passport holders) of [^.\n]{1,45} only)",
    re.I,
)


def matching_fields(title, posting_id=None):
    """Classify explicit titles on international postings from outside the occupation feeds."""
    from jobs.sections import behaviour, campaign, ece, project

    title = " ".join(title.split())
    if campaign.NOT_AN_OPEN_ROLE.search(title) or re.search(r"\bvolunteers?\b|\b(?:assistant|support) to (?:the|a)\b", title, re.I):
        return set()
    fields = set()
    # BrightPath's isolated ECE abbreviations also describe engineering jobs on mixed boards.
    education = (ece.EDUCATOR.search(title)
                 and re.search(r"\bearly childhood\b|\b(?:ECEA?|RECE|ECA)\s*[-(]?\s*(?:assistant|educator|teacher|level)\b", title, re.I))
    if (education or FRENCH_ECE.search(title)) and not ece.OTHER_ROLE.search(title) and not re.search(r"\bengineer\b", title, re.I):
        fields.add("ece")
    clinical = behaviour.relevant(title) or re.search(r"\bABA child support worker\b", title, re.I)
    if clinical and not re.search(r"\b(?:consumer|customer|marketing|fraud|purchasing|shopping)\b", title, re.I):
        fields.add("behaviour")
    if CANNABIS_ROLE.search(title) and not re.search(r"\b(?:policy|prevention|enforcement|substance abuse)\b|cannabis[- ]free", title, re.I):
        fields.add("cannabis")
    if project._relevant(title) and re.search(r"\b(?:projects?|projets?)\b", title, re.I):
        fields.add("project")
    if posting_id and posting_id.startswith("smartrecruiters/turnertownsend/") and TURNER_ROLE.fullmatch(title):
        fields.add("project")
    if campaign.CAMPAIGN_MANAGER.search(title):
        fields.add("campaign")
    return fields


class Page(HTMLParser):
    """Read published structured listings, active navigation links and labelled eligibility fields."""
    def __init__(self, content):
        super().__init__()
        self.documents, self.links, self.fields, self.visible = [], [], {}, []
        self.script = self.capture = self.label = self.link = None
        self.depth = 0
        self.hidden = False
        self.feed(content)
        self.close()

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        classes = (attrs.get("class") or "").split()
        if tag in ("script", "style"):
            self.hidden = True
            if tag == "script" and attrs.get("type") == "application/ld+json":
                self.script = []
        elif tag == "div":
            if self.capture:
                self.depth += 1
            elif "label" in classes or "value" in classes:
                self.capture = ("label" if "label" in classes else "value", [])
                self.depth = 1
        elif tag in ("a", "link") and attrs.get("href") and attrs.get("aria-disabled") != "true" and "disabled" not in classes:
            entry = (attrs["href"], (attrs.get("rel") or "").split(), [])
            self.links.append(entry)
            if tag == "a":
                self.link = entry

    def handle_data(self, data):
        if self.script is not None:
            self.script.append(data)
        elif not self.hidden:
            self.visible.append(data)
            if self.capture:
                self.capture[1].append(data)
            if self.link:
                self.link[2].append(data)

    def handle_endtag(self, tag):
        if tag in ("script", "style"):
            if self.script is not None:
                self.documents.append(json.loads("".join(self.script)))
                self.script = None
            self.hidden = False
        elif tag == "a":
            self.link = None
        elif tag == "div" and self.capture:
            self.depth -= 1
            if not self.depth:
                kind, parts = self.capture
                value = " ".join("".join(parts).split())
                if kind == "label":
                    self.label = value
                elif self.label:
                    self.fields[self.label] = value if self.fields.get(self.label, value) == value else None
                    self.label = None
                self.capture = None

    def document(self, kind):
        return next((d for d in self.documents if isinstance(d, dict) and d.get("@type") == kind), None)


class MarketPage(Page):
    """Read the employer's role sections, separately from navigation and site disclosures."""

    def __init__(self, content):
        self.sections = {}
        self.section_parts = []
        self.section_depth = 0
        super().__init__(content)

    def handle_starttag(self, tag, attrs):
        super().handle_starttag(tag, attrs)
        if self.section_depth:
            self.section_parts.append(self.get_starttag_text())
            if tag == "section":
                self.section_depth += 1
        elif tag == "section" and "section-card" in (dict(attrs).get("class") or "").split():
            self.section_depth = 1
            self.section_parts = []

    def handle_data(self, data):
        super().handle_data(data)
        if self.section_depth:
            self.section_parts.append(escape(data))

    def handle_endtag(self, tag):
        super().handle_endtag(tag)
        if not self.section_depth:
            return
        if tag == "section":
            self.section_depth -= 1
            if not self.section_depth:
                text = description_text("".join(self.section_parts)) or ""
                heading, _, body = text.partition("\n")
                if heading in {"About this role", "Requirements", "Terms of employment", "Benefits"} and body.strip():
                    self.sections[heading] = body.strip()
                return
        self.section_parts.append(f"</{tag}>")

    def description(self, job):
        # The structured description often contains only requirements; the visible role has the duties.
        fragments = [f"{heading}\n{body}" for heading, body in self.sections.items()]
        if not ({"About this role", "Requirements"} & self.sections.keys()):
            fragments.insert(0, job.get("description"))
        employment = job.get("employmentType")
        conditions = []
        if isinstance(employment, str) and employment in {
                "FULL_TIME", "PART_TIME", "CONTRACTOR", "TEMPORARY", "INTERN", "VOLUNTEER", "PER_DIEM", "OTHER"}:
            conditions.append(f"Employment type: {employment.replace('_', ' ').capitalize()}")
        conditions.extend(f"{name}: {self.fields[name]}" for name in
                      ("Hours per week", "Start date", "End date", "Language requirement", "Disability accommodation")
                      if self.fields.get(name))
        pay = market_pay(job.get("baseSalary"))
        return description_text(*fragments, pay, "\n".join(conditions))


def market_amount(salary):
    if not isinstance(salary, dict) or not isinstance(salary.get("value"), dict):
        return None
    values = salary["value"]
    currency = salary.get("currency")
    unit = values.get("unitText")
    low = values.get("minValue", values.get("value"))
    high = values.get("maxValue", values.get("value"))
    # Some public listings contain reversed bounds. Do not present those as a verified pay range.
    if (not isinstance(currency, str) or not re.fullmatch(r"[A-Z]{3}", currency)
            or not isinstance(unit, str) or unit.lower() not in {"hour", "day", "week", "month", "year"}
            or not all(type(n) in (int, float) and math.isfinite(n) and n > 0 for n in (low, high))
            or high < low):
        return None
    return currency, low, high, unit.lower()


def market_pay(salary):
    amount = market_amount(salary)
    if amount is None:
        return None
    currency, low, high, unit = amount
    rate = f"{low:,.2f}" if low == high else f"{low:,.2f}–{high:,.2f}"
    return f"Pay: {currency} {rate} per {unit}"


def market_id(url):
    match = re.fullmatch(r"https://app\.immigrate\.biz/jobs/(\d+)/[^/?#]+/[^/?#]+/?", url)
    return match[1] if match else None


def dates_current(values):
    today = datetime.now(timezone.utc).date()
    for value in filter(None, values):
        try:
            expires = date.fromisoformat(value[:10])
        except ValueError:
            for fmt in ("%b %d, %Y", "%B %d, %Y"):
                try:
                    expires = datetime.strptime(value, fmt).date()
                    break
                except ValueError:
                    continue
            else:
                return False
        if expires < today:
            return False
    return True


def market_detail(url):
    content = read_text(url)
    if content is None:
        return None
    page = MarketPage(content)
    job = page.document("JobPosting")
    vacancy = market_id(url)
    if not job or market_id(job.get("url", "")) != vacancy or page.fields.get("International applicants") != "Yes":
        return None
    apply = f"{MARKET}/jobs/apply/{vacancy}"
    if not any(urljoin(MARKET, href) == apply and "".join(name).strip() == "Apply Now" for href, _, name in page.links):
        return None
    address = job["jobLocation"]["address"]
    employer = job["hiringOrganization"]["name"].strip()
    title = job["title"].strip()
    visible = " ".join(" ".join(page.visible).split())
    restrictions = visible + " " + str(job.get("description") or "")
    if (address.get("addressCountry") not in ("CA", "Canada") or address.get("addressRegion") not in PROVINCES
            or not address.get("addressLocality") or not title or employer.casefold() in
            ("", "confidential", "confidential employer", "undisclosed", "employer", "not specified", "n/a")
            or re.search(r"expression[s]? of interest|talent pool", title + " " + (page.fields.get("Posting type") or ""), re.I)
            or re.search(r"applications (?:are|have) closed|no longer accepting applications", visible, re.I)
            or UNAVAILABLE.search(restrictions) or not dates_current((job.get("validThrough"),
                page.fields.get("End date"), page.fields.get("Application deadline")))):
        return None
    location = f"{address['addressLocality']}, {address['addressRegion']}, Canada"
    pay = market_amount(job.get("baseSalary"))
    ranges = [{"min": pay[1], "max": pay[2], "period": pay[3], "tier": None}] if pay and pay[0] == "CAD" else None
    return Opening(f"immigrate/jobs/{vacancy}", title, employer, url, [(location, "CA")],
                   posted_date=posted_date(job.get("datePosted")), international="International applicants Yes",
                   description=page.description(job), pay_cad=ranges)


def international_market():
    urls = {}
    number = 1
    while True:
        current = SEARCH if number == 1 else f"{SEARCH}&page={number}"
        body = read_text(current)
        if body is None:
            raise ValueError("International jobs list unavailable")
        page = Page(body)
        listing = page.document("ItemList")
        if listing is None or not isinstance(listing.get("itemListElement"), list):
            raise ValueError("International jobs list is incomplete")
        for item in listing["itemListElement"]:
            job = item["item"]
            url = job["url"]
            vacancy = market_id(url)
            if job.get("@type") != "JobPosting" or not vacancy:
                raise ValueError("Unrecognized job from the international jobs board")
            urls[vacancy] = url
        more = False
        for href, rel, name in page.links:
            link = urlsplit(urljoin(current, href))
            params = parse_qs(link.query)
            if (link.scheme == "https" and link.netloc == "app.immigrate.biz" and link.path == "/jobs"
                    and ("next" in rel or params.get("page") == [str(number + 1)])):
                if params.get("page") != [str(number + 1)]:
                    raise ValueError("Unexpected international jobs pagination")
                more = True
                break
        if not more:
            break
        number += 1
        if number > 100:
            raise ValueError("International jobs pagination did not finish")
    with ThreadPoolExecutor(max_workers=3) as pool:
        yield from filter(None, pool.map(market_detail, urls.values()))


def flynn_opening(row, vacancy):
    if not row:
        return None
    if row["id"] != vacancy:
        raise ValueError("Flynn returned a different posting")
    title, details = row["text"], row["descriptionPlain"]
    sections = [details, row.get("openingPlain") or "", row.get("additionalPlain") or ""]
    for section in row.get("lists", []):
        sections.append(" ".join(Page(section.get("content") or "").visible))
    if (not re.search(r"\bhiring in Canada\b", title, re.I) or UNAVAILABLE.search(" ".join(sections))
            or row.get("hostedUrl") != f"{FLYNN_JOBS}/{vacancy}"):
        return None
    match = re.search(r"In-house, licensed Immigration team at Flynn who will assist you with the following:"
                      r"[^\n]*(?:\n[ \t]*-[^\n]+)+", details, re.I)
    if not match:
        return None
    quote = match[0].strip()
    if (len(quote) > 1200 or "Work permit application (at no cost to you)" not in quote
            or "relocate with you to Canada" not in quote):
        return None
    if row.get("country") == "CA":
        location = row["categories"]["location"]
    elif row.get("country") == "GB" and "Reimbursement for your flight to Canada" in details:
        # Flynn posts in its London recruiting market. The advertised work is in Canada.
        location = "Canada"
    else:
        return None
    mode = {"onsite": "On-site", "remote": "Remote", "hybrid": "Hybrid"}.get(row.get("workplaceType"))
    return Opening(f"lever/flynncompanies/{vacancy}", title, "Flynn Group of Companies",
                   row["hostedUrl"], [(location, "CA")], workplace=mode, international=quote,
                   description=listing_description("lever", row))


def flynn_jobs():
    ids = set()
    skip = 0
    while True:
        page = read_json(f"{FLYNN}?mode=json&limit=100&skip={skip}")
        if not isinstance(page, list):
            raise ValueError("Flynn job board unavailable")
        for job in page:
            vacancy = job["id"]
            if not re.fullmatch(r"[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}", vacancy) or vacancy in ids:
                raise ValueError("Invalid or repeated Flynn posting ID")
            ids.add(vacancy)
            if re.search(r"\bhiring in Canada\b", job["text"], re.I):
                opening = flynn_opening(read_json(f"{FLYNN}/{vacancy}?mode=json"), vacancy)
                if opening:
                    yield opening
        if len(page) < 100:
            return
        skip += len(page)


def turner_jobs():
    from jobs.sections.project import listed_ids, posting_description

    for job_id in listed_ids(TURNER, TURNER_ROLE.fullmatch):
        job = read_json(f"{TURNER}/{job_id}")
        if job is None:
            continue
        if job["id"] != job_id or job["company"]["identifier"] != "TurnerTownsend":
            raise ValueError("Turner & Townsend returned a different posting")
        if job["active"] is not True or job["visibility"] != "PUBLIC" or job["location"]["country"].casefold() != "ca":
            continue
        deadline = job.get("unpublishOn")
        if deadline and datetime.fromisoformat(deadline.replace("Z", "+00:00")) <= datetime.now(timezone.utc):
            continue
        title = " ".join(job["name"].split())
        url = job["postingUrl"]
        if not re.fullmatch(rf"https://jobs\.smartrecruiters\.com/TurnerTownsend/{job_id}(?:-[^/?#]+)?/?", url):
            raise ValueError("Invalid Turner & Townsend posting URL")
        if not job.get("applyUrl") or job["applyUrl"].split("?")[0] != url or not TURNER_ROLE.fullmatch(title):
            continue
        sections = job["jobAd"]["sections"]
        description = " ".join(" ".join(Page(sections["jobDescription"]["text"]).visible).split())
        requirements = " ".join(" ".join(Page(s.get("text") or "").visible) for s in sections.values())
        if (not re.search(r"\bLocation:\s*Kincardine, Ontario\s*\(Hybrid\)", description, re.I)
                or "project controls" not in description.lower()
                or not re.search(r"planning and scheduling|lead the risk management function", description, re.I)
                or UNAVAILABLE.search(requirements) or TURNER_INVITATION not in description):
            continue
        site = TURNER_SITE.search(description)
        if not site or not description[site.end():].lstrip().startswith(TURNER_INVITATION):
            continue
        quote = description[site.start():description.index(TURNER_INVITATION, site.end()) + len(TURNER_INVITATION)]
        yield Opening(f"smartrecruiters/turnertownsend/{job_id}", title, job["company"]["name"], url,
                      [("Kincardine, ON, Canada", "CA")], posted_date=posted_date(job["releasedDate"]),
                      workplace="Hybrid", international=quote, description=posting_description(job))


FEEDS = (
    Feed("immigrate-international", "Immigrate Jobs · international applicants", SEARCH, None, international_market),
    Feed("flynn-international", "Flynn Group of Companies · international recruitment", FLYNN_JOBS, None, flynn_jobs),
    Feed("turner-international", "Turner & Townsend · international recruitment",
         "https://careers.smartrecruiters.com/TurnerTownsend", None, turner_jobs),
)
