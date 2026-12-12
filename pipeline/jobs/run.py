"""Refresh or validate the independent, employer-verified Canadian jobs snapshot."""
from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timedelta
import fcntl
import html
import json
from pathlib import Path
import re
import sys
from tempfile import NamedTemporaryFile
import unicodedata


PIPELINE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PIPELINE))
from jobs.employers import (FIELDS, RETENTION, add_employer_feeds, configured_feeds, occupation_fields,
                            repeat_groups, still_open, valid_pay)
from jobs.sources import (SOURCES, board_jobs, discover, greenhouse_detail, listing_description,
                          listing_fields, posted_date, safe_url)

ROOT = PIPELINE.parent
OUTPUT = ROOT / "public/data/jobs.json"


def folded(text):
    return "".join(c for c in unicodedata.normalize("NFKD", text.casefold()) if not unicodedata.combining(c))


# The place list only includes the ten largest municipalities. Extra localities
# below match the reviewed 2021 CSD-to-place joins in study/schools.json
# (StatCan 98-10-0003-01 and the NRCan aliases in pipeline/study/aliases.json).
# Require the corresponding province before using these names.
QUALIFIED_LOCALITIES = {
    "toronto": {"caledon", "etobicoke", "north york"},  # 3521024, 3520005
    "montreal": {"pointe-claire"},  # 2466097
    "sudbury": {"sudbury"},  # 3553005
}


def location_key(label):
    # St John's, St. John’s and St. John's are the same city. Keep Saint John distinct.
    return folded(label).translate(str.maketrans("", "", ".’'"))


def area_patterns(places):
    patterns = {}
    for place in places:
        names = {location_key(n) for n in [place["name"], *place.get("municipalities", [])] if n}
        # The province name can follow any Québec municipality in an address.
        province_name = location_key(place["geo"]["province"]["name"])
        # Kingston is also a municipality outside these two areas (e.g. Kingston, ON).
        unambiguous = names - {province_name, "kingston"}
        names.update(QUALIFIED_LOCALITIES.get(place["id"], ()))
        aliases = "|".join(re.escape(value) for value in sorted(unambiguous, key=len, reverse=True))
        all_names = "|".join(re.escape(value) for value in sorted(names, key=len, reverse=True))
        city = re.compile(rf"\b(?:{aliases})\b")
        province = re.escape(place["province"].lower())
        qualified = re.compile(rf"\b(?:{all_names})[\s,()-]+(?:{province}|{re.escape(province_name)})\b")
        patterns[place["id"]] = (city, qualified)
    return patterns


def canadian_locations(locations, areas):
    names, place_ids = [], set()
    for label, country in locations:
        country = (country or "").strip().lower()
        if country and country not in ("ca", "can", "canada"):
            continue
        label = (label or ("Canada" if country else "")).strip()
        if not label:
            continue
        text = location_key(label)
        country_known = bool(country or re.search(r"\bcanada\b", text))
        matches = set()
        for part in re.split(r"[;|/]", text):
            # Country evidence in a separate location cannot qualify an ambiguous city.
            local_country = bool(country or re.search(r"\bcanada\b", part))
            for key, (name, qualified) in areas.items():
                if qualified.search(part) or (local_country and name.search(part)):
                    matches.add(key)
        if country_known or matches:
            if label not in names:
                names.append(label)
            place_ids.update(matches)
    return names, sorted(place_ids)


def verified_posting(key, row, origins, checked, areas):
    company = next(iter(origins.values()))
    title, employer, url, published, mode, locations = listing_fields(key.provider, row, company)
    names, place_ids = canadian_locations(locations, areas)
    if not names:
        return None
    if not title or not employer or not safe_url(url):
        raise ValueError(f"Invalid employer fields for {key.identifier()}")
    modes = {"remote": "Remote", "hybrid": "Hybrid", "onsite": "On-site", "on-site": "On-site"}
    mode = modes.get((mode or "").lower())
    if not mode and any(re.search(r"\bremote\b", name, re.I) for name in names):
        mode = "Remote"
    job = {"id": key.identifier(), "title": html.unescape(title).strip(), "employer": html.unescape(employer).strip(),
           "location": " · ".join(names), "placeIds": place_ids, "url": url, "postedDate": posted_date(published),
           "workplace": mode, "collections": sorted(origins), "retrievedAt": checked}
    description = listing_description(key.provider, row)
    if description:
        job["description"] = description
    return job


def build_snapshot(groups, sources, places, previous, checked, read_board=board_jobs, read_detail=greenhouse_detail):
    areas = area_patterns(places)
    old = {job["id"]: job for job in previous.get("postings", [])}
    postings, failures = [], []
    if not groups:
        raise ValueError("No supported employer references found in the source collections")
    def verify_board(board, keys):
        records = read_board(board, keys)
        batch = []
        for key, origins in keys.items():
            row = records.get(key.vacancy)
            if row is None:
                continue
            job = verified_posting(key, row, origins, checked, areas)
            # Greenhouse's board index omits descriptions. Read only matched Canadian jobs.
            if job and key.provider == "greenhouse" and "content" not in row:
                detail = read_detail(key)
                job = verified_posting(key, detail, origins, checked, areas) if detail else None
            if job:
                batch.append(job)
        return batch

    with ThreadPoolExecutor(max_workers=4) as pool:
        pending = {pool.submit(verify_board, board, keys): board for board, keys in groups.items()}
        for future in as_completed(pending):
            board = pending[future]
            keys = groups[board]
            try:
                batch = future.result()
            except (OSError, ValueError, KeyError, TypeError) as error:
                failures.append("/".join(board))
                print(f"Could not verify {'/'.join(board)}: {error}", file=sys.stderr)
                # Retain only still-discovered postings and their original verification time.
                batch = [{**old[key.identifier()], "collections": sorted(origins)} for key, origins in keys.items()
                         if key.identifier() in old]
            postings.extend(batch)
    if len(failures) == len(groups):
        raise ValueError("Every employer board check failed; retaining the previous snapshot")
    return {"schemaVersion": 1, "checkedAt": checked, "sources": sources, "failedBoards": sorted(failures),
            "postings": sorted(postings, key=lambda job: job["id"])}


def validate(data):
    # The first Jobs snapshots contain only GitHub collections.
    feeds = configured_feeds() if "fields" in data else []
    all_sources = {s: (name, f"https://github.com/{repo}") for s, (name, repo, _) in SOURCES.items()}
    all_sources.update({feed.id: (feed.name, feed.url) for feed in feeds})
    if data["schemaVersion"] != 1 or set(data["sources"]) != set(all_sources):
        raise ValueError("Unknown jobs snapshot or source")
    fields = {key: label for key, label in FIELDS.items() if any(f.field == key for f in feeds)}
    if data.get("fields", {}) != fields or data.get("internationalSearch", False) != any(f.international_only for f in feeds):
        raise ValueError("Unknown jobs field or applicant filter")
    checked = datetime.fromisoformat(data["checkedAt"])
    if checked.tzinfo is None or not isinstance(data["failedBoards"], list) or not isinstance(data["postings"], list):
        raise ValueError("Invalid jobs refresh metadata")
    seen = set()
    urls = set()
    repeats = repeat_groups(data["postings"])
    for source, (name, url) in all_sources.items():
        meta = data["sources"][source]
        if meta["name"] != name or meta["url"] != url or not isinstance(meta["available"], bool):
            raise ValueError("Invalid source attribution or status")
        if meta["available"] and (meta["lastReadAt"] != data["checkedAt"] or not isinstance(meta["supportedCandidates"], int)):
            raise ValueError("Invalid source check time or candidate count")
        if "retryAfter" in meta and (meta["available"] or datetime.fromisoformat(meta["retryAfter"]).utcoffset() is None):
            raise ValueError("Invalid source retry date")
    for feed in feeds:
        if data["sources"][feed.id]["field"] != feed.field:
            raise ValueError("Incorrect employer source field")
    for job in data["postings"]:
        if (job["id"] in seen or job["url"] in urls or not job["title"] or not job["employer"] or not job["location"]
                or not safe_url(job["url"]) or not job["collections"]
                or not set(job["collections"]) <= set(all_sources) or not isinstance(job["placeIds"], list)
                or job["workplace"] not in (None, "Remote", "Hybrid", "On-site")
                or not timedelta(0) <= checked - datetime.fromisoformat(job["retrievedAt"]) < RETENTION
                or not still_open(job.get("validThrough"), checked)):
            raise ValueError(f"Invalid job {job['id']}")
        if job.get("fields", []) != occupation_fields(job, data["sources"], fields):
            raise ValueError(f"Incorrect occupation on {job['id']}")
        if "description" in job and (not isinstance(job["description"], str) or not job["description"].strip()):
            raise ValueError(f"Invalid posting description on {job['id']}")
        evidence = job.get("international")
        if evidence is not None and (not data.get("internationalSearch") or job["retrievedAt"] != data["checkedAt"]
                or not isinstance(evidence, dict) or not isinstance(evidence.get("quote"), str)
                or not 12 <= len(evidence["quote"].strip()) <= 1200 or not safe_url(evidence["url"])
                or not any(f.international_only and f.id in job["collections"] and data["sources"][f.id]["available"] for f in feeds)):
            raise ValueError(f"Unverified overseas recruitment on {job['id']}")
        if "payCAD" in job and (not isinstance(job["payCAD"], list) or not job["payCAD"]
                                or not all(valid_pay(item) for item in job["payCAD"])):
            raise ValueError(f"Invalid salary on {job['id']}")
        if job.get("repeatGroup") != repeats.get(job["id"]):
            raise ValueError(f"Invalid repeat group on {job['id']}")
        urls.add(job["url"])
        posted_date(job["postedDate"])
        seen.add(job["id"])


def previous_collections(previous, checked):
    sources = {}
    for key, (name, repo, _) in SOURCES.items():
        prior = previous.get("sources", {}).get(key, {})
        sources[key] = {"name": name, "url": f"https://github.com/{repo}", "available": False,
                        "lastReadAt": prior.get("lastReadAt"), "supportedCandidates": prior.get("supportedCandidates")}
    jobs = []
    for job in previous.get("postings", []):
        origins = sorted(set(job["collections"]) & set(SOURCES))
        if origins:
            jobs.append({**job, "collections": origins})
    failures = sorted({job["id"].rsplit("/", 1)[0] for job in jobs})
    return {"schemaVersion": 1, "checkedAt": checked, "sources": sources, "failedBoards": failures, "postings": jobs}


def refresh():
    from common.fetch import now_iso
    raw = ROOT / "data/raw"
    raw.mkdir(parents=True, exist_ok=True)
    with (raw / ".publication.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        previous = json.loads(OUTPUT.read_text()) if OUTPUT.exists() else {}
        places = json.loads((OUTPUT.parent / "places.json").read_text())
        checked = now_iso()
        feeds = configured_feeds()
        try:
            groups, sources = discover(previous, checked)
            data = build_snapshot(groups, sources, places, previous, checked)
        except ValueError as error:
            if not feeds:
                raise
            print(f"Could not refresh the starred collections: {error}", file=sys.stderr)
            data = previous_collections(previous, checked)
        areas = area_patterns(places)
        add_employer_feeds(data, previous, feeds, lambda locations: canadian_locations(locations, areas))
        if not any(source["available"] for source in data["sources"].values()):
            raise ValueError("Every jobs source failed; retaining the previous snapshot")
        validate(data)
        stage = None
        try:
            with NamedTemporaryFile(dir=OUTPUT.parent, prefix=".jobs-", delete=False, mode="w", encoding="utf-8") as staged:
                stage = Path(staged.name)
                json.dump(data, staged, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
                staged.write("\n")
            stage.chmod(0o644)
            stage.replace(OUTPUT)
        finally:
            if stage is not None:
                stage.unlink(missing_ok=True)
        return data


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Validate the committed snapshot offline")
    args = parser.parse_args()
    data = json.loads(OUTPUT.read_text()) if args.check else refresh()
    validate(data)
    unavailable = [source["name"] for source in data["sources"].values() if not source["available"]]
    print(f"{len(data['postings'])} job listings. Checked {data['checkedAt']}.")
    print("Unavailable sources —", ", ".join(unavailable) or "none")
    print("Unavailable employer boards from collections —", ", ".join(data["failedBoards"]) or "none")
