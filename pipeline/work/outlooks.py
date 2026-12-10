"""ESDC / Job Bank 3-year Employment Outlooks -> outlooks.json (OutlookTable).

Dataset: open.canada.ca "3-Year Employment Outlooks" (b0e112e9-cf53-4e79-8838-23cd98debe5b), one
English XLSX per edition ("2025-2027 Employment Outlooks - NOC 2021"). Each row is one NOC 2021
unit group x province or economic region with a rating and a narrative ("Employment Trends").

We keep the rating only. The narratives are ~32 MB of HTML in total, far beyond what a static
page should ship, so they are dropped on purpose; the published rating text is never rewritten.
A rating of "Undetermined" (ESDC could not rate the cell) is stored as missing, never as a score.
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))
from common.fetch import fetch, fetch_json, fetch_text, meta_for  # noqa: E402
from common.contract import geo, load_places, PROCESSED  # noqa: E402
from wages import CATALOG, PROV_MAP, PROV_NAMES, PRUID, catalog_from_html, place_ers  # noqa: E402

DATASET = "b0e112e9-cf53-4e79-8838-23cd98debe5b"
DATASET_URL = f"https://open.canada.ca/data/en/dataset/{DATASET}"

#: The five ratings as published, worst to best. A cell's value is its index in this list.
SCALE = [
    {"id": "very_limited", "label": "Very limited"},
    {"id": "limited", "label": "Limited"},
    {"id": "moderate", "label": "Moderate"},
    {"id": "good", "label": "Good"},
    {"id": "very_good", "label": "Very good"},
]
RATING_INDEX = {r["label"].lower(): i for i, r in enumerate(SCALE)}
#: Published value meaning "no rating could be assigned"; kept as missing.
UNRATED = "undetermined"

#: Province-level rows carry the province's own code (PRUID x 100), e.g. 5900 = British Columbia.
PROVINCE_ROW = {PRUID[code] + "00": code for code in PRUID if code not in ("PE", "YT", "NT", "NU")}
EDITION_RE = re.compile(r"^\s*(20\d{2})\s*-\s*(20\d{2})\s+Employment Outlooks\s*-\s*NOC\s*2021\b", re.I)
EXPECTED_COLUMNS = ["NOC_Code", "NOC Title", "Outlook", "Employment Trends", "Release Date", "Province",
                    "Economic Region Code", "Economic Region Name", "LANG"]


def is_french(resource: dict) -> bool:
    """French file: declared language, or a `_fr_` / `-fr.` / `/fr/` marker in the file name or resource name."""
    languages = resource.get("language") or []
    if isinstance(languages, str):
        languages = [languages]
    if languages and not any(x.lower() in ("en", "eng", "en-ca") for x in languages):
        return True
    url = (resource.get("url") or "").lower()
    name = (resource.get("name") or "").lower()
    return bool(re.search(r"[_/.-]fr[_./-]", url.rsplit("/", 1)[-1] or url) or re.search(r"\b(fr|fra|french|français|francais)\b", name))


def discover_resource(package: dict) -> dict:
    """Choose the newest English NOC 2021 XLSX edition advertised by the publisher (French files are skipped explicitly)."""
    choices = []
    for resource in package.get("resources", []):
        match = EDITION_RE.match(resource.get("name") or "")
        url = resource.get("url") or ""
        if not match or not url.startswith("https://") or not url.lower().endswith((".xlsx", ".csv")):
            continue
        if is_french(resource):
            continue
        start, end = int(match.group(1)), int(match.group(2))
        choices.append((start, end, resource.get("last_modified") or resource.get("created") or "", url, resource))
    if not choices:
        raise ValueError("Manual update required: official catalog has no recognizable English NOC 2021 employment-outlook edition")
    start, end, _, _, resource = max(choices, key=lambda x: x[:4])
    return {**resource, "edition": f"{start}-{end}", "periodStart": start, "periodEnd": end}


def latest_resource() -> tuple[dict, dict]:
    try:
        payload = fetch_json(CATALOG, params={"id": DATASET}, max_age_days=1, retries=1, timeout=30)
        if not payload.get("success") or not isinstance(payload.get("result"), dict):
            raise ValueError("Outlook catalog returned an unexpected format")
        package = payload["result"]
    except (ValueError, RuntimeError):
        package = catalog_from_html(fetch_text(DATASET_URL, max_age_days=1))
    return discover_resource(package), package


def read_rows(path: Path):
    """Yield dict rows for the needed columns (the narrative column is skipped, not stored)."""
    import openpyxl

    workbook = openpyxl.load_workbook(path, read_only=True, data_only=True)
    try:
        sheet = workbook.worksheets[0]
        rows = sheet.iter_rows(values_only=True)
        header = [str(c).strip() if c is not None else "" for c in next(rows)]
        missing = [c for c in EXPECTED_COLUMNS if c not in header]
        if missing:
            raise ValueError(f"Employment outlook workbook schema changed (missing {missing}); manual review required")
        at = {name: header.index(name) for name in EXPECTED_COLUMNS}
        for row in rows:
            if not row or row[at["NOC_Code"]] is None:
                continue
            if str(row[at["LANG"]] or "EN").strip().upper() != "EN":
                raise ValueError("Employment outlook workbook is not the English file (LANG column); manual review required")
            yield {k: ("" if row[i] is None else str(row[i]).strip()) for k, i in at.items() if k != "Employment Trends"}
    finally:
        workbook.close()


def parse_rating(text: str):
    """Rating text -> scale index, 'undetermined', or raises on a label we do not know."""
    key = (text or "").strip().lower()
    if key in RATING_INDEX:
        return RATING_INDEX[key]
    if key in (UNRATED, ""):
        return None
    raise ValueError(f"Unknown outlook rating {text!r}: the publisher changed its scale; manual review required")


def parse_noc(text: str) -> str | None:
    m = re.fullmatch(r"(?:NOC_)?(\d{5})", (text or "").strip())
    return m.group(1) if m else None


def fold_name(name: str) -> str:
    """Compare ER names ignoring dash style, accents and the bilingual 'English / French' form."""
    import unicodedata
    base = unicodedata.normalize("NFD", name.split(" / ")[0]).encode("ascii", "ignore").decode().lower()
    return re.sub(r"\s*-+\s*", "-", base).strip()


def day(text: str) -> str | None:
    m = re.match(r"(\d{4}-\d{2}-\d{2})", text or "")
    return m.group(1) if m else None


def build_table(rows, ers: dict, meta: dict, occ_codes: set[str] | None = None):
    """Rows -> (OutlookTable, stats). `ers` = {er_code: (place_er_name, province)} of the ERs our places use."""
    by: dict[str, dict] = {}
    names: dict[str, str] = {}
    seen = set()
    released = []
    stats = {"rows": 0, "kept": 0, "rated": 0, "undetermined": 0, "provinceCells": 0, "erCells": 0, "ratings": {}}
    for r in rows:
        stats["rows"] += 1
        noc = parse_noc(r["NOC_Code"])
        code = r["Economic Region Code"]
        if noc is None or (occ_codes is not None and noc not in occ_codes):
            continue
        if (noc, code) in seen:
            raise ValueError(f"Duplicate outlook row for NOC {noc} geography {code}")
        seen.add((noc, code))
        if code in PROVINCE_ROW:
            key, kind = PROVINCE_ROW[code], "province"
        elif code in ers:
            key, kind = code, "economic_region"
        else:
            continue
        names[key] = r["Economic Region Name"]
        d = day(r["Release Date"])
        if d:
            released.append(d)
        stats["kept"] += 1
        rating = parse_rating(r["Outlook"])
        if rating is None:
            stats["undetermined"] += 1
            continue
        stats["rated"] += 1
        stats["ratings"][SCALE[rating]["label"]] = stats["ratings"].get(SCALE[rating]["label"], 0) + 1
        stats["provinceCells" if kind == "province" else "erCells"] += 1
        by.setdefault(noc, {})[key] = rating
    geos = {}
    for key in {k for cells in by.values() for k in cells}:
        if key in PROV_NAMES:
            geos[key] = geo("province", PRUID[key], PROV_NAMES[key], vintage="Job Bank")
        else:
            geos[key] = geo("economic_region", key, names.get(key) or ers[key][0], vintage="ER 2021")
    table = {
        "sourceId": meta["sourceId"],
        "edition": meta["edition"],
        "released": max(released) if released else None,
        "releasedFrom": min(released) if released else None,
        "scale": SCALE,
        "geos": dict(sorted(geos.items())),
        "byNoc": dict(sorted(by.items())),
    }
    return table, stats


def load_raw() -> tuple[Path, dict]:
    resource, package = latest_resource()
    path = fetch(resource["url"], max_age_days=7, suffix=".xlsx")
    return path, {**meta_for(path), "edition": resource["edition"], "sourceId": f"jobbank-outlooks-{resource['edition']}",
                  "url": resource["url"], "catalogModified": package.get("metadata_modified"),
                  "resourceModified": (resource.get("last_modified") or resource.get("created") or "")[:10] or None}


def build(places=None, occ_codes: set[str] | None = None):
    places = places or load_places()
    path, meta = load_raw()
    ers = place_ers(places)
    table, stats = build_table(read_rows(path), ers, meta, occ_codes)
    if not table["byNoc"]:
        raise ValueError("Employment outlook workbook produced no usable cells; manual review required")
    nocs = len(table["byNoc"])
    # Compare ER names with the place list (codes are authoritative).
    mismatches = [{"er": code, "placeName": nm, "outlooks": table["geos"][code]["name"]}
                  for code, (nm, _) in sorted(ers.items())
                  if code in table["geos"] and fold_name(table["geos"][code]["name"]) != fold_name(nm)]
    return table, meta, stats, mismatches, nocs


def write(table: dict):
    out = PROCESSED / "work" / "outlooks.json"
    out.write_text(json.dumps(table, ensure_ascii=False, separators=(",", ":"), allow_nan=False), encoding="utf-8")
    return out


def sources(table: dict, meta: dict, stats: dict, mismatches: list[dict]) -> list[dict]:
    kept = stats["kept"]
    share = f"{stats['undetermined'] / kept:.0%}" if kept else "n/a"
    return [{
        "id": meta["sourceId"],
        "title": f"3-Year Employment Outlooks, {table['edition']} edition (NOC 2021)",
        "publisher": "Employment and Social Development Canada (Job Bank)",
        "tableId": f"dataset {DATASET}",
        "url": DATASET_URL,
        "downloadUrl": meta["url"],
        "releaseDate": table["released"],
        "retrievedAt": meta.get("retrievedAt"),
        "lastCheckedAt": meta.get("lastCheckedAt"),
        "referencePeriod": table["edition"],
        # Day the publisher last modified this edition's resource; freshness.py compares it to detect a same-edition re-upload.
        "publisherModified": meta.get("resourceModified"),
        "licence": "Open Government Licence - Canada",
        "attribution": "Contains information licensed under the Open Government Licence - Canada. Source: Employment and Social Development Canada, 3-Year Employment Outlooks.",
        "transformations": [
            "Kept the outlook rating (Very good / Good / Moderate / Limited / Very limited) for NOC 2021 unit groups in the economic regions used by our places and in the provinces that publish a province-level row.",
            "Rating text is mapped one-to-one to a 5-step scale and stored as an index; 'Undetermined' cells are omitted (missing), never scored.",
            "The narrative 'Employment Trends' text is not republished (about 32 MB of HTML); Job Bank holds it.",
        ],
        "notes": [
            "A rating is ESDC's assessment of employment prospects over the 3-year period for that occupation and region, not a forecast of job offers or a guarantee of work.",
            f"Rows read: {stats['rows']}; kept for our geographies: {kept}; rated: {stats['rated']}; 'Undetermined' (missing): {stats['undetermined']} ({share}).",
            "Ratings kept: " + ", ".join(f"{label} {stats['ratings'].get(label, 0):,}" for label in (s["label"] for s in SCALE)) + ".",
            f"Rows carry individual release dates between {table['releasedFrom']} and {table['released']}; the later date is shown as the edition's release.",
            "Prince Edward Island and the territories have one economic region equal to the jurisdiction; no separate province key is stored.",
            "ESDC states that outlooks for the latest period may change as new information becomes available.",
            "ER name check against our places: " + ("; ".join(f"ER {m['er']}: place list '{m['placeName']}', outlooks '{m['outlooks']}'" for m in mismatches) or "all names match"),
        ],
        "status": "ok",
    }]


if __name__ == "__main__":
    table, meta, stats, mm, nocs = build()
    print(write(table).stat().st_size, nocs, len(table["geos"]), stats, mm)
