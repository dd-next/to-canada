"""Read the most recent two- and five-year graduate cross-sections from the original WDS archives."""
from collections import Counter
import csv
import re

from common.statcan import table_url
from study import cost_fields, fields
from study.cost_tables import check_geography, dimensions, geography_members, open_table, read_point, source_record
from study.occupation_fields import ALT_ID
from study.source_receipts import source_error

TABLES = {"2": "37-10-0281-01", "5": "37-10-0279-01"}
DIMS = ["Geography", "Educational qualification", "Field of study", "Gender", "Age group",
        "Status of student in Canada", "Characteristics after graduation", "Graduate statistics"]
GENDER = "Total, gender"
AGE = "15 to 64 years"
CHARACTERISTIC = "Graduates reporting employment income"
STATUSES = {"all": "Canadian and international students", "international": "International students"}
MEASURES = {"count": "Number of graduates", "median": "Median employment income"}
NOTES = [
    "Geography identifies the public institution of graduation. A graduate can earn income elsewhere. "
    "The Territories combine Yukon, the Northwest Territories and Nunavut.",
    "The two- and five-year estimates are separate cross-sections of different graduating classes. "
    "Each earnings year equals that class's graduation year plus the horizon.",
    "Student status and age refer to the year of graduation. International status includes multiple visa "
    "categories and international students studying from outside Canada.",
    "The selected population reported employment income and had usable tax information. Full-time students in "
    "the earnings year and graduates without tax information are excluded, including many who left Canada.",
    "Employment income includes wages and net self-employment income. Counts include people reporting zero "
    "earnings. The median excludes them. Counts are randomly rounded and incomes are rounded to the nearest $100.",
    "Small medians can be suppressed. Statistics Canada omits medians for total educational qualification "
    "and other educational qualifications. Missing combinations have no published estimate.",
]


def member_for_label(members, label):
    matches = [m["id"] for m in members.values() if m["label"] == label]
    if len(matches) != 1:
        raise ValueError(f"WDS member missing or ambiguous for {label!r}")
    return matches[0]


def read_horizon(years, metadata, stream):
    dims = dimensions(metadata, DIMS)
    geographies = geography_members(dims["Geography"])
    qualifications, field_members = dims["Educational qualification"], dims["Field of study"]
    student_members = {k: member_for_label(dims["Status of student in Canada"], v) for k, v in STATUSES.items()}
    measures = {k: member_for_label(dims["Graduate statistics"], v) for k, v in MEASURES.items()}
    fixed = {"gender": member_for_label(dims["Gender"], GENDER), "age": member_for_label(dims["Age group"], AGE),
             "characteristic": member_for_label(dims["Characteristics after graduation"], CHARACTERISTIC)}
    statuses_by_label = {v: k for k, v in STATUSES.items()}
    measures_by_label = {v: k for k, v in MEASURES.items()}
    cohort = metadata["cubeEndDate"][:4]
    if not re.fullmatch(r"\d{4}", cohort):
        raise ValueError("Invalid graduate cohort end period")
    prefix = f'"{cohort}",'.encode()
    header = next(csv.reader([stream.readline().decode("utf-8-sig")]))
    if header[:11] != ["REF_DATE", "GEO", "DGUID", *DIMS[1:]] + ["UOM"]:
        raise ValueError("Graduate CSV dimensions no longer match the cohort filter")
    if not {"SCALAR_FACTOR", "VECTOR", "COORDINATE", "VALUE", "STATUS", "SYMBOL", "TERMINATED"} <= set(header):
        raise ValueError("Graduate CSV lacks source status or vector information")
    cells, price_bases, coverage = {}, set(), Counter()
    raw_rows = 0
    for raw in stream:
        raw_rows += 1
        if (not raw.startswith(prefix) or b'"Total, gender","15 to 64 years"' not in raw
                or b'"Graduates reporting employment income"' not in raw):
            continue
        values = next(csv.reader([raw.decode("utf-8")]))
        if len(values) != len(header):
            raise ValueError("Incomplete graduate outcome row")
        row = dict(zip(header, values))
        status = statuses_by_label.get(row["Status of student in Canada"])
        if status is None:
            if row["Status of student in Canada"] != "Canadian students":
                raise ValueError("Unrecognized graduate student status")
            continue
        area, qualification, field, gender, age, student, characteristic, stat = row["COORDINATE"].split(".")
        measure = measures_by_label[row["Graduate statistics"]]
        if (row["REF_DATE"], row["Gender"], row["Age group"], row["Characteristics after graduation"]) != (
                cohort, GENDER, AGE, CHARACTERISTIC):
            raise ValueError("Graduate cohort or filter changed in selected row")
        if (gender, age, student, characteristic, stat) != (fixed["gender"], fixed["age"], student_members[status],
                                                           fixed["characteristic"], measures[measure]):
            raise ValueError("Graduate coordinate disagrees with its population or statistic")
        detail = field_members[field]
        field_label = detail["label"]
        if detail["classificationCode"] is not None:
            field_label += f" [{detail['classificationCode']}]"
        if field_label != row["Field of study"] or qualifications[qualification]["label"] != row["Educational qualification"]:
            raise ValueError(f"Graduate field or qualification disagrees with coordinate {row['COORDINATE']}")
        geo = check_geography(geographies, area, row)
        key = ".".join((geo, qualification, field, status))
        pair = cells.setdefault(key, {"coordinate": row["COORDINATE"].rsplit(".", 1)[0]})
        if measure in pair or not re.fullmatch(r"v\d+", row["VECTOR"]):
            raise ValueError(f"Duplicate graduate measurement or invalid vector {row['COORDINATE']}")
        if measure == "median":
            if not re.fullmatch(r"\d{4} constant dollars", row["UOM"]):
                raise ValueError("Graduate median is missing its constant-dollar price basis")
            price_bases.add(row["UOM"])
        elif row["UOM"] != "Number":
            raise ValueError("Graduate count is not in persons")
        point = read_point(row)
        value = point["value"]
        if measure == "count" and value is not None and (not isinstance(value, int) or value < 0):
            raise ValueError("Invalid graduate count")
        pair[measure] = value
        pair[measure + "Status"] = point["status"]
        pair[measure + "Flags"] = sorted(set(point["flags"]) | ({"rounded"} if value is not None else set()))
        pair[measure + "Vector"] = row["VECTOR"]
        if point["symbol"]:
            pair[measure + "Symbol"] = point["symbol"]
        if "terminated" in point:
            pair[measure + "Terminated"] = point["terminated"]
        coverage[measure + "Rows"] += 1
        if value is not None:
            coverage[measure + "Numeric"] += 1
        elif "suppressed" in point["flags"]:
            coverage[measure + "Suppressed"] += 1
    if (raw_rows != int(metadata["nbDatapointsCube"]) or len(price_bases) != 1 or not coverage["countRows"]
            or any(not geo["dguid"] for geo in geographies.values())):
        raise ValueError("Incomplete graduate CSV, price basis or geography inventory")
    for pair in cells.values():
        for measure in measures:
            if measure not in pair:
                pair[measure] = None
                pair[measure + "Status"] = "not_published"
                pair[measure + "Flags"] = ["not_available"]
                coverage[measure + "UnpublishedInPair"] += 1
    price = price_bases.pop()
    horizon = {"cohort": cohort, "earningsYear": int(cohort) + int(years), "priceBasis": price,
               "priceBaseYear": int(price[:4]), "cells": cells,
               "coordinateMembers": {**fixed, **measures, "studentStatuses": student_members},
               "coordinateDimensions": DIMS, "missingStatus": "not_published"}
    return horizon, geographies, qualifications, field_members, student_members, {"sourceRows": raw_rows, **coverage}


def build(field_directory):
    codes, standard = cost_fields.directory_codes(field_directory)
    shared, horizons, sources, counts = {}, {}, [], {}
    for years, table in TABLES.items():
        with open_table(table) as (meta, download, stream):
            horizon, geos, qualifications, members, statuses, counts[years] = read_horizon(years, meta, stream)
            crosswalk = cost_fields.outcome_crosswalk(codes, standard, members, qualifications, meta, table)
        inventory = {"geographies": geos, "qualifications": list(qualifications.values()),
                     "fields": list(members.values()), "studentStatuses": statuses, "byCip": crosswalk}
        if shared and shared != inventory:
            raise source_error("Graduate cross-sections no longer share the same published classifications.",
                               *((f"statcan-{number}", table_url(number)) for number in TABLES.values()))
        shared = inventory
        source = source_record(table, meta, download, f"{horizon['cohort']} graduating class, "
                               f"{horizon['earningsYear']} earnings, {horizon['priceBasis']}", [
                                   f"Read the latest {years}-year cross-section for both international and combined "
                                   "Canadian/international graduates. Select total gender, ages 15 to 64 and graduates "
                                   "reporting employment income. Pair counts and medians on the seven source dimensions."],
                               NOTES)
        sources.append(source)
        horizons[years] = {**horizon, "sourceId": source["id"], "sourceUpdated": source["releaseDate"],
                           "releaseTime": meta["releaseTime"], "retrievedAt": source["retrievedAt"]}
    bundle = {**shared, "horizons": horizons, "notes": NOTES, "age": AGE, "gender": GENDER,
              "characteristic": CHARACTERISTIC, "classificationSourceIds": [fields.SOURCE_ID, fields.CIP_ID, ALT_ID]}
    missing = [code for code, item in shared["byCip"].items() if not item["fieldIds"]]
    report = {"sourceRows": len(field_directory["rows"]), "uniqueCodes": len(codes), "unallocated": missing,
              "unallocatedByReason": dict(Counter(shared["byCip"][c]["reason"] for c in missing)),
              "tables": {f"statcan-{table}": {**counts[y], "cohort": horizons[y]["cohort"],
                         "earningsYear": horizons[y]["earningsYear"], "priceBasis": horizons[y]["priceBasis"],
                         "publishedPairs": len(horizons[y]["cells"])} for y, table in TABLES.items()}}
    return {"bundle": bundle, "sources": sources, "report": report}
