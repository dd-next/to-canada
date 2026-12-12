"""Compare every source we publish with what the official publisher offers today.

Usage (from repo root):
    python3 -I pipeline/freshness.py            # report + write data/processed/freshness.json
    python3 -I pipeline/freshness.py --municipal-only  # recheck supported municipal datasets only
    python3 -I pipeline/freshness.py --strict   # exit 1 when any source has newer official data

Checks (all read-only, through common.fetch: cached, honest User-Agent, no bot-protection bypass):
  * StatCan tables (including the Job Vacancy and Wage Survey tables 14-10-0441-01 and 14-10-0444-01, released quarterly):
    WDS getCubeMetadata -> cubeEndDate / releaseTime vs our referencePeriod / releaseDate.
  * open.canada.ca datasets (Job Bank wages and 3-year employment outlooks, IRCC PR admissions): CKAN package_show ->
    metadata_modified and resource names/last_modified (a newer yearly edition shows up as a new resource).
  * CMHC Rental Market Survey: compare editions linked by the official catalogue.
  * Municipal datasets: Socrata, ArcGIS, CKAN, GTFS, profile indexes and tract population comparisons.
  * Census 2021, climate normals 1991-2020, NOC 2021, boundary files: 'static' (fixed reference vintage).
  * Web pages read by hand: 'manual_update_required', monitored separately for content changes.

status: current | newer_available | static | manual_update_required | failed | unknown
"""
from __future__ import annotations

import json
import os
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
# Independent city probes reuse the exact importers and published geography.
from neighbourhoods import editions
from common.contract import PROCESSED, ROOT  # noqa: E402
from common.fetch import FetchError, fetch, fetch_json, fetch_text, now_iso  # noqa: E402
from common.statcan import WDS, pid_of  # noqa: E402

CKAN = "https://open.canada.ca/data/api/3/action/package_show"
CMHC_BASE = ("https://assets.cmhc-schl.gc.ca/sites/cmhc/professional/housing-markets-data-and-research/"
             "housing-data-tables/rental-market/rental-market-report-data-tables/{year}/rmr-{slug}-{year}-en.xlsx")
CMHC_PROBE_SLUG = "toronto"
STATIC_NOTES = {
    "statcan-98-10-": "Census of Population 2021: fixed reference year; the next census is 2026 (first results expected 2027).",
    "statcan-cip-2021": "Classification of Instructional Programs, Canada 2021 version 1.0: fixed classification vintage.",
    "statcan-cbf-": "2021 Census boundary files: fixed vintage until the 2026 Census geography.",
    "statcan-noc-": "NOC 2021 Version 1.0 classification: fixed until a new NOC version is published.",
    "eccc-climate-normals": "Climate normals 1991-2020: fixed 30-year period; the next set is not yet published.",
}
REGULATION_REVIEW_DAYS = 180
TABLE_RE = re.compile(r"^\d{2}-\d{2}-\d{4}-\d{2}$")


def day(s: str | None) -> str:
    value = (s or "")[:10]
    try:
        datetime.strptime(value, "%Y-%m-%d")
    except (ValueError, TypeError):
        return ""
    return value


def load_sources() -> list[dict]:
    """All SourceRecords across domains, one per id (the most recently retrieved wins)."""
    by_id: dict[str, dict] = {}
    # Most cities embed the source records in the neighbourhood bundle itself.
    files = sorted(PROCESSED.glob("*/sources.json"))
    files.extend(p for p in sorted((PROCESSED / "neighbourhoods").glob("*.json")) if p.name != "sources.json")
    for f in files:
        body = json.loads(f.read_text(encoding="utf-8"))
        for s in (body if f.name == "sources.json" else body["sources"]):
            prev = by_id.get(s["id"])
            if prev is None or (s.get("retrievedAt") or "") > (prev.get("retrievedAt") or ""):
                by_id[s["id"]] = s
    return list(by_id.values())


def result(s: dict, status: str, latest_period: str | None, latest_release: str | None, note: str, our_period: str | None = None) -> dict:
    return {"sourceId": s["id"], "title": s.get("title"), "ourPeriod": our_period or s.get("referencePeriod"),
            "latestPeriod": latest_period, "latestRelease": latest_release or None, "status": status, "note": note}


def check_statcan(s: dict) -> dict:
    tid = s["tableId"]
    res = fetch_json(f"{WDS}/getCubeMetadata", json_payload=[{"productId": int(pid_of(tid))}], max_age_days=0, retries=1, timeout=30)
    item = res[0] if isinstance(res, list) else res
    if item.get("status") != "SUCCESS":
        return result(s, "unknown", None, None, f"getCubeMetadata did not succeed: {str(item)[:120]}")
    o = item.get("object")
    if not isinstance(o, dict) or str(o.get("productId")) != pid_of(tid):
        return result(s, "unknown", None, None, "Publisher metadata lacks the requested table identity.")
    latest_rel, our_rel = day(o.get("releaseTime")), day(s.get("releaseDate"))
    end = day(o.get("cubeEndDate"))
    if not latest_rel or not end:
        return result(s, "unknown", end or None, latest_rel or None, "Publisher metadata lacks a valid release date or observation end date.")
    if latest_rel > datetime.now(timezone.utc).date().isoformat():
        return result(s, "unknown", end, latest_rel, "The release date is in the future.")
    if not our_rel:
        return result(s, "unknown", end, latest_rel, "Our record has no releaseDate to compare.")
    if latest_rel > our_rel:
        return result(s, "newer_available", end, latest_rel,
                      f"StatCan released this table on {latest_rel}; we hold the {our_rel} release (cube ends {end}).")
    if latest_rel < our_rel:
        return result(s, "unknown", end, latest_rel, "Publisher metadata predates the stored release; freshness cannot be established.")
    return result(s, "current", end, latest_rel, f"Matches StatCan's latest release ({latest_rel}); cube ends {end}.")


def ckan(pid: str) -> dict:
    try:
        response = fetch_json(CKAN, params={"id": pid}, max_age_days=0, retries=1, timeout=30)
        if not response.get("success") or not isinstance(response.get("result"), dict):
            raise ValueError("Official catalog returned an unexpected format")
        return response["result"]
    except (FetchError, ValueError):
        # Same official catalog exposes semantic DataDownload/dateModified markup.
        from work.wages import catalog_from_html
        package = catalog_from_html(fetch_text(f"https://open.canada.ca/data/en/dataset/{pid}", max_age_days=0, retries=1, timeout=30))
        if not package.get("metadata_modified") or not package.get("resources"):
            raise ValueError("Official catalog HTML also lacks release metadata; manual review required")
        return package


def check_jobbank(s: dict) -> dict:
    pid = re.search(r"([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})", s.get("tableId", "") + s.get("url", "")).group(1)
    pkg = ckan(pid)
    edition = int(re.search(r"(\d{4})", s["id"]).group(1))
    years = []
    for r in pkg.get("resources", []):
        m = re.match(r"^\s*(\d{4})\s+Wages", r.get("name") or "")
        if m:
            years.append((int(m.group(1)), day(r.get("last_modified") or r.get("created"))))
    if not years:
        return result(s, "manual_update_required", None, None, "Official catalog contained no recognizable wage edition; inspect publisher resources before updating.")
    top = max(years)
    mod = day(pkg.get("metadata_modified"))
    if top[0] > edition or (top[1] and top[1] > day(s.get("releaseDate"))):
        return result(s, "newer_available", f"{top[0]} edition", top[1] or mod,
                      f"Job Bank published a {top[0]} wage edition (resource modified {top[1] or mod}); we use {edition}.", f"{edition} edition")
    if top[0] < edition or not (top[1] or mod) or not day(s.get("releaseDate")):
        return result(s, "unknown", f"{top[0]} edition", top[1] or mod, "Missing or inconsistent release metadata; freshness cannot be established.")
    return result(s, "current", f"{top[0]} edition", top[1] or mod,
                  f"{edition} is the newest edition listed on open.canada.ca (dataset modified {mod}). Editions are annual, usually Nov-Dec.", f"{edition} edition")


def check_outlooks(s: dict) -> dict:
    """3-year Employment Outlooks: a new period (e.g. 2026-2028) appears as a new resource in the dataset."""
    from work.outlooks import EDITION_RE, is_french
    pid = re.search(r"([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})", s.get("tableId", "") + s.get("url", "")).group(1)
    pkg = ckan(pid)
    ours = re.match(r"(\d{4})-(\d{4})", s.get("referencePeriod") or "")
    editions = []
    for r in pkg.get("resources", []):
        m = EDITION_RE.match(r.get("name") or "")
        if m and not is_french(r):
            editions.append((int(m.group(1)), int(m.group(2)), day(r.get("last_modified") or r.get("created"))))
    if not editions:
        return result(s, "manual_update_required", None, None, "Official catalog contained no recognizable employment-outlook edition; inspect publisher resources before updating.")
    top = max(editions)
    label, mod = f"{top[0]}-{top[1]}", day(pkg.get("metadata_modified"))
    if not ours or not day(s.get("releaseDate")):
        return result(s, "unknown", label, top[2] or mod, "Our record lacks an edition or release date to compare.")
    ours_label = f"{ours.group(1)}-{ours.group(2)}"
    if top[0] > int(ours.group(1)):
        return result(s, "newer_available", label, top[2] or mod, f"ESDC published the {label} outlooks (resource {top[2] or mod}); we use {ours_label}.", ours_label)
    if top[0] < int(ours.group(1)):
        return result(s, "unknown", label, top[2] or mod, "Catalog lists an older edition than the one we hold; freshness cannot be established.", ours_label)
    # Same edition: ESDC re-uploads corrected files (2023-2025 and 2024-2026 were re-posted in January), so compare the file's own date.
    ours_modified, theirs = day(s.get("publisherModified")), top[2]
    if not ours_modified or not theirs:
        return result(s, "unknown", label, theirs or mod, "No stored or published file date to detect a re-uploaded file; freshness cannot be established.", ours_label)
    if theirs > ours_modified:
        return result(s, "newer_available", label, theirs, f"ESDC re-uploaded the {label} outlooks file on {theirs}; we hold the file dated {ours_modified}.", ours_label)
    return result(s, "current", label, theirs,
                  f"{ours_label} is the newest edition on open.canada.ca and its file is unchanged since {ours_modified} (dataset modified {mod}). Outlooks are annual, usually published Nov-Dec.", ours_label)


def check_ircc(s: dict) -> dict:
    pid = re.search(r"dataset ([0-9a-f-]{36})", s["tableId"]).group(1)
    pkg = ckan(pid)
    mod, ours = day(pkg.get("metadata_modified")), day(s.get("releaseDate"))
    ours_period = (s.get("referencePeriod") or "").split(" to ")[-1].split(";")[0]
    if not mod or not ours or mod < ours:
        return result(s, "unknown", None, mod or None, "Missing, invalid or inconsistent catalog update date; freshness cannot be established.")
    if mod > ours:
        return result(s, "newer_available", f"update posted {mod}", mod,
                      f"IRCC dataset on open.canada.ca modified {mod}; we hold the {ours} update ({ours_period}).")
    return result(s, "current", ours_period, mod,
                  f"Dataset last modified {mod}, same as our {ours} update; IRCC publishes monthly (about the 20th).")


def check_cmhc(s: dict) -> dict:
    edition = int(re.search(r"(\d{4})", s["id"]).group(1))
    text = fetch_text(s["url"], max_age_days=0, retries=1, timeout=30)
    years = [int(y) for y in re.findall(r"rmr-[^\s\"<>]+?-(20\d{2})-en\.xlsx", text)]
    if not years:
        return result(s, "manual_update_required", None, None,
                      "Official CMHC catalog did not expose recognizable edition workbooks. A manual catalog review is required; a guessed URL returning 404 is not proof of freshness.")
    newest = max(years)
    if newest < edition:
        return result(s, "unknown", f"October {newest}", None, "Catalog predates the stored CMHC edition. Check the publisher before updating.")
    return result(s, "newer_available" if newest > edition else "current", f"October {newest}", None,
                  f"Newest workbook edition linked by the official CMHC catalog: {newest}; stored edition: {edition}.")


def check_regulation(s: dict) -> dict:
    """Regulated-professions pages are read by hand: never 'current'. Older than 180 days means review is due."""
    read = day(s.get("retrievedAt"))
    age = (datetime.now(timezone.utc).date() - datetime.strptime(read, "%Y-%m-%d").date()).days if read else None
    due = age is None or age > REGULATION_REVIEW_DAYS
    note = ("Review due: " if due else "Hand-read regulator page; ") + (
        f"last read {read} ({age} days ago); re-read the page and the records that cite it every {REGULATION_REVIEW_DAYS} days or sooner."
        if read else "no read date recorded.")
    return result(s, "manual_update_required", None, None, note)


def check_study_workbook(s: dict, kind: str) -> dict:
    from openpyxl import load_workbook
    from study.dli import PACKAGE_API, PACKAGE_ID, PACKAGE_URL, official_url, select_resource, workbook_period
    response = json.loads(fetch(PACKAGE_API, params={"id": PACKAGE_ID}, max_age_days=0).read_text())
    pkg = response["result"]
    if not response["success"] or pkg["id"] != PACKAGE_ID:
        raise ValueError("Wrong IRCC study permit dataset")
    resource = select_resource(pkg, kind)
    url = official_url(resource["url"], PACKAGE_URL)
    book = load_workbook(fetch(url, max_age_days=0), read_only=True, data_only=True)
    try:
        _, latest = workbook_period(book.active["A1"].value)
    finally:
        book.close()
    modified = pkg["metadata_modified"]
    ours = s.get("latestMonth")
    previous = s.get("datasetModified")
    if not previous or not ours or not day(modified) or latest < ours or modified < previous:
        return result(s, "unknown", latest, day(modified), "IRCC workbook and snapshot versions cannot be reconciled.")
    newer = latest > ours or modified > previous or url != s.get("downloadUrl")
    return result(s, "newer_available" if newer else "current", latest, day(modified),
                  f"Current English workbook ends {latest}. The open-data catalogue was modified {day(modified)}.", ours)


# Match the release field used by each neighbourhood importer. These checks
# cover the cited dataset only, not replacement datasets or census vintages.
SOCRATA_ID = re.compile(r"(calgary|edmonton|winnipeg)-([a-z0-9]{4}-[a-z0-9]{4})")
HALIFAX_LAYER = re.compile(r"https://services2\.arcgis\.com/11XBiaBYA9Ep0yNJ/arcgis/rest/services/\w+/FeatureServer/0/query")
TORONTO_CKAN = "https://ckan0.cf.opendata.inter.prod-toronto.ca"
QUEBEC_CKAN = "https://www.donneesquebec.ca/recherche"
VANCOUVER_DATASETS = "https://opendata.vancouver.ca/api/explore/v2.1/catalog/datasets"
VANCOUVER_CENSUS = "https://webtransfer.vancouver.ca/opendata/csv/CensusLocalAreaProfiles2016.csv"


def municipal_metadata(url: str, params: dict | None = None) -> dict:
    # Keep probes separate from importer caches. Replacing only the cached
    # metadata could otherwise date an older cached export as a new release.
    path = fetch(url, params=params, suffix=".freshness.json", max_age_days=0, retries=2, timeout=30)
    return json.loads(path.read_text(encoding="utf-8"))


def municipal_provider(s: dict) -> str | None:
    sid = s["id"]
    url = s.get("url") or ""
    if name := editions.provider(sid):
        return name
    if SOCRATA_ID.fullmatch(sid):
        return "Socrata"
    if sid.startswith("vancouver-") and url.startswith("https://opendata.vancouver.ca/explore/dataset/"):
        return "Vancouver"
    if sid.startswith("halifax-") and url.startswith("https://www.arcgis.com/home/item.html?id="):
        return "Halifax"
    if sid.startswith("toronto-") and url.startswith("https://open.toronto.ca/dataset/"):
        return "Toronto"
    if sid.startswith("quebec-city-") and url.startswith(QUEBEC_CKAN + "/dataset/"):
        return "Quebec City"
    return None


def municipal_ckan_date(s: dict, provider: str) -> str:
    toronto = provider == "Toronto"
    host = TORONTO_CKAN if toronto else QUEBEC_CKAN
    catalog = "https://open.toronto.ca" if toronto else host
    package = s["url"].removeprefix(catalog + "/dataset/").rstrip("/")
    download = s["downloadUrl"]
    if not re.fullmatch(r"[a-z0-9_-]+", package) or not download.startswith(host + "/dataset/"):
        raise ValueError("Unexpected municipal catalogue URL")
    response = municipal_metadata(host + "/api/3/action/package_show", params={"id": package})
    if response["success"] is not True or response["result"]["name"] != package:
        raise ValueError("Wrong municipal package")
    # A package can contain many vintages and formats. Require the exact file.
    resource, = [r for r in response["result"]["resources"] if r["url"] == download]
    if toronto and resource["id"] != s["tableId"]:
        raise ValueError("Wrong Toronto resource")
    return resource["last_modified"]


def municipal_date(s: dict, provider: str) -> str:
    if provider == "Socrata":
        city, key = SOCRATA_ID.fullmatch(s["id"]).groups()
        host = f"https://data.{city}.ca"
        if s["tableId"] != key or s["url"] != f"{host}/d/{key}" or s["downloadUrl"] != f"{host}/resource/{key}.json":
            raise ValueError("Inconsistent municipal dataset identifiers")
        view = municipal_metadata(f"{host}/api/views/{key}.json")
        if view["id"] != key or view["name"] != s["title"]:
            raise ValueError("Wrong Socrata view or changed edition")
        timestamp = view["rowsUpdatedAt"]
    elif provider == "Halifax":
        url = s["downloadUrl"]
        if not HALIFAX_LAYER.fullmatch(url):
            raise ValueError("Unexpected Halifax layer")
        layer = municipal_metadata(url.removesuffix("/query"), params={"f": "json"})
        if "error" in layer or layer["id"] != 0 or s["url"] != "https://www.arcgis.com/home/item.html?id=" + layer["serviceItemId"]:
            raise ValueError("Wrong Halifax service or layer")
        timestamp = layer["editingInfo"]["dataLastEditDate"]
    else:
        if provider == "Vancouver":
            key = s["tableId"]
            download = VANCOUVER_CENSUS if key == "census-local-area-profiles-2016" else f"{VANCOUVER_DATASETS}/{key}/exports/json"
            if (s["downloadUrl"] != download or not re.fullmatch(r"[a-z0-9-]+", key) or s["id"] != "vancouver-" + key
                    or s["url"] != f"https://opendata.vancouver.ca/explore/dataset/{key}/"):
                raise ValueError("Inconsistent Vancouver identifiers")
            dataset = municipal_metadata(f"{VANCOUVER_DATASETS}/{key}")
            meta = dataset["metas"]["default"]
            if dataset["dataset_id"] != key or meta["title"] != s["title"]:
                raise ValueError("Wrong Vancouver dataset or changed edition")
            modified = meta["modified"]
        else:
            modified = municipal_ckan_date(s, provider)
        return datetime.fromisoformat(modified).date().isoformat()
    if type(timestamp) is not int or timestamp <= 0:
        raise ValueError("Missing data edit timestamp")
    seconds = timestamp // 1000 if provider == "Halifax" else timestamp
    return datetime.fromtimestamp(seconds, timezone.utc).date().isoformat()


def check_municipal(s: dict, provider: str) -> dict:
    try:
        if editions.provider(s["id"]):
            return editions.check(s, provider, result)
        latest = municipal_date(s, provider)
    except FetchError:
        return result(s, "failed", None, None, f"Could not download {provider} release metadata.")
    except (KeyError, TypeError, ValueError, OverflowError, OSError, AttributeError):
        return result(s, "unknown", None, None, f"Cannot verify the cited {provider} dataset identity and release date.")
    ours = s.get("releaseDate")
    # Quebec City's importer omits the optional download status.
    if (not isinstance(ours, str) or not ours or ours != day(ours) or s.get("status", "ok") != "ok"
            or latest < ours or latest > datetime.now(timezone.utc).date().isoformat()):
        return result(s, "unknown", None, latest, "Inconsistent municipal release dates or incomplete snapshot.")
    return result(s, "current" if latest == ours else "newer_available", None, latest,
                  f"{provider} lists an update on {latest}. The stored release is dated {ours}. "
                  "This check covers only the cited dataset and its release date.")


def check_cip(s):
    from study import fields, occupation_fields
    fetch(fields.CIP_INDEX, max_age_days=0)
    path = fetch(fields.CIP_URL, max_age_days=0)
    with path.open(encoding="utf-8-sig", newline="") as source:
        hierarchy, counts = fields.parse_structure(source)
    if counts != fields.CIP_COUNTS:
        raise ValueError("Incomplete CIP hierarchy")
    if s["id"] == occupation_fields.ALT_ID:
        path = fetch(occupation_fields.ALT_URL, max_age_days=0)
        with path.open(encoding="utf-8-sig", newline="") as source:
            occupation_fields.alternative_groups(source, hierarchy)
    candidate = fields.cip_source(s["id"], s["title"], path, [])
    if candidate["downloadUrl"] != s["downloadUrl"] or candidate["releaseDate"] != s["releaseDate"]:
        raise ValueError("The CIP edition changed. Review the hierarchy and dependent joins.")
    return result(s, "static", s["referencePeriod"], s["releaseDate"],
                  f"Verified {len(hierarchy):,} classes and their published hierarchy in CIP Canada 2021 version 1.0. "
                  "Moving to a new classification requires review.")


def check(s: dict) -> dict:
    sid = s["id"]
    if provider := municipal_provider(s):
        return check_municipal(s, provider)
    if sid == "ircc-dli":
        from study.dli import read_directory
        try:
            latest, _, rows, endpoint = read_directory(max_age_days=0)
            stored = json.loads((PROCESSED / "study/schools.json").read_text())["schools"]
            def campus_key(number, name, province, city, campus, listed, programs):
                return number, name, province, city, campus, listed, json.dumps(programs, sort_keys=True)
            published = {campus_key(row["dliNumber"], row["name"], row["province"], row["city"], row["campus"],
                                     row["pgwpListed"], row["pgwpPrograms"]) for row in rows}
            snapshot = {campus_key(school["dliNumber"], c["institutionName"], c["province"], c["sourceCity"],
                                   c["campus"], c["pgwpListed"], c["pgwpPrograms"])
                        for school in stored for c in school["campuses"]}
            if latest == s.get("releaseDate") and (endpoint != s.get("downloadUrl") or published != snapshot):
                return result(s, "unknown", latest, latest,
                              "IRCC changed a school, campus or eligible-program listing without changing its page date.")
        except (RuntimeError, ValueError, KeyError, OSError) as exc:
            return result(s, "failed", None, None, f"Could not verify the official DLI directory ({type(exc).__name__}).")
        ours = day(s.get("releaseDate"))
        if not ours or latest < ours:
            return result(s, "unknown", latest, latest, "The current directory cannot be reconciled with the stored edition.")
        return result(s, "newer_available" if latest > ours else "current", latest, latest,
                      f"IRCC directory and table read. Page modified {latest}.")
    if sid == "ircc-pgwp-fields":
        from study.fields import parse_page
        try:
            latest, rows = parse_page(fetch(s["url"], max_age_days=0).read_text(encoding="utf-8-sig"))
            if not rows:
                raise ValueError("Empty official field table")
            snapshot = json.loads((PROCESSED / "study/pgwp-fields.json").read_text())["rows"]
            if latest == s.get("releaseDate") and (len(rows) != len(snapshot) or any(
                    any(stored.get(k) != value for k, value in row.items()) for row, stored in zip(rows, snapshot))):
                return result(s, "unknown", latest, latest,
                              "The IRCC field table changed without a new page date. Review the application conditions.")
        except (RuntimeError, ValueError, KeyError, OSError) as exc:
            return result(s, "failed", None, None, f"Could not verify the IRCC field table ({type(exc).__name__}).")
        ours = day(s.get("releaseDate"))
        if not ours or latest < ours:
            return result(s, "unknown", latest, latest, "The field list edition cannot be reconciled.")
        return result(s, "newer_available" if latest > ours else "current", latest, latest,
                      f"Read {len(rows)} rows in the IRCC table dated {latest}; its policy wording has a separate manual review.")
    if sid.startswith("study-"):
        from study.permits import REVIEWED, verify_institution_source
        references = json.loads(REVIEWED.read_text(encoding="utf-8"))["sources"]
        evidence = next((r for r in references if r["id"] == sid), None)
        if evidence:
            _, error = verify_institution_source(evidence, max_age_days=0)
            if error:
                status = "failed" if s.get("permitJoinRequired", True) else "manual_update_required"
                return result(s, status, None, None, f"{s['publisher']} source verification failed. {error}")
            return result(s, "current", s.get("referencePeriod"), None, "Verified the reviewed institutional evidence.")
    if sid.startswith("ircc-study-policy-"):
        return result(s, "manual_update_required", None, s.get("releaseDate"),
                      f"Review due {s.get('reviewDue')}. Verify each claim against the current IRCC page.")
    study_workbooks = {"ircc-dli-institution-types": "institution", "ircc-study-permits-dli": "administrative",
                       "ircc-study-permits-province": "province"}
    if sid in study_workbooks:
        return check_study_workbook(s, study_workbooks[sid])
    if sid.startswith("reg-"):
        return check_regulation(s)
    if sid.startswith("statcan-98-10-") and TABLE_RE.fullmatch(s.get("tableId") or ""):
        row = check_statcan(s)
        if row["status"] == "current":
            row["status"] = "static"
        row["note"] += " The 2021 Census vintage remains fixed."
        return row
    if sid in {"statcan-cip-2021", "statcan-cip-2021-alternative"}:
        return check_cip(s)
    for pre, note in STATIC_NOTES.items():
        if sid.startswith(pre):
            return result(s, "static", s.get("referencePeriod"), None, note)
    if sid.startswith("jobbank-wages"):
        return check_jobbank(s)
    if sid.startswith("jobbank-outlooks"):
        return check_outlooks(s)
    if sid.startswith("ircc-pr-"):
        return check_ircc(s)
    if sid.startswith("cmhc-rms"):
        return check_cmhc(s)
    if TABLE_RE.match(s.get("tableId") or ""):
        return check_statcan(s)
    return result(s, "manual_update_required", None, None, "No automatic release check configured. Review the publisher’s page and edition before relying on this snapshot.")


def main() -> int:
    strict = "--strict" in sys.argv
    previous_path = PROCESSED / "freshness.json"
    previous = {r["sourceId"]: r for r in json.loads(previous_path.read_text())} if previous_path.exists() else {}
    out = []
    study_only = "--study-only" in sys.argv
    municipal_only = "--municipal-only" in sys.argv
    if municipal_only and (study_only or not previous):
        raise SystemExit("Use --municipal-only with an existing report and without --study-only.")
    sources = json.loads((PROCESSED / "study/sources.json").read_text()) if study_only else load_sources()
    if municipal_only:
        sources = [s for s in sources if municipal_provider(s)]
    for s in sorted(sources, key=lambda x: x["id"]):
        try:
            out.append(check(s))
        except Exception as e:  # a failed probe must not hide the other sources
            # Exception text can contain a signed download URL or local paths.
            out.append(result(s, "failed" if isinstance(e, FetchError) else "unknown", None, None,
                              f"Publisher check did not complete ({type(e).__name__}). Review the source before use."))
        out[-1]["checkedAt"] = now_iso()
    for row in out:
        checked_at = row["checkedAt"]
        old = previous.get(row["sourceId"], {})
        verified = row["status"] in ("current", "newer_available") or (row["status"] == "static" and row["latestRelease"])
        row["lastSuccessfulCheckAt"] = checked_at if verified else old.get("lastSuccessfulCheckAt")
    combined = {**(previous if study_only or municipal_only else {}), **{r["sourceId"]: r for r in out}}
    records = [combined[k] for k in sorted(combined)]
    body = json.dumps(records, ensure_ascii=False, indent=1) + "\n"
    p = PROCESSED / "freshness.json"
    staged = p.with_suffix(".json.tmp")
    staged.write_text(body, encoding="utf-8")
    staged.replace(p)

    app = Path(os.environ.get("NORTHWARD_APP_DATA", ROOT / "public" / "data"))
    if app.exists():
        target = app / "freshness-checks.json"
        temp = target.with_suffix(".json.tmp")
        temp.write_text(json.dumps(records, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        temp.replace(target)

    print(f"Data freshness as of {datetime.now(timezone.utc).date()} (wrote data/processed/freshness.json)\n")
    for status in ("newer_available", "current", "static", "unknown", "failed", "manual_update_required"):
        rows = [r for r in out if r["status"] == status]
        if not rows:
            continue
        print(f"== {status} ({len(rows)})")
        shown = rows
        if status == "unknown":
            pages = [r for r in rows if r["note"].startswith("Web page")]
            shown = [r for r in rows if r not in pages]
            if pages:
                print(f"   {len(pages)} hand-read web pages (program/community pages): no release signal")
        for r in shown:
            print(f"   {r['sourceId']:<34} ours: {str(r['ourPeriod'])[:44]:<44} latest: {r['latestPeriod']} ({r['latestRelease']})")
            print(f"      {r['note']}")
    newer = [r["sourceId"] for r in out if r["status"] == "newer_available"]
    print("\nNewer official data available for:", ", ".join(newer) if newer else "nothing")
    if any(r["status"] in ("unknown", "failed") for r in out):
        return 2
    return 1 if (strict and newer) else 0


if __name__ == "__main__":
    raise SystemExit(main())
