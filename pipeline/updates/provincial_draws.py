"""Dated invitation rounds from the two provincial immigration offices."""
import re
from datetime import datetime

from ingest import Document, Node, draw_integer, record
from sources import NL_PAGE, PEI_PAGE


def _cells(row):
    # NL publishes its column headings as td elements even inside thead.
    return [child for child in row.children if isinstance(child, Node) and child.tag in {"td", "th"}]


def _value(cell):
    return " ".join(cell.text().split())


def _draw_rows(raw, headers):
    """Only read tables whose opening row matches the source's column names."""
    found_rows = False
    for table in Document(raw).root.find("table"):
        rows = iter(table.find("tr"))
        first = next(rows, None)
        if first is None:
            continue
        headings = [_value(cell).lower() for cell in _cells(first)]
        if not headings or headings[0] != headers[0]:
            continue
        if len(headings) != len(headers) or not all(
            re.fullmatch(expected, actual) for expected, actual in zip(headers, headings)
        ):
            raise ValueError("Invitation table column headings have changed")
        for row in rows:
            cells = _cells(row)
            if not cells:
                raise ValueError("Invitation table has a row without cells")
            found_rows = True
            yield headings, cells
    if not found_rows:
        raise ValueError("Official invitation table missing or empty")


def _round(source, province, url, day, description, program_ids):
    # Every row links to the same real page. The official date identifies the
    # round independently of corrections to its invitation counts or notes.
    return record(source, "provincial_draw", f"{province} invitation round — {day}", url, day,
                  id=f"{source}:{day}", description=description, topics=[province],
                  programIds=program_ids)


def parse_nl(raw):
    result = []
    for _, cells in _draw_rows(raw, ("date issued", "number of itas issued", "notes")):
        if len(cells) != 3:
            raise ValueError("Expected three Newfoundland and Labrador invitation columns")
        issued, count, notes = map(_value, cells)
        day = datetime.strptime(issued, "%B %d, %Y").date().isoformat()
        invitations = draw_integer(count)
        programs = [pid for name, pid in (("NLPNP", "nl-nlpnp"), ("AIP", "aip"))
                    if re.search(rf"\b{name}\b", notes, re.I)]
        description = f"{invitations:,} invitations issued."
        if notes:
            description += " " + notes
        result.append(_round("nl-ita-updates", "Newfoundland and Labrador", NL_PAGE,
                             day, description, programs))
    return result


def parse_pei(raw):
    if re.search(r"<title[^>]*>\s*(?:Radware Page|Just a moment|Access Denied)|verify (?:you are|that you are) human", raw, re.I):
        raise ValueError("PEI requires browser verification. The draw table could not be read.")
    headers = ("invitation date", "business work permit entrepreneur invitations",
               "minimum point threshold for business invitations", "labour & express entry invitations",
               r"invitation totals(?: for [0-9]{4})?", "selection attributes")
    result = []
    dates, counts, annual = set(), [0, 0, 0], None
    for headings, cells in _draw_rows(raw, headers):
        if _value(cells[0]).lower() == "total":
            if annual is not None or len(cells) not in {5, 6}:
                raise ValueError("Expected one PEI annual total with the original columns")
            annual = [draw_integer(_value(cells[i])) for i in (1, 3, 4)]
            continue
        if len(cells) not in {5, 6}:
            raise ValueError("Expected five draw columns and optional selection attributes for PEI")
        issued, business, threshold, labour, total = map(_value, cells[:5])
        day = datetime.strptime(issued, "%m/%d/%Y").date().isoformat()
        business, labour, total = map(draw_integer, (business, labour, total))
        if " for " in headings[4] and not headings[4].endswith(day[:4]):
            raise ValueError("PEI draw year disagrees with the invitation totals heading")
        if day in dates or annual is not None:
            raise ValueError("Repeated PEI draw date or a row after the annual total")
        dates.add(day)
        if not total or business + labour != total:
            raise ValueError("PEI invitation categories disagree with the published round total")
        counts = [a + b for a, b in zip(counts, (business, labour, total))]
        description = (f"{total:,} invitations issued. Labour & Express Entry: {labour:,}. "
                       f"Business Work Permit Entrepreneur: {business:,}.")
        if threshold.casefold() not in {"", "-", "–", "—", "n/a"}:
            description += f" Minimum point threshold for business invitations: {draw_integer(threshold)}."
        # Selection attributes may be shared across a group of rounds in a
        # merged cell. The official page provides that context at the source.
        result.append(_round("pei-eoi-draws", "Prince Edward Island", PEI_PAGE,
                             day, description, ["pe-pnp"]))
    if not result:
        raise ValueError("PEI invitation table has no dated rounds")
    if annual != counts or len({day[:4] for day in dates}) != 1:
        raise ValueError("The PEI table must contain one full year to date and matching annual totals")
    return result


def check_pei_dates(rows, previous, checked_at):
    dates = {row["publishedAt"] for row in rows}
    latest = max(dates)
    if latest > checked_at[:10]:
        raise ValueError("The PEI table has future invitations")
    for row in previous.get("entries", []):
        if row["sourceId"] != "pei-eoi-draws":
            continue
        day = row["publishedAt"]
        if day > latest or (day[:4] == latest[:4] and day not in dates):
            raise ValueError("The PEI table is missing previously checked draws for this year")
    return rows
