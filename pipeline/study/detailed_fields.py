"""2021 Census occupation × four-digit CIP subseries, with reversible navigation."""
from __future__ import annotations

import csv
import io
import json
import os
import re
import zipfile
from collections import defaultdict

from common.contract import PROCESSED, geo
from common.statcan import LICENCE, cube_metadata, table_url, table_zip
from study import occupation_fields as census
from study.source_receipts import source_input

TABLE = "98-10-0403-01"
SID = "statcan-" + TABLE
FIELD = "Major field of study - Classification of Instructional Programs (CIP) 2021 (500)"
EDUCATION = "Total - Highest certificate, diploma or degree"
LIMIT = 5
MINIMUM = 25


def members(metadata, occupations):
    dims = {d["dimensionNameEn"]: d["member"] for d in metadata["dimension"]}
    fields = {m["memberNameEn"]: m["memberNameEn"][:5] for m in dims[FIELD]
              if re.match(r"^\d{2}\.\d{2} ", m["memberNameEn"])}
    nocs = {m["memberNameEn"]: m["memberNameEn"][:5] for m in dims[census.OCCUPATION]
            if re.match(r"^\d{5} ", m["memberNameEn"]) and not m["memberNameEn"].startswith(census.MANAGER_AGGREGATE)}
    if (len(set(fields.values())) != len(fields) or len(fields) != 441
            or set(nocs.values()) != set(occupations) or len(nocs) != len(occupations)):
        raise ValueError("Unexpected 2021 Census four-digit field or occupation inventory")
    return fields, nocs


def read_pairs(stream, fields, nocs):
    """Select original count and CI columns, with their adjacent symbols. Never sum child classes."""
    header = next(csv.reader([stream.readline().decode("utf-8-sig")]))
    if header[:9] != ["REF_DATE", "GEO", "DGUID", "Age (4)", FIELD, "Highest certificate, diploma or degree (16)",
                      "Gender (3)", census.OCCUPATION, "Coordinate"]:
        raise ValueError("Detailed Census dimensions changed")
    columns = [header.index(f"Statistics (6B):{label}[{i}]") for i, label in enumerate(census.STATS, 4)]
    if any(header[i + 1] != "Symbol" for i in columns):
        raise ValueError("Missing adjacent Census symbols")
    pairs, seen = {}, set()
    prefix = f"2021,Canada,{census.DGUID},{census.AGE},".encode()
    suffix = f',"{EDUCATION}",{census.GENDER},'.encode()
    for raw in stream:
        if not raw.startswith(prefix) or suffix not in raw:
            continue
        row = next(csv.reader([raw.decode("utf-8")]))
        if len(row) != len(header) or row[5:7] != [EDUCATION, census.GENDER]:
            raise ValueError("Malformed detailed Census row")
        if row[4] not in fields or row[7] not in nocs:
            continue
        key = nocs[row[7]], fields[row[4]]
        if key in seen:
            raise ValueError(f"Duplicate Census NOC/subseries {key}")
        seen.add(key)
        count, low, high = (census.read_cell(row[i], row[i + 1])[0] for i in columns)
        if count is not None and count >= MINIMUM:
            pairs[key] = (count, low, high)
    if len(seen) != len(fields) * len(nocs):
        raise ValueError(f"Incomplete detailed Census matrix with {len(seen)} rows")
    return pairs


def leading(pairs):
    # The union supports both directions without downloading two copies of each association.
    retained = set()
    for axis in (0, 1):
        by_key = defaultdict(list)
        for key in pairs:
            by_key[key[axis]].append(key)
        for keys in by_key.values():
            retained.update(sorted(keys, key=lambda k: (-pairs[k][0], k))[:LIMIT])
    return [[*key, *pairs[key]] for key in sorted(retained)]


def validate(data, occupations):
    rows = data["pairs"]
    keys = {(n, f) for n, f, *_ in rows}
    if (data["sourceId"] != SID or data["period"] != "2021" or data["geo"]["dguid"] != census.DGUID
            or data["minimumCount"] != MINIMUM or data["limit"] != LIMIT
            or len(data["fields"]) != 441 or len(keys) != len(rows)
            or not {n for n, _ in keys} <= set(occupations)
            or sorted(set(occupations) - {n for n, _ in keys}) != data["withoutPublishedPair"]):
        raise ValueError("Incomplete detailed Census publication")
    for n, field, count, lo, hi in rows:
        if (field not in data["fields"] or count < MINIMUM
                or (lo is not None and hi is not None and lo > hi)):
            raise ValueError(f"Invalid field or count for {n}/{field}")


def snapshot(occupations, rebuild=False):
    directory = PROCESSED / "study"
    path = directory / "detailed-fields.json"
    if not rebuild and path.exists() and (directory / "sources.json").exists():
        data = json.loads(path.read_text())
        source = next((s for s in json.loads((directory / "sources.json").read_text()) if s["id"] == SID), None)
        if source:
            validate(data, occupations)
            return data, source
    if not rebuild and os.environ.get("NORTHWARD_REFRESH") == "1":
        raise ValueError("Rebuild the static four-digit Census snapshot before scheduled refresh")
    with source_input(SID, table_url(TABLE), "The detailed Census occupation and field table could not be verified."):
        meta = cube_metadata(TABLE)
        fields, nocs = members(meta, occupations)
        path, receipt = table_zip(TABLE, max_age_days=None)
        with zipfile.ZipFile(path) as z, z.open("98100403.csv") as raw, io.BufferedReader(raw, 1 << 20) as stream:
            pairs = read_pairs(stream, fields, nocs)
        result = {"sourceId": SID, "period": "2021", "geo": geo("country", "11124", "Canada", census.DGUID, "2021"),
                  "age": census.AGE, "gender": census.GENDER, "minimumCount": MINIMUM, "limit": LIMIT,
                  "columns": ["noc", "subseries", "count", "ciLow", "ciHigh"],
                  "fields": {code: title[6:] for title, code in fields.items()}, "pairs": leading(pairs),
                  "withoutPublishedPair": sorted(set(occupations) - {n for n, _ in pairs})}
        validate(result, occupations)
        source = {"id": SID, "title": meta["cubeTitleEn"], "publisher": "Statistics Canada",
                  "url": table_url(TABLE), "downloadUrl": receipt["zipUrl"], "tableId": TABLE,
                  "releaseDate": meta["releaseTime"][:10], "retrievedAt": receipt["retrievedAt"],
                  "referencePeriod": "2021 Census", "licence": LICENCE, "status": "ok",
                  "attribution": f"Source: Statistics Canada, Table {TABLE}. Reproduced and distributed on an "
                                 "'as is' basis with the permission of Statistics Canada.",
                  "transformations": ["Canada, ages 25–64, all genders and credentials. Use the published count and "
                                      "its 95% confidence limits for individual NOC groups and four-digit CIP fields.",
                                      "Show up to five leading counts of at least 25 in each direction, breaking ties "
                                      "by code. Link IRCC classes by their official CIP parent."],
                  "notes": ["The field describes the highest completed credential of people who worked between January "
                            "2020 and May 2021. A field does not establish a licensing requirement, school or PGWP status."]}
    return result, source
