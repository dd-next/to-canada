"""Shared readers for the five Statistics Canada tuition and graduate tables."""
from contextlib import contextmanager
import csv
from datetime import date
import io
import json
import os
from pathlib import Path
import re
import zipfile

from common.statcan import LICENCE, STATUS_FLAGS, SYMBOL_FLAGS, cube_metadata, pid_of, table_url, table_zip
from study.dli import PROVINCES

GEO_CODES = {**PROVINCES, "Canada": "CA", "Territories": "TE"}


@contextmanager
def open_table(table):
    try:
        metadata = cube_metadata(table)
        pid = pid_of(table)
        if str(metadata["productId"]) != pid:
            raise ValueError(f"Unexpected Statistics Canada table for {table}")
        date.fromisoformat(metadata["releaseTime"][:10])
        path, download = table_zip(table)
        with zipfile.ZipFile(path) as archive, archive.open(f"{pid}.csv") as member:
            with io.BufferedReader(member, 1 << 20) as stream:
                yield metadata, download, stream
    except (ValueError, KeyError, OSError, RuntimeError, csv.Error, zipfile.BadZipFile) as error:
        receipt = os.environ.get("NORTHWARD_SOURCE_FAILURE_REPORT")
        if receipt:
            destination = Path(receipt)
            temporary = destination.with_suffix(".tmp")
            status = re.search(r"HTTP (\d{3})", str(error))
            reason = (f"Statistics Canada returned HTTP {status[1]}." if status else
                      "The original table or its metadata could not be read and validated.")
            failure = {"sourceId": f"statcan-{table}", "url": table_url(table), "reason": reason}
            temporary.write_text(json.dumps([failure]), encoding="utf-8")
            temporary.replace(destination)
        raise


def dimensions(metadata, names):
    raw = sorted(metadata["dimension"], key=lambda dim: dim["dimensionPositionId"])
    if [dim["dimensionNameEn"] for dim in raw] != names:
        raise ValueError(f"Unexpected WDS dimensions in {metadata['productId']}")
    result = {}
    for dimension in raw:
        members = {}
        for row in dimension["member"]:
            member = str(row["memberId"])
            if member in members or not row["memberNameEn"]:
                raise ValueError(f"Invalid source member {row}")
            parent = row["parentMemberId"]
            members[member] = {"id": member, "parentId": str(parent) if parent is not None else None,
                               "label": row["memberNameEn"], "classificationCode": row["classificationCode"]}
        if any(m["parentId"] is not None and m["parentId"] not in members for m in members.values()):
            raise ValueError(f"Orphaned source member in {dimension['dimensionNameEn']}")
        result[dimension["dimensionNameEn"]] = members
    return result


def geography_members(members):
    result = {}
    for member, row in members.items():
        key = GEO_CODES[row["label"]]
        if key in result:
            raise ValueError(f"Duplicate geography {key}")
        result[key] = {"id": member, "label": "Territories (combined)" if key == "TE" else row["label"],
                       "dguid": None}
    return result


def check_geography(geographies, member, row):
    key = GEO_CODES[row["GEO"]]
    item = geographies[key]
    if item["id"] != member or not row["DGUID"] or item["dguid"] not in (None, row["DGUID"]):
        raise ValueError(f"Inconsistent geography for source coordinate {row['COORDINATE']}")
    item["dguid"] = row["DGUID"]
    return key


def source_record(table, metadata, download, reference, transformations, notes):
    return {"id": f"statcan-{table}", "title": metadata["cubeTitleEn"], "publisher": "Statistics Canada",
            "tableId": table, "url": table_url(table), "downloadUrl": download["zipUrl"],
            "releaseDate": metadata["releaseTime"][:10], "retrievedAt": download["retrievedAt"],
            "referencePeriod": reference, "licence": LICENCE, "status": "ok",
            "attribution": f"Source: Statistics Canada, Table {table}. Reproduced and distributed on an "
                           "'as is' basis with the permission of Statistics Canada.",
            "transformations": transformations, "notes": notes}


def missing_point():
    return {"value": None, "status": "not_published", "symbol": "", "flags": ["not_available"]}


def read_point(row, extra_flags=()):
    """Keep original status/symbol separately from semantic flags and structural absences."""
    status, symbol = row["STATUS"], row["SYMBOL"]
    if row["SCALAR_FACTOR"] != "units" or row["TERMINATED"] not in ("", "t"):
        raise ValueError(f"Unexpected WDS scale or termination for {row['COORDINATE']}")
    flags = list(extra_flags)
    for token in (status, *symbol.split()):
        if token in ("", "A", "B", "C", "D"):
            continue
        if token in STATUS_FLAGS:
            flags.extend(STATUS_FLAGS[token])
        elif token in SYMBOL_FLAGS:
            flags.extend(SYMBOL_FLAGS[token])
        elif token == "0s":
            flags.append("rounded")
        elif token in (".", "<LOD"):
            flags.append("not_available")
        else:
            raise ValueError(f"Unrecognized WDS flag {token!r}")
    value = None
    if not {"not_available", "suppressed", "too_unreliable"}.intersection(flags):
        raw = row["VALUE"]
        if raw:
            if not re.fullmatch(r"-?\d+(?:\.\d+)?", raw):
                raise ValueError(f"Invalid WDS value {raw!r}")
            value = float(raw) if "." in raw else int(raw)
        else:
            flags.append("not_available")
    result = {"value": value, "status": status, "symbol": symbol, "flags": sorted(set(flags))}
    if row["TERMINATED"]:
        result["terminated"] = row["TERMINATED"]
    return result
