"""Employer-posted early childhood jobs from the Early Childhood Educators of BC."""
from datetime import date, datetime, time, timezone
from html.parser import HTMLParser
import json
import re
from time import sleep
from urllib.parse import parse_qs, urljoin, urlsplit
from zoneinfo import ZoneInfo

from jobs.descriptions import description_text
from jobs.employers import Feed, Opening, read_text


BOARD = "https://www.ecebc.ca/job_postings"
PACIFIC = ZoneInfo("America/Vancouver")
ROLE = re.compile(
    r"\b(?:ECEA?|ECA|RECE|ITE|early childhood (?:educators?|(?:education )?assistants?|(?:&|and) out of school educators?)"
    r"|early childhood program supervisor|infant(?:s)?\s*(?:and|&|/)?\s*toddler (?:educators?|teachers?|certified)"
    r"|(?:child\s?care|daycare) (?:workers?|assistants?|educators?))\b", re.I,
)
UNRELATED = re.compile(r"\b(?:coordinator|administrator|director|manager|advisor|volunteer)\b", re.I)
CALENDAR_DATE = re.compile(
    r"\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|"
    r"Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?\s+(\d{1,2})(?:st|nd|rd|th)?"
    r"(?:\s*,?\s+(20\d{2}))?\b", re.I,
)
CLOSING_PHRASE = re.compile(r"\b(?:applications? (?:closes?|deadline|are due|will be accepted until)|apply by|closing date)\s*(?:is|on|of|:)?\s*$", re.I)
CLOCK = re.compile(r"\s*,?\s*(?:at\s+)?(?:(\d{1,2})(?::([0-5]\d))?\s*([ap])\.?m\.?(?!\w)|(\d{1,2}):([0-5]\d)\b)", re.I)
EMAIL = re.compile(r"\b[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}\b")
FACT_LABELS = {"employment type", "type of child care", "hours per week", "working hours", "qualifications",
               "years experience required", "required experience", "salary & benefits", "position start", "position ends"}


def posting_id(url):
    parts = urlsplit(url)
    if (parts.scheme, parts.netloc, parts.query, parts.fragment) != ("https", "www.ecebc.ca", "", ""):
        return None
    match = re.fullmatch(r"/job_postings/(\d+)/?", parts.path)
    return match[1] if match else None


def eligible_title(title):
    return bool(ROLE.search(title) and not UNRELATED.search(title))


class Index(HTMLParser):
    """The public catalogue has one search-row per posting and a numbered Next link."""
    def __init__(self):
        super().__init__()
        self.catalog = self.empty_notice = False
        self.rows = []
        self.row = None
        self.depth = 0
        self.title = False
        self.next_url = None
        self.page_links = set()

    def handle_starttag(self, tag, attrs):
        info = dict(attrs)
        classes = (info.get("class") or "").split()
        if tag == "div":
            if info.get("id") == "search-results":
                self.catalog = True
            if self.row is not None:
                self.depth += 1
            elif "search-row" in classes and "search-header" not in classes:
                self.row, self.depth = {"title": [], "url": None}, 1
        elif self.row is not None and tag == "p" and "job-title" in classes:
            self.title = True
        elif tag == "a":
            url = urljoin(BOARD, info.get("href") or "")
            if self.row is not None and posting_id(url):
                self.row["url"] = url
            if "next" in (info.get("rel") or "").lower().split():
                self.next_url = url
            parts = urlsplit(url)
            if parts.netloc == "www.ecebc.ca" and parts.path == "/job_postings/search":
                page = parse_qs(parts.query).get("ccm_paging_p", [""])[0]
                if page.isdigit():
                    self.page_links.add(int(page))

    def handle_data(self, value):
        if self.title:
            self.row["title"].append(value)
        if re.search(r"\b(?:no (?:matching |current |available |active )?(?:job )?(?:postings|jobs|results)|0 job postings)\b", value, re.I):
            self.empty_notice = True

    def handle_endtag(self, tag):
        if tag == "p":
            self.title = False
        if tag == "div" and self.row is not None:
            self.depth -= 1
            if not self.depth:
                title = " ".join(" ".join(self.row["title"]).split())
                if not title or not self.row["url"]:
                    raise ValueError("Incomplete ECEBC catalogue row")
                self.rows.append((self.row["url"], title))
                self.row = None


class Detail(HTMLParser):
    """Read the job schema, job-specific facts and the employer's application blocks."""
    def __init__(self):
        super().__init__()
        self.depth = 0
        self.script = self.record = None
        self.label = self.pending = self.field = None
        self.fields = {}
        self.closed = False
        self.fact_rows = []
        self.posting_depth = None
        self.fact_heading = self.fact = None
        self.facts = {}

    def handle_starttag(self, tag, attrs):
        info = dict(attrs)
        if tag == "script" and info.get("type") == "application/ld+json":
            self.script = []
        elif tag == "div":
            self.depth += 1
            classes = (info.get("class") or "").split()
            if "job-posting-content" in classes:
                self.posting_depth = self.depth
            if self.posting_depth is not None and "row" in classes:
                self.fact_rows.append(self.depth)
            if self.pending and self.pending[1] == self.depth:
                self.field, self.pending = self.pending, None
                self.fields[self.field[0]] = []
        elif tag == "h3" and "title" in (info.get("class") or "").split() and self.fact_rows:
            self.fact_heading, self.fact = [], None
        elif self.fact and tag in ("br", "li", "p"):
            self.facts[self.fact[0]].append("\n")
        elif tag == "strong" and not self.field:
            self.label = []
        elif tag == "a" and self.field and info.get("href"):
            self.fields[self.field[0]].append(info["href"])

    def handle_data(self, value):
        if self.script is not None:
            self.script.append(value)
            return
        if self.fact_heading is not None:
            self.fact_heading.append(value)
        elif self.fact:
            self.facts[self.fact[0]].append(value)
        if self.field:
            self.fields[self.field[0]].append(value)
        elif self.label is not None:
            self.label.append(value)
        elif re.search(r"\b(?:posting|position|vacancy) (?:is (?:closed|no longer available)|has been (?:removed|filled))\b", value, re.I):
            self.closed = True

    def handle_endtag(self, tag):
        if tag == "script" and self.script is not None:
            obj = json.loads("".join(self.script))
            if isinstance(obj, dict) and obj.get("@type") == "JobPosting":
                self.record = obj
            self.script = None
        elif tag == "h3" and self.fact_heading is not None:
            name = "".join(self.fact_heading).strip().rstrip(":").casefold()
            if name in FACT_LABELS:
                self.fact = name, self.fact_rows[-1]
                self.facts[name] = []
            self.fact_heading = None
        elif tag == "strong" and self.label is not None:
            text = "".join(self.label).strip().rstrip(":").casefold()
            if text in ("closing date", "instructions", "contact info"):
                self.pending = (text, self.depth)
            self.label = None
        elif tag == "div":
            if self.field and self.field[1] == self.depth:
                self.field = None
            if self.fact and self.fact[1] == self.depth:
                self.fact = None
            if self.fact_rows and self.fact_rows[-1] == self.depth:
                self.fact_rows.pop()
            if self.posting_depth == self.depth:
                self.posting_depth = None
            self.depth -= 1


def closing_bound(fields, schema_end, posted):
    if not schema_end or not fields.get("closing date"):
        return None
    end = datetime.fromisoformat(schema_end.replace("Z", "+00:00"))
    if len(schema_end) == 10:
        end = datetime.combine(end.date(), time.max, PACIFIC)
    elif end.tzinfo is None:
        end = end.replace(tzinfo=PACIFIC)
    closing = fields["closing date"]
    dates = list(CALENDAR_DATE.finditer(closing))
    if not dates and not re.search(r"\buntil (?:the (?:position|role) is )?filled\b", closing, re.I):
        return None  # A changed or ambiguous deadline must not be treated as indefinite.
    instructions = fields.get("instructions", "")
    for match in CALENDAR_DATE.finditer(instructions):
        if CLOSING_PHRASE.search(instructions[max(0, match.start() - 70):match.start()]):
            dates.append(match)
    for match in dates:
        month = datetime.strptime(match[1][:3].title(), "%b").month
        year = int(match[3]) if match[3] else posted.year + (month < posted.month)
        clock = CLOCK.match(match.string[match.end():])
        cutoff = time.max
        if clock:
            if clock[3]:
                hour = int(clock[1]) % 12 + (12 if clock[3].lower() == "p" else 0)
                minute = int(clock[2] or 0)
            else:
                hour, minute = int(clock[4]), int(clock[5])
            cutoff = time(hour, minute)
        end = min(end, datetime.combine(date(year, month, int(match[2])), cutoff, PACIFIC))
    return end


def has_application(fields, address):
    instructions = fields.get("instructions", "").strip()
    if not instructions:
        return False
    # The employer can direct the reader to the email or phone printed in its separate contact block.
    contacts = fields.get("contact info", "")
    if EMAIL.search(instructions):
        return True
    if re.search(r"https?://[^\s]+", instructions, re.I) and re.search(r"\b(?:apply|application\w*|submit|résumé|resume|careers?)\b", instructions, re.I):
        return True
    if EMAIL.search(contacts) and re.search(r"\b(?:apply|submit|send|email|resume|résumé|contact)\b", instructions, re.I):
        return True
    if re.search(r"\b(?:phone|call|fax)\b", instructions, re.I) and re.search(r"\d[\d ().-]{8,}\d", instructions + " " + contacts):
        return True
    return bool(address.get("streetAddress") and re.search(r"\b(?:drop off|in person|by mail)\b", instructions, re.I))


def role_description(job, page):
    # The association publishes application contacts alongside its job facts. The
    # inline reader uses the facts and short role-specific passages only.
    facts = {key: description_text("".join(parts)) for key, parts in page.facts.items()}
    prose = description_text(job.get("description")) or ""
    contact = re.compile(r"https?://|\b(?:apply by|send (?:your|a) resum[eé]|e-?mail (?:us|your))\b|@|\b\d{3}[-. ]\d{3}[-. ]\d{4}", re.I)
    lines = [line.strip(" •\t") for line in prose.splitlines() if line.strip(" •\t") and not contact.search(line)]
    short = [line for line in lines if len(line) <= 450]
    duties = [line for line in short if re.match(
        r"(?:able to )?(?:provide|assist|support|plan|implement|supervise|develop|maintain|organize|coordinate|deliver|observe|"
        r"create|facilitate|document|collaborate|assess|communicate|engage)(?:s|ing)?\b|this position requires\b",
        line, re.I) and not line.endswith(":")][:3]
    if not duties:
        # Some employers describe the children or program in prose instead of listing duties.
        sentences = [sentence for line in lines for sentence in re.split(r"(?<=[.!?])\s+(?=[A-Z])", line)
                     if 40 <= len(sentence) <= 450 and not contact.search(sentence)]
        duties = [s for s in sentences if re.search(
            r"\b(?:assist(?:ing)? in child\s?care|work(?:ing)? with (?:children|infants|toddlers)|"
            r"provid(?:e|es|ing) .{0,65}(?:care|learning experiences) (?:to|for|and|within)|"
            r"(?:licensed|play.based|infant[- /]and[- ]toddler) (?:[\d– -]+ year )?program|"
            r"child to adult ratio|(?:centre|daycare) (?:primarily serves|is home to)|school calendar|"
            r"child-led .{0,40}curriculum|activities like a program|group settings for infants)\b",
            s, re.I)][:1]
        if not duties:
            duties = [s for s in sentences if re.search(r"\b(?:children|classrooms?|early childhood|preschool program)\b", s, re.I)
                      and not re.search(r"\b(?:visit|apply|join us|sponsorship)\b", s, re.I)][:1]
    certificates = [line for line in short if re.search(r"\b(?:certif\w*|licen[cs]e|diploma)\b", line, re.I)
                    and re.search(r"\b(?:ECEA?|early childhood|infant.{0,12}toddler)\b", line, re.I)
                    and re.search(r"\b(?:hold|current|valid|require[ds]?|preferred|must|asset)\b", line, re.I)][:3]
    eligibility = [line for line in short if re.search(
        r"\b(?:Canadian citizen\w*|permanent resident\w*|work permits?|LMIA|visa sponsorship|authori[sz]ed to work in Canada)\b",
        line, re.I)][:3]
    setting = []
    for key, label in (("type of child care", "Child care setting"), ("employment type", "Employment"),
                       ("hours per week", "Hours per week"), ("working hours", "Working hours"),
                       ("position start", "Start"), ("position ends", "End")):
        value = facts.get(key)
        if value and not contact.search(value):
            if key == "working hours" and value == facts.get("hours per week"):
                continue
            if key == "type of child care":
                value = re.sub(r"^Other:\s*", "", value, flags=re.I)
            if key == "hours per week" and not re.search(r"\d", value):
                label = "Schedule"
            setting.append(f"{label}: {value}")
    if not facts.get("working hours"):
        setting.extend(line for line in short if re.match(r"^(?:work )?schedule:\s*\S", line, re.I))
    credentials = list(certificates)
    if not credentials and facts.get("qualifications"):
        credentials.append(facts["qualifications"])
    if facts.get("years experience required"):
        credentials.append("Years of experience: " + facts["years experience required"])
    experience = facts.get("required experience")
    if experience:
        credentials.extend(part for part in experience.splitlines() if 0 < len(part) <= 350)
    pay = (facts.get("salary & benefits") or "").splitlines()
    groups = [("Role", duties), ("", setting), ("Qualifications", credentials),
              ("Pay and benefits", pay), ("Work authorization", eligibility)]
    parts = []
    for label, values in groups:
        content = "\n".join(dict.fromkeys(v for v in values if not contact.search(v)))
        if content:
            parts.append(f"{label}\n{content}" if label else content)
    if not parts:
        parts = short[:2]
    return description_text(*parts)


def opening(url, body, now):
    page = Detail()
    page.feed(body)
    page.close()
    if page.closed:
        return None
    if not page.record:
        raise ValueError("Missing ECEBC job schema")
    job = page.record
    title, employer = job["title"].strip(), job["hiringOrganization"]["name"].strip()
    if not eligible_title(title) or not employer or employer.casefold() in {"private family", "confidential"}:
        return None
    if re.search(r"\bbright\s?path\b", employer, re.I):
        return None  # This employer already supplies its complete Canadian Hirebridge feed.
    if re.search("early childhood program supervisor", title, re.I) and "42202" not in job.get("description", ""):
        return None
    address = job["jobLocation"]["address"]
    if str(address.get("addressCountry", "")).casefold().strip() not in {"canada", "ca"}:
        return None
    region = str(address.get("addressRegion") or "").casefold().replace(".", "").strip()
    bc_postal = re.fullmatch(r"V\d[ABCEGHJ-NPRSTVWXYZ]\s?\d[ABCEGHJ-NPRSTVWXYZ]\d",
                             str(address.get("postalCode") or "").strip(), re.I)
    if region not in {"bc", "british columbia"} and not (region in {"", "province wide"} and bc_postal):
        return None
    city = (address.get("addressLocality") or "").strip()
    fields = {name: " ".join(" ".join(values).split()) for name, values in page.fields.items()}
    if not {"instructions", "closing date"}.intersection(fields):
        raise ValueError("Unrecognised ECEBC application sections")
    posted = date.fromisoformat(job["datePosted"][:10])
    if not city or posted > now.astimezone(PACIFIC).date() or not has_application(fields, address):
        return None
    deadline = closing_bound(fields, job.get("validThrough"), posted)
    if deadline is None or now > deadline:
        return None
    return Opening(id=f"ecebc/job-postings/{posting_id(url)}", title=title, employer=employer,
                   url=url, locations=[(f"{city}, BC, Canada", "CA")], posted_date=posted.isoformat(),
                   valid_through=deadline.astimezone(timezone.utc).isoformat(), description=role_description(job, page))


def openings(*, read=None, pause=None, now=None):
    read = read or read_text
    pause = pause or sleep
    now = now or datetime.now(timezone.utc)
    first = True

    def fetch(url):
        nonlocal first
        if not first:
            pause(10)  # ECEBC requests a ten-second crawl delay. Every request uses this reader.
        first = False
        return read(url)

    number, url = 1, BOARD
    seen, candidates = set(), []
    while url:
        body = fetch(url)
        if body is None:
            raise ValueError("ECEBC catalogue unavailable")
        page = Index()
        page.feed(body)
        page.close()
        if not page.catalog or page.row is not None or not (page.rows or page.empty_notice):
            raise ValueError("Incomplete ECEBC catalogue")
        for link, title in page.rows:
            key = posting_id(link)
            if key in seen:
                raise ValueError("ECEBC catalogue repeated a posting")
            seen.add(key)
            if eligible_title(title):
                candidates.append(link)
        url = page.next_url
        if url:
            parts = urlsplit(url)
            number += 1
            if ((parts.scheme, parts.netloc, parts.path) != ("https", "www.ecebc.ca", "/job_postings/search")
                    or parse_qs(parts.query).get("ccm_paging_p") != [str(number)]):
                raise ValueError("Invalid ECEBC pagination")
        elif any(p > number for p in page.page_links):
            raise ValueError("Missing next ECEBC catalogue page")
    for link in candidates:
        body = fetch(link)
        if body is not None:
            job = opening(link, body, now)
            if job:
                yield job


FEEDS = (Feed(id="ecebc-careers", name="Early Childhood Educators of BC", url=BOARD, field="ece", load=openings),)
