"""Read current study-permit fees, proof-of-funds amounts and the work-hours rule from IRCC."""
from datetime import date, datetime, timedelta
from decimal import Decimal
from html.parser import HTMLParser
import json
import re
from urllib.parse import urljoin, urlsplit

from common.fetch import fetch, meta_for
from study.dli import PUBLISHER, parse_source_date
from study.policy import RECORDS
from study.source_receipts import source_input

FEE_ID = "ircc-study-policy-fees"
FUNDS_ID = "ircc-study-policy-funds"
WORK_ID = "ircc-study-policy-work"
BIOMETRICS_ID = "ircc-study-biometrics"
QUEBEC_ID = "ircc-study-quebec-referral"
FUNDS_REGION = "All provinces and territories except Quebec"
LICENCE = "Government of Canada website terms and conditions"


def normalized(parts):
    return " ".join(" ".join(parts).split())


class ApplicantPage(HTMLParser):
    """Read visible text, original links and fee tables in their enclosing details element."""
    def __init__(self, html):
        super().__init__()
        self.words = []
        self.links = []
        self.tables = []
        self.details = []
        self.summary = self.table = self.row = self.cell = None
        self.skip = 0
        self.feed(html)
        if self.table is not None or self.row is not None:
            raise ValueError("Incomplete IRCC table")

    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style", "noscript"):
            self.skip += 1
        if self.skip:
            return
        if tag == "details":
            self.details.append({"summary": [], "text": []})
        elif tag == "summary" and self.details:
            self.summary = self.details[-1]["summary"]
        elif tag == "table":
            if self.table is not None:
                raise ValueError("Nested IRCC fee table")
            self.table = {"details": self.details[-1] if self.details else None, "rows": []}
        elif tag == "tr" and self.table is not None:
            self.row = []
        elif tag in ("td", "th") and self.row is not None:
            self.cell = []
        elif tag == "a" and dict(attrs).get("href"):
            self.links.append(dict(attrs)["href"])

    def handle_data(self, text):
        if self.skip:
            return
        self.words.append(text)
        if self.details:
            self.details[-1]["text"].append(text)
        if self.summary is not None:
            self.summary.append(text)
        if self.cell is not None:
            self.cell.append(text)

    def handle_endtag(self, tag):
        if tag in ("script", "style", "noscript"):
            self.skip -= 1
            return
        if self.skip:
            return
        if tag == "details" and self.details:
            self.details.pop()
        elif tag == "summary":
            self.summary = None
        elif tag in ("td", "th") and self.cell is not None:
            self.row.append(normalized(self.cell))
            self.cell = None
        elif tag == "tr" and self.row is not None:
            self.table["rows"].append(self.row)
            self.row = None
        elif tag == "table" and self.table is not None:
            self.tables.append(self.table)
            self.table = None


def unique_link(page, base, hostname, path):
    matches = {urljoin(base, href) for href in page.links
               if urlsplit(urljoin(base, href)).hostname == hostname
               and urlsplit(urljoin(base, href)).path.endswith(path)
               and urlsplit(urljoin(base, href)).scheme == "https"}
    if len(matches) != 1:
        raise ValueError(f"Missing or conflicting official link for {path}")
    return matches.pop()


def parse_fees(page):
    labels = {"Study permit (including extensions) – per person": "permitFee",
              "Biometrics – per individual": "biometricsIndividual",
              "Biometrics – per family of 2 or more eligible people": "biometricsFamily"}
    result = {}
    for table in page.tables:
        if not table["rows"] or table["rows"][0] != ["Fees", "$CAN"]:
            continue
        for row in table["rows"][1:]:
            for label, key in labels.items():
                if not row or not row[0].startswith(label):
                    continue
                if key == "biometricsFamily":
                    if not all(t in row[0] for t in ("applying at the same time", "spouse", "common-law partner",
                                                      "dependent children")):
                        raise ValueError("IRCC biometric family eligibility changed")
                elif row[0] != label:
                    raise ValueError(f"IRCC fee eligibility changed for {label}")
                if key in result or len(row) != 2 or not re.fullmatch(r"\d+(?:,\d{3})*\.\d{2}", row[1]):
                    raise ValueError(f"Invalid IRCC fee for {label}")
                amount = Decimal(row[1].replace(",", ""))
                result[key] = int(amount) if amount == int(amount) else float(amount)
    if set(result) != set(labels.values()):
        raise ValueError("Study-permit or biometric fee missing from IRCC fee tables")
    return result


def parse_funds(page, as_of):
    schedules = []
    pattern = r"([A-Z][a-z]+ \d{1,2}, \d{4})"
    body = normalized(page.words)
    if "family members who come with you" not in body or "without working in Canada" not in body:
        raise ValueError("IRCC changed the proof-of-funds population or work-income rules")
    for table in page.tables:
        context = table["details"]
        if not context or FUNDS_REGION not in normalized(context["text"]):
            continue
        summary = normalized(context["summary"])
        current = re.fullmatch("If you apply on or after " + pattern, summary)
        between = re.fullmatch("If you apply between " + pattern + ",? and " + pattern + r" \(inclusively\)", summary)
        if not current and not between:
            continue
        dates = [datetime.strptime(s, "%B %d, %Y").date() for s in (current or between).groups()]
        if dates[0] <= as_of and (len(dates) == 1 or as_of <= dates[1]):
            schedules.append((dates[0], table["rows"]))
    if len(schedules) != 1:
        raise ValueError("IRCC has no unique applicable outside-Quebec living-expense table")
    effective, rows = schedules[0]
    header = ["Number of family members (including the applicant)",
              "Amount required per year (excluding tuition and transportation costs) (in CAN$)"]
    sizes = [str(n) for n in range(1, 8)] + ["If more than 7 people, each additional family member"]
    if not rows or rows[0] != header or [r[0] for r in rows[1:]] != sizes:
        raise ValueError("IRCC family-size rows or annual living-expense scope changed")
    amounts = []
    for row in rows[1:]:
        if len(row) != 2 or not re.fullmatch(r"\$\d{1,3}(?:,\d{3})*", row[1]):
            raise ValueError(f"Invalid IRCC living-expense amount {row}")
        amounts.append(int(row[1][1:].replace(",", "")))
    return {"familyMinimums": amounts[:7], "additionalPerson": amounts[7], "effectiveFrom": effective.isoformat(),
            "fundsRegion": FUNDS_REGION}


def parse_work_hours(page):
    text = normalized(page.words)
    match = re.search(r"During regular school terms or semesters You can work up to (\d+) hours per week", text)
    if (not match or "eligibility requirements" not in text or "During scheduled breaks in the school year" not in text
            or "work unlimited hours off campus" not in text):
        raise ValueError("IRCC work-hours rule or its scheduled-break conditions changed")
    return int(match[1])


def policy_reference(source, html, path, due, today):
    with source_input(source["id"], source["url"], "The official applicant guidance date or retrieval receipt could not be verified."):
        updated = parse_source_date(html)
        retrieved = meta_for(path)["retrievedAt"]
    review = updated != source["modified"] or today >= due
    return {"sourceId": source["id"], "url": source["url"], "sourceUpdated": updated,
            "retrievedAt": retrieved, "status": "partial" if review else "ok",
            "needsReview": review, "reviewDue": due.isoformat()}


def build():
    rules = json.loads(RECORDS.read_text(encoding="utf-8"))
    due = date.fromisoformat(rules["reviewedOn"]) + timedelta(days=90)
    today = date.today()
    sources = {s["id"]: s for s in rules["sources"]}
    refs, pages = {}, {}
    for key, source_id in (("fees", FEE_ID), ("funds", FUNDS_ID), ("work", WORK_ID)):
        source = sources[source_id]
        with source_input(source_id, source["url"], "The official applicant guidance or its modification date could not be verified."):
            path = fetch(source["url"], max_age_days=7)
            html = path.read_text(encoding="utf-8-sig")
            pages[key] = ApplicantPage(html)
        refs[key] = policy_reference(source, html, path, due, today)
    with source_input(FEE_ID, refs["fees"]["url"], "The permit or biometrics fee schedule and its official referral could not be verified."):
        amounts = parse_fees(pages["fees"])
        biometric = unique_link(pages["fees"], refs["fees"]["url"], "www.canada.ca", "/biometrics/need-biometrics.html")
    with source_input(FUNDS_ID, refs["funds"]["url"], "The applicable IRCC living-expense schedule and family-size amounts could not be verified."):
        amounts.update(parse_funds(pages["funds"], today))
    with source_input(WORK_ID, refs["work"]["url"], "The IRCC work-hours guidance for regular terms and scheduled breaks could not be verified."):
        amounts["workHours"] = parse_work_hours(pages["work"])
    with source_input(BIOMETRICS_ID, biometric, "The IRCC biometrics requirements page or its modification date could not be verified."):
        path = fetch(biometric, max_age_days=7)
        html = path.read_text(encoding="utf-8-sig")
        if "Find out if you need to give biometrics" not in normalized(ApplicantPage(html).words):
            raise ValueError("IRCC biometric eligibility page changed")
        refs["biometrics"] = {"sourceId": BIOMETRICS_ID, "url": biometric, "sourceUpdated": parse_source_date(html),
                              "retrievedAt": meta_for(path)["retrievedAt"], "status": "ok"}
    with source_input(QUEBEC_ID, refs["funds"]["url"], "The IRCC referral to Quebec's financial requirements could not be verified."):
        quebec = unique_link(pages["funds"], refs["funds"]["url"], "www.quebec.ca", "/required-conditions/costs-studies")
    refs["quebec"] = {"sourceId": QUEBEC_ID, "url": quebec, "sourceUpdated": None, "retrievedAt": None,
                      "status": "partial", "referralUrl": refs["funds"]["url"],
                      "referralUpdated": refs["funds"]["sourceUpdated"], "referralRetrievedAt": refs["funds"]["retrievedAt"]}
    # The dated referral is the retrieved source. No MIFI amount or retrieval date is inferred.
    records = [
        {"id": BIOMETRICS_ID, "title": "Find out if you need to give biometrics", "publisher": PUBLISHER,
         "url": biometric, "licence": LICENCE, "releaseDate": refs["biometrics"]["sourceUpdated"],
         "retrievedAt": refs["biometrics"]["retrievedAt"], "status": "ok",
         "notes": ["Personal biometric requirements and fee exemptions depend on the applicant."]},
        {"id": QUEBEC_ID, "title": "Quebec financial requirements — IRCC referral to MIFI", "publisher": PUBLISHER,
         "url": refs["funds"]["url"], "licence": LICENCE, "releaseDate": refs["funds"]["sourceUpdated"],
         "retrievedAt": refs["funds"]["retrievedAt"], "status": "partial",
         "referral": {"label": "Quebec financial requirements (MIFI)", "url": quebec},
         "notes": ["The release and retrieval dates refer to the IRCC page that links to Quebec. "
                   "On December 10, 2026 the MIFI page returned HTTP 405. Its numerical thresholds "
                   "and revision date were unavailable."]},
    ]
    return {**amounts, "sources": refs}, records
