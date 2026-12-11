"""Read IRCC's complete field lookup and resolve its exact CIP Canada 2021 classes."""
from __future__ import annotations

from collections import Counter, defaultdict
import csv
from datetime import date, datetime
import hashlib
from html.parser import HTMLParser
import json
from pathlib import Path
import re

from common.contract import PROCESSED, geo
from common.fetch import fetch, meta_for
from common.statcan import LICENCE
from study.dli import PUBLISHER, parse_source_date
from study.source_receipts import source_input

SOURCE_ID = "ircc-pgwp-fields"
CIP_ID = "statcan-cip-2021"
URL = ("https://www.canada.ca/en/immigration-refugees-citizenship/services/"
       "study-canada/work/after-graduation/eligibility/field-of-study.html")
CIP_INDEX = "https://www.statcan.gc.ca/en/subjects/standard/cip/2021/index"
CIP_URL = "https://www.statcan.gc.ca/en/statistical-programs/document/cip-cpe-2021-structure-v1-eng.csv"
CIP_TITLE = "Classification of Instructional Programs (CIP) Canada 2021 Version 1.0"
CIP_COUNTS = {"Series": 50, "Subseries": 454, "Class": 2119}
HEADINGS = ["Category", "CIP Code", "CIP Title", "Study permit eligibility", "PGWP eligibility"]
CLASS = re.compile(r"[0-9]{2}\.[0-9]{4}")
WINDOW = re.compile(r"(Before|After) ([A-Z][a-z]+ [0-9]{1,2}, [0-9]{4})")
INVENTORY = Path(__file__).with_name("fixtures") / "field-memberships.json"


class FieldTable(HTMLParser):
    """Only the publisher's lookup table is data. Keep visible paragraph and list boundaries."""

    def __init__(self):
        super().__init__()
        self.active = False
        self.complete = False
        self.section = None
        self.row = None
        self.cell = None
        self.header = None
        self.rows = []

    def handle_starttag(self, tag, attrs):
        if tag == "table" and dict(attrs).get("id") == "cip-codes":
            if self.active or self.complete:
                raise ValueError("Duplicate IRCC CIP table")
            self.active = True
            return
        if not self.active:
            return
        if tag == "table":
            raise ValueError("Unexpected nested IRCC CIP table")
        if tag in ("thead", "tbody"):
            if self.section or (tag == "tbody" and self.header != HEADINGS):
                raise ValueError("Missing or changed IRCC CIP headings")
            self.section = tag
        elif tag == "tr":
            if not self.section or self.row is not None:
                raise ValueError("Malformed IRCC CIP row")
            self.row = []
        elif tag in ("td", "th"):
            if (self.row is None or self.cell is not None
                    or tag != ("th" if self.section == "thead" else "td")):
                raise ValueError("Malformed IRCC CIP cell")
            self.cell = []
        elif self.cell is not None and tag in ("p", "li", "br", "div"):
            self.cell.append("\n")

    def handle_data(self, data):
        if self.cell is not None:
            self.cell.append(re.sub(r"\s+", " ", data))

    def handle_endtag(self, tag):
        if not self.active:
            return
        if tag in ("p", "li", "div") and self.cell is not None:
            self.cell.append("\n")
        elif tag in ("td", "th"):
            if self.cell is None or self.row is None:
                raise ValueError("Malformed IRCC CIP cell")
            lines = (" ".join(part.split()) for part in "".join(self.cell).splitlines())
            self.row.append("\n".join(line for line in lines if line))
            self.cell = None
        elif tag == "tr":
            if self.cell is not None or not self.row or len(self.row) != len(HEADINGS) or not all(self.row):
                raise ValueError("Incomplete IRCC CIP row")
            if self.section == "thead":
                if self.header is not None or self.row != HEADINGS:
                    raise ValueError("Unexpected IRCC CIP headings")
                self.header = self.row
            else:
                if not CLASS.fullmatch(self.row[1]):
                    raise ValueError(f"Invalid six-digit IRCC CIP code {self.row[1]!r}")
                self.rows.append(self.row)
            self.row = None
        elif tag in ("thead", "tbody"):
            if self.row is not None or self.section != tag:
                raise ValueError("Incomplete IRCC CIP table section")
            self.section = None
        elif tag == "table":
            if self.section or self.row is not None or not self.rows:
                raise ValueError("Incomplete IRCC CIP table")
            self.active = False
            self.complete = True


def date_windows(text: str, application: str) -> list[dict] | None:
    lines = text.splitlines()
    introduction = f"Your program is eligible if you submitted your {application} application"
    if len(lines) < 2 or lines[0] != introduction:
        return None
    windows = []
    for line in lines[1:]:
        match = WINDOW.fullmatch(line)
        if not match:
            return None
        try:
            date = datetime.strptime(match[2], "%B %d, %Y").date().isoformat()
        except ValueError:
            return None
        windows.append({"relation": match[1].lower(), "date": date})
    return windows


def memberships(rows) -> set[tuple[str, str]]:
    pairs = set()
    for row in rows:
        pair = row["category"], row["cip"]
        if not pair[0] or not CLASS.fullmatch(pair[1]) or pair in pairs:
            raise ValueError(f"Invalid or duplicate IRCC category/CIP membership {pair}")
        pairs.add(pair)
    if not pairs:
        raise ValueError("Empty IRCC field inventory")
    return pairs


def membership_digest(pairs) -> str:
    text = json.dumps(sorted(pairs), ensure_ascii=False, separators=(",", ":"))
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def reviewed_inventory():
    reviewed = json.loads(INVENTORY.read_text(encoding="utf-8"))
    edition = date.fromisoformat(reviewed["sourceUpdated"]).isoformat()
    if reviewed["url"] != URL or date.fromisoformat(reviewed["verifiedOn"]).isoformat() < edition:
        raise ValueError("Invalid reviewed IRCC field inventory provenance")
    pairs = memberships({"category": category, "cip": code} for category, codes in reviewed["categories"].items()
                        for code in codes)
    return edition, pairs


def previous_snapshot():
    previous = PROCESSED / "study/pgwp-fields.json"
    return json.loads(previous.read_text(encoding="utf-8")) if previous.is_file() else None


def verify_inventory(edition: str, rows, previous=None) -> str:
    """An independently reviewed complete edition or a superset of the validated previous edition."""
    reviewed_date, reviewed = reviewed_inventory()
    previous_date = None
    if previous is not None:
        if previous["sourceId"] != SOURCE_ID:
            raise ValueError("Unexpected source for the prior IRCC field inventory")
        previous_date = date.fromisoformat(previous["sourceUpdated"]).isoformat()
    floor = reviewed
    if edition > reviewed_date and previous_date and previous_date >= reviewed_date:
        prior = memberships(previous["rows"])
        if previous_date == reviewed_date:
            valid = prior == reviewed
        else:
            valid = reviewed <= prior and previous.get("membershipSha256") == membership_digest(prior)
        if not valid:
            raise ValueError("The prior IRCC category/CIP inventory cannot be verified")
        floor = prior
    with source_input(SOURCE_ID, URL, "The official IRCC field table could not be reconciled with the reviewed memberships."):
        current = memberships(rows)
        if edition < reviewed_date or (previous_date and edition < previous_date):
            raise ValueError("IRCC field edition predates the verified inventory")
        # A later human-reviewed baseline can document removals or reclassifications.
        if edition == reviewed_date and current != reviewed:
            raise ValueError("IRCC category/CIP memberships differ from the reviewed edition")
        if missing := floor - current:
            raise ValueError(f"IRCC omitted {len(missing)} verified category/CIP memberships, including "
                             f"{sorted(missing)[:3]}. Review the complete new edition in {INVENTORY.name}.")
    return membership_digest(current)


def parse_page(html: str) -> tuple[str, list[dict]]:
    with source_input(SOURCE_ID, URL, "The IRCC field table or its modification date could not be verified."):
        updated = parse_source_date(html)
        table = FieldTable()
        table.feed(html)
        table.close()
        if not table.complete:
            raise ValueError("Missing or truncated IRCC CIP table")
        rows = [{"category": category, "cip": cip, "title": title,
                 "studyPermitEligibility": study, "pgwpEligibility": pgwp,
                 "studyPermitWindows": date_windows(study, "study permit"), "pgwpWindows": date_windows(pgwp, "PGWP")}
                for category, cip, title, study, pgwp in table.rows]
    verify_inventory(updated, rows, previous_snapshot())
    return updated, rows


def parse_structure(lines) -> tuple[dict, Counter]:
    nodes = {}
    counts = Counter()
    formats = {"Series": r"[0-9]{2}\.", "Subseries": r"[0-9]{2}\.[0-9]{2}", "Class": CLASS.pattern}
    for row in csv.DictReader(lines):
        level, code, parent, title = (row[k] for k in ("Hierarchical structure", "Code", "Parent", "Class title"))
        if level not in formats or not re.fullmatch(formats[level], code) or not title:
            raise ValueError(f"Invalid CIP structure row {code!r}")
        code, parent = code.rstrip("."), parent.rstrip(".")
        if code in nodes:
            raise ValueError(f"Duplicate CIP node {code}")
        nodes[code] = (level, parent, title)
        counts[level] += 1
    hierarchy = {}
    for code, (level, parent, _) in nodes.items():
        if level == "Series":
            if parent:
                raise ValueError(f"Unexpected parent for CIP series {code}")
            continue
        expected = "Subseries" if level == "Class" else "Series"
        if parent not in nodes or nodes[parent][0] != expected or not code.startswith(parent):
            raise ValueError(f"Missing or conflicting published CIP parent for {code}")
        if level == "Class":
            series = nodes[parent][1]
            if series not in nodes or nodes[series][0] != "Series":
                raise ValueError(f"Missing published CIP series for {code}")
            hierarchy[code] = {"series": {"code": series, "title": nodes[series][2]},
                               "subseries": {"code": parent, "title": nodes[parent][2]}}
    return hierarchy, counts


def cip_source(source_id: str, title: str, path, transformations: list[str]) -> dict:
    """The publisher's index dates the release and links both versioned CSVs."""
    with source_input(source_id, CIP_INDEX, "The CIP classification release and its published download link could not be verified."):
        page = fetch(CIP_INDEX).read_text(encoding="utf-8-sig")
        meta = meta_for(path)
        release = re.search(r"Release date:</strong>\s*([A-Z][a-z]+ [0-9]{1,2}, [0-9]{4})", page)
        if not release or f'href="{meta["url"].removeprefix("https://www.statcan.gc.ca")}"' not in page:
            raise ValueError(f"Unable to verify the CIP release and official file link for {source_id}")
        release_date = datetime.strptime(release[1], "%B %d, %Y").date().isoformat()
        retrieved = meta["retrievedAt"]
    return {"id": source_id, "title": title, "publisher": "Statistics Canada",
            "url": CIP_INDEX, "downloadUrl": meta["url"], "retrievedAt": retrieved,
            "releaseDate": release_date,
            "referencePeriod": "CIP Canada 2021 Version 1.0", "licence": LICENCE, "status": "ok",
            "attribution": f"Source: Statistics Canada, {title}.",
            "transformations": transformations}


def classify_rows(raw_rows: list[dict], hierarchy: dict) -> tuple[list[dict], dict]:
    categories = defaultdict(set)
    rows = []
    for row in raw_rows:
        code = row["cip"]
        rows.append({**row, **hierarchy.get(code, {"series": None, "subseries": None})})
        categories[code].add(row["category"])
    unknown = sorted(categories.keys() - hierarchy.keys())
    report = {"sourceRows": len(rows), "uniqueCodes": len(categories),
              "classifiedCodes": len(categories) - len(unknown), "unclassifiedCodes": unknown,
              "multipleCategories": {code: sorted(names) for code, names in sorted(categories.items()) if len(names) > 1},
              "rowsByCategory": dict(sorted(Counter(r["category"] for r in rows).items()))}
    return rows, report


def build() -> tuple[dict, list[dict], dict]:
    with source_input(SOURCE_ID, URL, "The IRCC field table could not be read."):
        path = fetch(URL, max_age_days=7)
        html = path.read_text(encoding="utf-8-sig")
        retrieved = meta_for(path)["retrievedAt"]
    updated, raw_rows = parse_page(html)
    with source_input(CIP_ID, CIP_INDEX, "The official CIP Canada 2021 structure could not be read and verified."):
        structure = fetch(CIP_URL)
        with structure.open(encoding="utf-8-sig", newline="") as source:
            hierarchy, counts = parse_structure(source)
        if counts != CIP_COUNTS:
            raise ValueError(f"Incomplete CIP Canada 2021 Version 1.0 classification: {dict(counts)}")
    rows, report = classify_rows(raw_rows, hierarchy)
    meta = {"sourceId": SOURCE_ID, "classificationSourceId": CIP_ID, "sourceUpdated": updated, "period": updated,
            "membershipSha256": membership_digest(memberships(rows)),
            "geo": geo("country", "11124", "Canada"), "retrievedAt": retrieved}
    sources = [
        {"id": SOURCE_ID, "title": "Post-graduation work permit — Field of study requirement", "publisher": PUBLISHER,
         "url": URL, "releaseDate": updated, "referencePeriod": updated, "retrievedAt": meta["retrievedAt"],
         "licence": "Government of Canada website terms and conditions", "status": "ok",
         "transformations": ["Read each published row with its category, six-digit code, title and both application "
                             "conditions. Preserve duplicate category memberships and parse explicit Before/After dates."]},
        cip_source(CIP_ID, CIP_TITLE, structure,
                   ["Look up each exact IRCC class and follow its published subseries and series parents. "
                    "Retain IRCC rows with unverified codes and report them separately."]),
    ]
    bundle = {**meta, "rows": rows}
    return bundle, sources, {**meta, **report}
