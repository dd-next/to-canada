"""Publish Canadian and international tuition fees in each table's own geography and academic year."""
from collections import Counter, defaultdict
import codecs
import csv
import re

from common.statcan import table_url
from study import applicant_costs, cost_fields, fields
from study.cost_tables import (check_geography, dimensions, geography_members, missing_point,
                               open_table, read_point, source_record)
from study.source_receipts import source_error

MAIN = "37-10-0045-01"
BY_LEVEL = cost_fields.TUITION_TABLES
PRICE = "Current dollars"
FIRST_YEAR = 2016
NOTES = [
    "TLAC covers full-time degree programs at publicly funded Canadian degree-granting institutions. "
    "Associate degrees, diplomas and certificates are outside its scope. Schools set their own fees.",
    "Published means use enrolment weights and exclude programs with unknown enrolment. Financial assistance "
    "and tax rebates are outside these fees. Changing enrolment weights affect comparisons over time.",
    "Graduate averages combine 8- and 12-month reporting periods. Overall means exclude regular and executive "
    "MBA programs. Dental, medical and veterinary residencies at teaching hospitals and similar sites are excluded.",
]


def read_table(table, level, metadata, stream):
    column = "Field of study" if level else "Level of study"
    dims = dimensions(metadata, ["Geography", column])
    members = dims[column]
    geographies = geography_members(dims["Geography"])
    main_levels = {"Canadian undergraduate": ("canadian", "undergraduate"),
                   "Canadian graduate": ("canadian", "graduate"),
                   "International undergraduate": ("international", "undergraduate"),
                   "International graduate": ("international", "graduate")}
    if not level and {m["label"] for m in members.values()} != main_levels.keys():
        raise ValueError("Unrecognized tuition levels or student statuses")
    start = int(metadata["cubeStartDate"][:4])
    end = int(metadata["cubeEndDate"][:4])
    periods = [f"{year}/{year+1}" for year in range(max(start, FIRST_YEAR), end + 1)]
    preliminary = set()
    notes = [n["footnotesEn"].strip() for n in metadata["footnote"] if n["link"]["dimensionPositionId"] == 0]
    for note in notes:
        if "preliminary" in note.lower():
            matches = re.findall(r"\b(\d{4}/\d{4})\b", note)
            if not matches:
                raise ValueError("Unrecognized tuition preliminary-period footnote")
            preliminary.update(matches)
    rows = csv.DictReader(codecs.iterdecode(stream, "utf-8-sig"))
    vectors, cells, seen = {}, {}, set()
    required = {"REF_DATE", "GEO", "DGUID", column, "UOM", "SCALAR_FACTOR", "VECTOR", "COORDINATE",
                "VALUE", "STATUS", "SYMBOL", "TERMINATED"}
    if not required <= set(rows.fieldnames or ()):
        raise ValueError(f"{table} tuition CSV headings changed")
    observed_periods = set()
    for row in rows:
        coord, period = row["COORDINATE"], row["REF_DATE"]
        area, field = coord.split(".")
        if (coord, period) in seen or None in row or None in row.values():
            raise ValueError(f"Duplicate or incomplete {table} tuition cell {coord} {period}")
        seen.add((coord, period))
        if (not re.fullmatch(r"\d{4}/\d{4}", period) or int(period[-4:]) != int(period[:4]) + 1
                or not start <= int(period[:4]) <= end or row["UOM"] != PRICE):
            raise ValueError(f"Unexpected tuition period or price basis in {table}")
        if row[column] != members[field]["label"] or not re.fullmatch(r"v\d+", row["VECTOR"]):
            raise ValueError(f"Invalid tuition vector or field for {table} coordinate {coord}")
        if vectors.setdefault(coord, row["VECTOR"]) != row["VECTOR"]:
            raise ValueError(f"Tuition vector changed within coordinate {coord}")
        geo = check_geography(geographies, area, row)
        if int(period[:4]) < FIRST_YEAR:
            continue
        observed_periods.add(period)
        status, fee_level = ("international", level) if level else main_levels[row[column]]
        if coord not in cells:
            cells[coord] = {"geo": geo, "level": fee_level, "studentStatus": status,
                            "fieldId": field if level else None, "sourceId": f"statcan-{table}",
                            "coordinate": coord, "vector": row["VECTOR"], "byPeriod": {}}
        point = read_point(row, ["preliminary"] if period in preliminary else [])
        cells[coord]["byPeriod"][period] = point
    if (not periods or observed_periods != set(periods)
            or len(seen) != int(metadata["nbDatapointsCube"]) or len(vectors) != int(metadata["nbSeriesCube"])
            or any(not g["dguid"] for g in geographies.values())):
        raise ValueError(f"Incomplete {table} tuition CSV relative to WDS inventory")
    return {"geographies": geographies, "members": list(members.values()), "series": list(cells.values()),
            "periods": periods, "notes": notes, "preliminary": sorted(preliminary), "sourceRows": len(seen)}


def build(field_directory):
    codes, standard = cost_fields.directory_codes(field_directory)
    tables, sources, data, members = {}, [], {}, {}
    for level, table in ((None, MAIN), *BY_LEVEL.items()):
        with open_table(table) as (metadata, download, stream):
            parsed = read_table(table, level, metadata, stream)
        periods = parsed["periods"]
        source = source_record(table, metadata, download, f"{periods[0]} to {periods[-1]}",
                               ["Read each published tuition coordinate in current Canadian dollars from 2016/2017. "
                                "Retain the publisher's cell statuses, vectors and preliminary-period footnotes."],
                               parsed["notes"])
        tables[source["id"]] = {"sourceUpdated": source["releaseDate"], "releaseTime": metadata["releaseTime"],
                                "retrievedAt": source["retrievedAt"], "url": source["url"],
                                "latestPeriod": periods[-1], "preliminaryPeriods": parsed["preliminary"]}
        sources.append(source)
        data[table] = parsed
        if level:
            members[level] = parsed["members"]

    main = data[MAIN]
    periods = sorted({p for table in data.values() for p in table["periods"]})
    latest = main["periods"][-1]
    geographies = dict(main["geographies"])
    series, by_province, counts = [], {}, {}
    for table, parsed in data.items():
        per_geo = {}
        for geo, member in parsed["geographies"].items():
            if geo in geographies and member != geographies[geo]:
                first_table = next(number for number in data if geo in data[number]["geographies"])
                raise source_error("The tuition tables publish inconsistent geography identifiers.",
                                   (f"statcan-{first_table}", table_url(first_table)),
                                   (f"statcan-{table}", table_url(table)),
                                   detail=f"Inconsistent tuition geography identity for {geo} in {table}")
            geographies[geo] = member
            per_geo[geo] = {"latestPublished": 0, "latestNumeric": 0}
        for row in parsed["series"]:
            points = row.pop("byPeriod")
            geo = row["geo"]
            if latest in points:
                per_geo[geo]["latestPublished"] += 1
                per_geo[geo]["latestNumeric"] += int(points[latest]["value"] is not None)
            if table == MAIN and row["studentStatus"] == "international" and geo != "CA":
                by_province.setdefault(geo, {})[row["level"]] = points.get(latest, missing_point())
            series.append({**row, "points": [points.get(p, missing_point()) for p in periods]})
        counts[f"statcan-{table}"] = {"sourceRows": parsed["sourceRows"], "retainedSeries": len(parsed["series"]),
                                      "byGeography": per_geo}
    expected_provinces = main["geographies"].keys() - {"CA"}
    if by_province.keys() != expected_provinces or any(set(p) != BY_LEVEL.keys() for p in by_province.values()):
        raise source_error("Missing an international provincial level in the main tuition table.",
                           (f"statcan-{MAIN}", table_url(MAIN)))

    groups, guide_source = cost_fields.load_guide(latest)
    sources.append(guide_source)
    crosswalk = cost_fields.tuition_crosswalk(codes, standard, groups, members, guide_source["url"])
    source_id = f"statcan-{MAIN}"
    base = {"sourceId": source_id, "sourceUpdated": tables[source_id]["sourceUpdated"],
            "retrievedAt": tables[source_id]["retrievedAt"], "priceBasis": PRICE}
    bundle = {**base, "geographies": geographies, "periods": periods, "tables": tables,
              "fields": members, "series": series, "byCip": crosswalk, "notes": NOTES,
              "fieldSourceIds": {level: f"statcan-{table}" for level, table in BY_LEVEL.items()},
              "classificationSourceIds": [fields.SOURCE_ID, fields.CIP_ID, cost_fields.GUIDE_ID],
              "missingStatus": "not_published", "classificationPeriod": latest, "classificationUpdated": guide_source["releaseDate"]}
    applicant, references = applicant_costs.build()
    applicant["sources"]["tuition"] = {**base, "url": table_url(MAIN), "status": "ok"}
    budget = {**base, "period": latest, "byProvince": by_province, **applicant}
    missing = [code for code, item in crosswalk.items() if not item["undergraduate"] and not item["graduate"]]
    ambiguous = [c for c, v in crosswalk.items() if len(v["graduate"]) > 1 or len(v["undergraduate"]) > 1]
    prefix_owners = defaultdict(list)
    for group, item in groups.items():
        for prefix in item["prefixes"]:
            prefix_owners[prefix].append(group)
    overlaps = {}
    for prefix, owners in sorted(prefix_owners.items()):
        if len(owners) > 1:
            overlaps[prefix] = {"groupIds": owners, "listedByIrcc": prefix in crosswalk}
            if prefix in standard:
                overlaps[prefix]["tuition"] = cost_fields.tuition_crosswalk(
                    [prefix], standard, groups, members, guide_source["url"])[prefix]
    guide_report = {"sourceId": guide_source["id"], "sourceUpdated": guide_source["releaseDate"], "period": latest,
                    "groups": {g: {"label": v["label"], "cipPrefixes": sorted(v["prefixes"])} for g, v in groups.items()},
                    "overlappingPrefixes": overlaps}
    report = {"sourceId": source_id, "sourceUpdated": base["sourceUpdated"], "period": latest,
              "tables": counts, "guide": guide_report, "sourceRows": len(field_directory["rows"]), "uniqueCodes": len(codes),
              "allocatedByLevel": {level: sum(bool(c[level]) for c in crosswalk.values()) for level in BY_LEVEL},
              "unallocated": missing, "ambiguous": ambiguous,
              "unallocatedByReason": dict(Counter(crosswalk[c]["reason"] for c in missing))}
    return {"bundle": bundle, "budget": budget, "sources": sources + references, "report": report}
