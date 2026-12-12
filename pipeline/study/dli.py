"""Read the current IRCC DLI directory and the institution-type workbook."""
from __future__ import annotations

import json
import re
from collections import Counter
from datetime import date, datetime
from html.parser import HTMLParser
from urllib.parse import urljoin, urlsplit

from openpyxl import load_workbook

from common.fetch import fetch, meta_for
from immigration.common_i import PROV_NAME
from study.source_receipts import source_input

DLI_URL = ("https://www.canada.ca/en/immigration-refugees-citizenship/services/"
           "study-canada/study-permit/prepare/designated-learning-institutions-list.html")
PACKAGE_ID = "90115b00-f9b8-49e8-afa3-b4cff8facaee"
PACKAGE_API = "https://open.canada.ca/data/api/action/package_show"
PACKAGE_URL = f"https://open.canada.ca/data/en/dataset/{PACKAGE_ID}"
TYPE_ID = "ircc-dli-institution-types"
PUBLISHER = "Immigration, Refugees and Citizenship Canada (IRCC)"
PROVINCES = {name: postal for postal, name in PROV_NAME.items()}
ALL_TABLE = "dli-table-template-all"
PGWP_TABLE = "dli-table-pgwp"


def inventory_row(*fields: str) -> tuple[str, ...]:
    return tuple(" ".join(field.split()) for field in fields)


def official_url(relative: str, base: str) -> str:
    url = urljoin(base, relative)
    parts = urlsplit(url)
    if not relative.strip() or parts.scheme != "https" or (
        parts.hostname != "canada.ca" and not (parts.hostname or "").endswith(".canada.ca")
    ):
        raise ValueError(f"IRCC published an unexpected URL: {relative!r}")
    return url


class DirectoryPage(HTMLParser):
    """Read WET table declarations, the two date formats and the HTML row inventory."""

    def __init__(self):
        super().__init__()
        self.dates = set()
        self.date_tag = None
        self.date_parts = []
        self.tables = {}
        self.filters = []
        self.noscript = False
        self.cells = []
        self.cell = None
        self.inventory_table = False
        self.inventory_closed = False
        self.inventory = Counter()

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "gcds-date-modified" or (tag == "time" and attrs.get("property") == "dateModified"):
            self.date_tag = tag
            self.date_parts = []
            if attrs.get("datetime"):
                self.dates.add(date.fromisoformat(attrs["datetime"]).isoformat())
        table = attrs.get("id")
        if tag == "table" and table in (ALL_TABLE, PGWP_TABLE):
            if table in self.tables:
                raise ValueError(f"Duplicate DLI table {table}")
            self.tables[table] = json.loads(attrs["data-wb-tables"])
        flow = attrs.get("data-wb-fieldflow", "")
        if f"#{PGWP_TABLE}" in flow and '"default"' in flow:
            self.filters.extend(json.loads(flow)["default"])
        if tag == "noscript":
            self.noscript = True
        if self.noscript and tag == "tr":
            self.cells = []
        if self.noscript and tag in ("th", "td"):
            self.cell = []

    def handle_data(self, data):
        if self.date_tag:
            self.date_parts.append(data)
        if self.cell is not None:
            self.cell.append(data)

    def handle_endtag(self, tag):
        if tag == self.date_tag:
            value = "".join(self.date_parts).strip()
            if re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
                self.dates.add(date.fromisoformat(value).isoformat())
            self.date_tag = None
        if tag in ("th", "td") and self.cell is not None:
            self.cells.append("".join(self.cell).strip())
            self.cell = None
        if tag == "tr" and self.noscript:
            if self.cells[:5] == ["Province", "Institution", "DLI #", "City", "Campus"]:
                self.inventory_table = True
            elif self.inventory_table:
                if len(self.cells) != 8 or not re.fullmatch(r"O\d+", self.cells[2]):
                    raise ValueError("Malformed row in the independent HTML campus inventory")
                province, name, number, city, campus, _, program, ownership = self.cells
                # The accessibility span following the Details link names the institution.
                indicator = "Details" if program.startswith("Details") else program
                self.inventory[inventory_row(province, name, number, city, campus, indicator, ownership)] += 1
        if tag == "table" and self.inventory_table:
            self.inventory_closed = True
            self.inventory_table = False
        if tag == "noscript":
            self.noscript = False

    def source_date(self):
        if len(self.dates) != 1:
            raise ValueError("DLI page has a missing or conflicting Date modified")
        return next(iter(self.dates))


def parse_source_date(html: str) -> str:
    page = DirectoryPage()
    page.feed(html)
    return page.source_date()


def parse_page(html: str) -> tuple[str, str, Counter]:
    page = DirectoryPage()
    page.feed(html)
    if set(page.tables) != {ALL_TABLE, PGWP_TABLE}:
        raise ValueError("DLI page is missing the all-school or PGWP table")
    full, pgwp = page.tables[ALL_TABLE], page.tables[PGWP_TABLE]
    urls = {official_url(t["ajaxSource"], DLI_URL) for t in (full, pgwp)}
    if len(urls) != 1:
        raise ValueError("IRCC DLI tab sources differ")
    required = {"Province", "Institution", "DLI #", "City", "Campus", "Public/Private"}
    if not required.issubset(c["data"] for c in full["columns"]):
        raise ValueError("IRCC all-school columns changed")
    displayed = [c["data"] for c in pgwp["columns"]]
    filters = [f for f in page.filters if f["action"] == "tblfilter" and f["source"] == f"#{PGWP_TABLE}"]
    if (len(filters) != 1 or not filters[0].get("regex") or filters[0]["value"] not in ("(Details|Yes)", "(Yes|Details)")
            or displayed[filters[0]["column"]] != "HTML"):
        raise ValueError("IRCC PGWP tab filter changed")
    if not page.inventory or not page.inventory_closed:
        raise ValueError("Missing or incomplete independent HTML campus inventory")
    return page.source_date(), urls.pop(), page.inventory


class ProgramCell(HTMLParser):
    """Retain visible cell text and its link, including plain Yes or No."""

    def __init__(self):
        super().__init__()
        self.programs = []
        self.parts = []
        self.url = None
        self.hidden = 0

    def flush(self):
        value = " ".join("".join(self.parts).split())
        if value:
            self.programs.append({"text": value, "url": self.url})
        self.parts = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "span" and (self.hidden or "wb-inv" in attrs.get("class", "").split()):
            self.hidden += 1
        if tag == "a" and not self.hidden:
            self.flush()
            self.url = official_url(attrs["href"], DLI_URL)

    def handle_data(self, data):
        if not self.hidden:
            self.parts.append(data)

    def handle_endtag(self, tag):
        if tag == "span" and self.hidden:
            self.hidden -= 1
        if tag == "a" and not self.hidden:
            self.flush()
            self.url = None


def pgwp_listed(programs: list[dict]) -> bool:
    # IRCC also uses "Details" to link to Quebec's notice of ineligibility.
    return any(p["text"] == "Yes" or (
        p["text"] == "Details" and p["url"]
        and not urlsplit(p["url"]).path.endswith("/quebec-details-ineligible-2023.html")
    ) for p in programs)


def parse_rows(payload: dict, html_inventory: Counter) -> list[dict]:
    if not isinstance(payload, dict) or not isinstance(payload.get("data"), list) or not payload["data"]:
        raise ValueError("IRCC DLI source has no campus rows")
    if not html_inventory:
        raise ValueError("Missing independent HTML campus inventory")
    result = []
    inventory = Counter()
    for index, row in enumerate(payload["data"], 1):
        try:
            number, name, province, ownership, indicator = (
                row[key].strip() for key in ("DLI #", "Institution", "Province", "Public/Private", "PGWP"))
            city, campus = (row[key].strip() for key in ("City", "Campus"))
            programs = ProgramCell()
            programs.feed(row["HTML"])
            programs.close()
            programs.flush()
            visible = " ".join(p["text"] for p in programs.programs)
            positive_label = bool(re.search(r"Details|Yes", visible))
            if (not re.fullmatch(r"O\d+", number) or not name or province not in PROVINCES
                    or ownership not in ("Private institution", "Public institution")
                    or indicator not in ("Yes", "Details", "No") or not visible or indicator not in visible
                    or positive_label != (indicator != "No")
                    or (indicator == "Details" and not any(p["url"] for p in programs.programs))):
                raise ValueError("unexpected number, institution, province, ownership or PGWP cell")
        except (AttributeError, KeyError, TypeError, ValueError) as error:
            raise ValueError(f"Invalid IRCC DLI row {index}: {error}") from error
        inventory[inventory_row(province, name, number, city, campus, indicator, ownership)] += 1
        result.append({"dliNumber": number, "name": name, "province": PROVINCES[province],
                       "city": city, "campus": campus, "publicPrivate": ownership,
                       "pgwpListed": pgwp_listed(programs.programs), "pgwpPrograms": programs.programs})
    if inventory != html_inventory:
        raise ValueError("IRCC DLI JSON and HTML campus inventories disagree")
    if not any(r["city"] for r in result):
        raise ValueError("IRCC directory contains no campus cities")
    return result


@source_input("ircc-dli", DLI_URL, "The IRCC directory and its campus rows could not be read and reconciled.")
def read_directory(max_age_days: float | None = None) -> tuple[str, str, list[dict], str]:
    page = fetch(DLI_URL, max_age_days=max_age_days)
    updated, url, inventory = parse_page(page.read_text(encoding="utf-8"))
    data = fetch(url, max_age_days=max_age_days)
    rows = parse_rows(json.loads(data.read_text(encoding="utf-8-sig")), inventory)
    return updated, meta_for(data)["retrievedAt"], rows, url


def select_resource(package: dict, kind: str) -> dict:
    """Current English file identified by its CKAN dimensions, independent of filename."""
    label = {
        "institution": "dli name, institution type",
        "administrative": "dli name, public/private",
        "province": "study permit holders by province/territory, study level",
    }[kind]
    matches = []
    for resource in package["resources"]:
        title = " ".join(resource["name"].casefold().split())
        if (resource["format"].upper() == "XLSX" and "en" in resource["language"]
                and "archived" not in title and label in title
                and (kind == "province" or "post-secondary by p/t of designated learning institution," in title)):
            matches.append(resource)
    if len(matches) != 1:
        raise ValueError(f"Expected one current English {kind} workbook in IRCC metadata, found {len(matches)}")
    return matches[0]


def workbook_period(title: str) -> tuple[str, str]:
    match = re.search(r"([A-Za-z]+ \d{4})\s*[-–]\s*([A-Za-z]+ \d{4})\s*$", title)
    if not match:
        raise ValueError(f"Missing month range in IRCC workbook title: {title}")
    start, end = (datetime.strptime(s, "%B %Y").strftime("%Y-%m") for s in match.groups())
    if end < start:
        raise ValueError("IRCC workbook has a reversed date range")
    return start, end


def parse_type_sheet(rows) -> tuple[list[tuple], str, str, str]:
    """The XLSX labels groups *after* their detail rows. National marginal tables repeat them."""
    title = next(rows)[0]
    first, last = workbook_period(title)
    if "Institution Type" not in title or "Province/Territory, Institution Type" not in next(rows)[0]:
        raise ValueError("IRCC institution-type workbook dimensions changed")
    next(rows)  # quarter headings
    next(rows)  # month headings
    pending_names, typed, result = [], [], []
    read_total = False
    source_date = None
    for province, label, name in rows:
        if read_total:
            if isinstance(province, str) and province.startswith("Source: IRCC,"):
                source_date = datetime.strptime(province.split(",", 1)[1].strip(), "%B %d, %Y").date()
            continue
        if name and not (province or label):
            pending_names.append(name.strip())
        elif label and not (province or name) and pending_names:
            typed.extend((n, label.strip()) for n in pending_names)
            pending_names = []
        elif province and province.endswith(" Total") and not (label or name or pending_names) and typed:
            area = province.removesuffix(" Total")
            postal = PROVINCES.get(area)
            if not postal and area != "Not Stated":
                raise ValueError(f"Unknown workbook province: {area}")
            result.extend((postal, n, t) for n, t in typed)
            typed = []
        elif province == "Total" and not (label or name or typed or pending_names):
            read_total = True
        elif any((province, label, name)):
            raise ValueError(f"Unexpected IRCC institution-type grouping: {(province, label, name)}")
    if not read_total or not result or not source_date or source_date.strftime("%Y-%m") != last:
        raise ValueError("Incomplete IRCC institution-type table or inconsistent source period")
    return result, first, last, source_date.isoformat()


@source_input(TYPE_ID, PACKAGE_URL, "The IRCC institution-type workbook or its catalogue metadata could not be verified.")
def read_types() -> tuple[list[tuple], dict]:
    metadata = fetch(PACKAGE_API, params={"id": PACKAGE_ID})
    response = json.loads(metadata.read_text(encoding="utf-8"))
    if not response["success"] or response["result"]["id"] != PACKAGE_ID:
        raise ValueError("Unexpected IRCC study-permit package")
    package = response["result"]
    resource = select_resource(package, "institution")
    url = official_url(resource["url"], PACKAGE_URL)
    path = fetch(url)
    workbook = load_workbook(path, read_only=True, data_only=True)
    try:
        records, first, last, source_date = parse_type_sheet(
            workbook.active.iter_rows(min_col=1, max_col=3, values_only=True))
    finally:
        workbook.close()
    source = {"id": TYPE_ID, "title": resource["name"], "publisher": PUBLISHER,
              "tableId": resource["id"], "url": PACKAGE_URL, "downloadUrl": url,
              "releaseDate": package["metadata_modified"][:10], "datasetModified": package["metadata_modified"],
              "referencePeriod": f"{first} to {last}", "latestMonth": last, "sourceDate": source_date,
              "retrievedAt": meta_for(path)["retrievedAt"], "licence": package["license_title"],
              "attribution": "Contains information licensed under the Open Government Licence – Canada. Source: IRCC.",
              "transformations": ["Read institution labels in the provincial detail blocks. Match a unique "
                                  "normalized school name in the same province. Conflicting types remain unassigned."],
              "status": "ok"}
    return records, source
