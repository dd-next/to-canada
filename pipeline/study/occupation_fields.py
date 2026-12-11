"""Build the static 2021 Canada occupation-by-field slice directly from the full Census archive."""
from __future__ import annotations

import csv
import io
import re
import zipfile

from common.contract import geo
from common.fetch import fetch
from common.statcan import LICENCE, STATUS_FLAGS, SYMBOL_FLAGS, cube_metadata, table_url, table_zip
from study import fields
from study.source_receipts import source_error, source_input

TABLE = "98-10-0447-01"
SOURCE_ID = f"statcan-{TABLE}"
ALT_ID = "statcan-cip-2021-alternative"
ALT_URL = "https://www.statcan.gc.ca/en/media/4227"
FIELD = "Major field of study - Classification of Instructional Programs (CIP) 2021 (63)"
OCCUPATION = "Occupation - Unit group - National Occupational Classification (NOC) 2021 (821A)"
ALL_FIELDS = "Total - Major field of study - Classification of Instructional Programs (CIP) 2021"
AGE = "25 to 64 years"
GENDER = "Total - Gender"
DGUID = "2021A000011124"
STATS = {"Count": "count", "95% confidence interval lower bound, Count": "ciLow",
         "95% confidence interval upper bound, Count": "ciHigh"}
CREDENTIALS = {"college": "College, CEGEP or other non-university certificate or diploma[5]",
               "bachelors": "Bachelor's degree or higher[7]"}
MIN_COUNT = 25
MIN_SHARE = 1
# Table 98-10-0447-01, footnote 19: one Census-only aggregate represents these five NOC unit groups.
MANAGER_AGGREGATE = "00018"
MANAGER_NOCS = ("00011", "00012", "00013", "00014", "00015")


def validate_noc_inventory(bundle: dict, occupation_directory: list[dict]) -> None:
    """A static snapshot must cover every individual unit group in the app's NOC directory."""
    official = {r["noc"] for r in occupation_directory}
    exceptions = set(MANAGER_NOCS)
    if (len(official) != len(occupation_directory) or not all(re.fullmatch(r"[0-9]{5}", n) for n in official)
            or not exceptions <= official or MANAGER_AGGREGATE in official):
        raise ValueError("The NOC directory cannot be reconciled with the 2021 Census")
    coverage = bundle["coverage"]
    combines = coverage["excludedOccupationAggregates"]
    if (len(combines) != 1 or combines[0]["code"] != MANAGER_AGGREGATE
            or sorted(combines[0]["includes"]) != list(MANAGER_NOCS)):
        raise ValueError("The static Census manager exception differs from table footnote 19")
    expected = official - exceptions
    actual = set(bundle["byNoc"])
    if actual != expected or coverage["unitGroups"] != len(expected):
        raise ValueError(f"Incomplete static Census NOC inventory. Expected {len(expected)} unit groups, "
                         f"found {len(actual)}. Missing {sorted(expected - actual)[:5]}, extra {sorted(actual - expected)[:5]}.")
    for noc, groups in bundle["byNoc"].items():
        if any(key not in groups or not {"total", "series"} <= groups[key].keys() for key in CREDENTIALS):
            raise ValueError(f"Incomplete static Census credential groups for NOC {noc}")


def verify_class_inventory(classes, standard):
    if len(classes) != len(standard):
        raise ValueError("Incomplete alternative CIP class inventory")
    if classes.keys() != set(standard):
        raise source_error("Alternative and standard CIP class inventories disagree.",
                           (ALT_ID, fields.CIP_INDEX), (fields.CIP_ID, fields.CIP_INDEX))


def alternative_groups(lines, standard_classes) -> dict:
    """Verify each joining prefix against all the classes in the official alternative hierarchy."""
    groups, parents, classes = {}, {}, {}
    for row in csv.DictReader(lines):
        kind, code, parent = row["Hierarchical structure"], row["Code"], row["Parent "]
        if kind == "Alternative primary groupings":
            continue
        if kind == "Sub-Grouping":
            target, value = groups, row["Class title"]
        elif kind == "Subseries":
            target, value = parents, parent
        elif kind == "Class":
            target, value = classes, parent
        else:
            raise ValueError(f"Unknown alternative CIP hierarchy level {kind}")
        if code in target or not value:
            raise ValueError(f"Invalid alternative CIP {kind} {code}")
        target[code] = value
    verify_class_inventory(classes, standard_classes)
    result, owners = {}, {}
    for raw, title in groups.items():
        code = raw.rstrip(".")
        if re.fullmatch(r"30[A-D]", code):
            prefixes = sorted(sub for sub, group in parents.items() if group == raw)
        else:
            prefixes = [code]
        if not prefixes or any(not re.fullmatch(r"[0-9]{2}(?:\.[0-9]{2})?", p) or p in owners for p in prefixes):
            raise ValueError(f"Unverified or overlapping alternative CIP prefixes for {code}")
        owners.update((p, raw) for p in prefixes)
        result[code] = {"code": code, "title": title, "cipPrefixes": prefixes}
    for code, parent in classes.items():
        group = parent if parent in groups else parents.get(parent)
        matches = [owners[p] for p in (code[:2], code[:5]) if p in owners]
        if group is None or matches != [group]:
            raise ValueError(f"CIP prefix conflicts with published alternative parent for {code}")
    return result


def census_members(metadata, groups):
    """Select coded field leaves and official unit groups. Verify series 30 against the table's own notes."""
    dimensions = {d["dimensionNameEn"]: d for d in metadata["dimension"]}
    notes = {(n["link"]["dimensionPositionId"], n["link"]["memberId"]): n["footnotesEn"]
             for n in metadata["footnote"]}
    dimension = dimensions[FIELD]
    members = dimension["member"]
    parent_ids = {r["parentMemberId"] for r in members}
    series = {}
    for row in members:
        label = row["memberNameEn"]
        if row["memberId"] in parent_ids or not label[0].isdigit():
            continue
        token, title = label.split(" ", 1)
        code = token.rstrip(".")
        if code not in groups:
            raise source_error("A published Census field is missing from the alternative CIP groupings.",
                               (SOURCE_ID, table_url(TABLE)), (ALT_ID, fields.CIP_INDEX),
                               detail=f"Missing alternative CIP grouping for Census field {code}")
        group = groups[code]
        if re.fullmatch(r"30[A-D]", code):
            note = notes[dimension["dimensionPositionId"], row["memberId"]]
            prefixes = sorted(re.findall(r"'(30\.[0-9]{2}) ", note))
            if prefixes != group["cipPrefixes"]:
                raise source_error("Alternative CIP and Census footnote memberships disagree.",
                                   (ALT_ID, fields.CIP_INDEX), (SOURCE_ID, table_url(TABLE)),
                                   detail=f"Alternative CIP and Census footnote memberships disagree for {code}")
        series[label] = {**group, "title": title}
    if ALL_FIELDS not in {r["memberNameEn"] for r in members} or not series:
        raise ValueError("Missing Census all-fields denominator or coded field members")

    occupations = dimensions[OCCUPATION]
    nocs = {}
    excluded_nocs = []
    for row in occupations["member"]:
        label = row["memberNameEn"]
        code = label.partition(" ")[0]
        if not re.fullmatch(r"[0-9]{5}", code):
            continue
        if code == MANAGER_AGGREGATE:
            note = notes[occupations["dimensionPositionId"], row["memberId"]]
            if "includes codes 00011-00015" not in note:
                raise ValueError("The Census senior-manager aggregate definition changed")
            excluded_nocs.append({"code": code, "title": label.split(" ", 1)[1],
                                  "includes": list(MANAGER_NOCS), "note": note})
        else:
            nocs[label] = code
    selected = {s["code"] for s in series.values()}
    coverage = {"unitGroups": len(nocs), "fieldMembers": len(series), "excludedOccupationAggregates": excluded_nocs,
                "excludedCipGroups": [{"code": code, "title": group["title"]} for code, group in sorted(groups.items())
                                      if code not in selected],
                "minimumCount": MIN_COUNT, "minimumShare": MIN_SHARE}
    return nocs, series, coverage


def read_cell(raw: str, symbol: str):
    if symbol in (".", "..", "...", "x", "X", "F"):
        # A literal zero with "..." in this archive is a placeholder, including in the CI columns.
        return None, STATUS_FLAGS.get(symbol, ["not_available"])
    if not raw:
        return None, ["not_available"]
    if not re.fullmatch(r"[0-9]+", raw):
        raise ValueError(f"Unexpected Census count {raw!r}")
    if symbol == "0s":
        flags = ["rounded"]
    elif symbol in ("", "A", "B", "C", "D"):
        flags = []
    elif symbol in STATUS_FLAGS or symbol in SYMBOL_FLAGS:
        flags = STATUS_FLAGS.get(symbol) or SYMBOL_FLAGS[symbol]
    else:
        raise ValueError(f"Unknown Census data symbol {symbol!r}")
    return int(raw), flags


def read_slice(stream, nocs: dict, series: dict) -> dict:
    """Read values and adjacent symbols by column name. Every selected cell must be present exactly once."""
    header = next(csv.reader([stream.readline().decode("utf-8-sig")]))
    dimension_keys = ["REF_DATE", "GEO", "DGUID", FIELD, "Age (15A)", "Gender (3)", "Statistics (3)", OCCUPATION]
    positions = [header.index(name) for name in dimension_keys]
    if positions[:2] != [0, 1] or positions[4] + 1 != positions[5]:
        raise ValueError("Census dimensions no longer match the streaming filter")
    credential_columns = []
    for title in CREDENTIALS.values():
        column = f"Highest certificate, diploma or degree (7):{title}"
        i = header.index(column)
        if header.count(column) != 1 or header[i + 1] != "Symbol":
            raise ValueError(f"Missing Census symbol column for {title}")
        credential_columns.append(i)
    cells = {}
    for raw in stream:
        if not raw.startswith(b"2021,Canada,") or b",25 to 64 years,Total - Gender," not in raw:
            continue
        row = next(csv.reader([raw.decode("utf-8")]))
        if len(row) != len(header):
            raise ValueError("Malformed national Census record")
        period, country, dguid, field, age, gender, statistic, occupation = (row[i] for i in positions)
        if (period, country, dguid, age, gender) != ("2021", "Canada", DGUID, AGE, GENDER):
            raise ValueError("Unexpected Canadian Census geography, age or gender in selected row")
        if occupation not in nocs:
            code = occupation.partition(" ")[0]
            if re.fullmatch(r"[0-9]{5}", code) and code != MANAGER_AGGREGATE:
                raise ValueError(f"Unrecognized five-digit Census occupation {occupation}")
            continue
        if field != ALL_FIELDS and field not in series:
            if not field or field[0].isdigit():
                raise ValueError(f"Unrecognized coded Census field {field}")
            continue
        code = "total" if field == ALL_FIELDS else series[field]["code"]
        key = nocs[occupation], code, STATS[statistic]
        if key in cells:
            raise ValueError(f"Duplicate Census cell {key}")
        cells[key] = tuple(read_cell(row[i], row[i + 1]) for i in credential_columns)
    expected = len(nocs) * (len(series) + 1) * len(STATS)
    if len(cells) != expected:
        raise ValueError(f"Incomplete Census slice: expected {expected} statistic rows, found {len(cells)}")

    result = {}
    for code in sorted(nocs.values()):
        result[code] = {}
        for i, credential in enumerate(CREDENTIALS):
            total, total_flags = cells[code, "total", "count"][i]
            estimates = []
            population = {"total": total, "series": estimates}
            if total_flags:
                population["flags"] = total_flags
            result[code][credential] = population
            if not total:
                continue
            for member in series.values():
                field_code = member["code"]
                count, count_flags = cells[code, field_code, "count"][i]
                if count is None:
                    population.setdefault("unavailableSeries", {})[field_code] = count_flags
                    continue
                if count < MIN_COUNT or count * 100 < total * MIN_SHARE:
                    continue
                estimate = {**member, "count": count, "share": round(100 * count / total, 4)}
                if count_flags:
                    estimate["flags"] = count_flags
                for bound in ("ciLow", "ciHigh"):
                    estimate[bound], flags = cells[code, field_code, bound][i]
                    if flags:
                        estimate[bound + "Flags"] = flags
                estimates.append(estimate)
            estimates.sort(key=lambda item: (-item["count"], item["code"]))
    return result


def build() -> tuple[dict, list[dict]]:
    with source_input(SOURCE_ID, table_url(TABLE), "The Census occupation table metadata could not be verified."):
        metadata = cube_metadata(TABLE)
        if str(metadata["productId"]) != "98100447" or metadata["cubeStartDate"][:4] != "2021":
            raise ValueError("Unexpected Census occupation table or reference period")
        release = metadata["releaseTime"][:10]
        title = metadata["cubeTitleEn"]
    with source_input(fields.CIP_ID, fields.CIP_INDEX, "The standard CIP Canada 2021 structure could not be verified."):
        with fetch(fields.CIP_URL).open(encoding="utf-8-sig", newline="") as standard:
            hierarchy, counts = fields.parse_structure(standard)
        if counts != fields.CIP_COUNTS:
            raise ValueError("Incomplete official CIP Canada 2021 Version 1.0 structure")
    with source_input(ALT_ID, fields.CIP_INDEX, "The alternative CIP Canada 2021 groupings could not be verified."):
        alternative = fetch(ALT_URL)
        with alternative.open(encoding="utf-8-sig", newline="") as source:
            groups = alternative_groups(source, hierarchy)
    with source_input(SOURCE_ID, table_url(TABLE), "The Census occupation members, counts or confidence bounds could not be verified."):
        nocs, series, coverage = census_members(metadata, groups)
        archive, download = table_zip(TABLE, max_age_days=None)
        retrieved = download["retrievedAt"]
        url = download["zipUrl"]
        with zipfile.ZipFile(archive) as z, z.open("98100447.csv") as member, io.BufferedReader(member, 1 << 20) as stream:
            by_noc = read_slice(stream, nocs, series)
    bundle = {"sourceId": SOURCE_ID, "classificationSourceIds": [fields.CIP_ID, ALT_ID],
              "sourceUpdated": release, "retrievedAt": retrieved, "period": "2021",
              "geo": geo("country", "11124", "Canada", DGUID, "2021"), "age": AGE, "gender": GENDER,
              "countFlags": ["rounded"], "coverage": coverage, "byNoc": by_noc}
    census = {"id": SOURCE_ID, "title": title, "publisher": "Statistics Canada",
              "url": table_url(TABLE), "downloadUrl": url, "tableId": TABLE,
              "releaseDate": release, "retrievedAt": retrieved,
              "referencePeriod": "2021 Census", "licence": LICENCE, "status": "ok",
              "attribution": f"Source: Statistics Canada, Table {TABLE}. Reproduced and distributed on an "
                             "'as is' basis with the permission of Statistics Canada.",
              "transformations": ["Read the Canada, ages 25–64, total gender cells for five-digit NOC unit groups. "
                                  "Exclude the combined senior-manager category and the uncoded field aggregates.",
                                  "For each highest credential, divide each field count by its published all-fields "
                                  "count. Retain fields with at least 25 people and a share of at least 1%. "
                                  "Use the published 95% lower and upper confidence limits for the count."],
              "notes": ["The occupation covers people who worked sometime from January 2020 through May 2021. "
                        "The field describes the highest completed postsecondary credential. Counts are rounded.",
                        "The table reports selected CIP series and subseries. The Other aggregate includes 30.00 "
                        "and 30.99. Confidence limits apply to counts. Unavailable limits retain null values."]}
    variant = fields.cip_source(ALT_ID, f"{fields.CIP_TITLE} — Alternative primary groupings", alternative,
                               ["Verify the classes belonging to every published Census field prefix. Reconcile "
                                "the subseries in groups 30A to 30D with the Census member footnotes."])
    return bundle, [census, variant]
