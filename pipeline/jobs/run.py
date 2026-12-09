"""Refresh or validate the independent, employer-verified Canadian jobs snapshot."""
from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime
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
from jobs.sources import SOURCES, board_jobs, discover, listing_fields, posted_date, safe_url

ROOT = PIPELINE.parent
OUTPUT = ROOT / "public/data/jobs.json"


def folded(text):
    return "".join(c for c in unicodedata.normalize("NFKD", text.casefold()) if not unicodedata.combining(c))


def area_patterns(places):
    patterns = {}
    for place in places:
        names = {folded(n) for n in [place["name"], *place.get("municipalities", [])] if n}
        # The province name can follow any Québec municipality in an address.
        province_name = folded(place["geo"]["province"]["name"])
        unambiguous = names - {province_name}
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
        text = folded(label)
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
    return {"id": key.identifier(), "title": html.unescape(title).strip(), "employer": html.unescape(employer).strip(),
            "location": " · ".join(names), "placeIds": place_ids, "url": url, "postedDate": posted_date(published),
            "workplace": mode, "collections": sorted(origins), "retrievedAt": checked}


def build_snapshot(groups, sources, places, previous, checked, read_board=board_jobs):
    areas = area_patterns(places)
    old = {job["id"]: job for job in previous.get("postings", [])}
    postings, failures = [], []
    if not groups:
        raise ValueError("No supported employer references found in the source collections")
    with ThreadPoolExecutor(max_workers=4) as pool:
        pending = {pool.submit(read_board, board, keys): board for board, keys in groups.items()}
        for future in as_completed(pending):
            board = pending[future]
            keys = groups[board]
            batch = []
            try:
                records = future.result()
                for key, origins in keys.items():
                    if key.vacancy in records:
                        job = verified_posting(key, records[key.vacancy], origins, checked, areas)
                        if job:
                            batch.append(job)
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
    if data["schemaVersion"] != 1 or set(data["sources"]) != set(SOURCES):
        raise ValueError("Unknown jobs snapshot or collection")
    checked = datetime.fromisoformat(data["checkedAt"])
    if checked.tzinfo is None or not isinstance(data["failedBoards"], list) or not isinstance(data["postings"], list):
        raise ValueError("Invalid jobs refresh metadata")
    seen = set()
    for source, (name, repo, _) in SOURCES.items():
        meta = data["sources"][source]
        if meta["name"] != name or meta["url"] != f"https://github.com/{repo}" or not isinstance(meta["available"], bool):
            raise ValueError("Invalid collection attribution or status")
        if meta["available"] and (meta["lastReadAt"] != data["checkedAt"] or not isinstance(meta["supportedCandidates"], int)):
            raise ValueError("Invalid collection check time or candidate count")
    for job in data["postings"]:
        if (job["id"] in seen or not job["title"] or not job["employer"] or not job["location"]
                or not safe_url(job["url"]) or not job["collections"]
                or not set(job["collections"]) <= set(SOURCES) or not isinstance(job["placeIds"], list)
                or job["workplace"] not in (None, "Remote", "Hybrid", "On-site")
                or datetime.fromisoformat(job["retrievedAt"]) > checked):
            raise ValueError(f"Invalid job {job['id']}")
        posted_date(job["postedDate"])
        seen.add(job["id"])


def refresh():
    from common.fetch import now_iso
    raw = ROOT / "data/raw"
    raw.mkdir(parents=True, exist_ok=True)
    with (raw / ".publication.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        previous = json.loads(OUTPUT.read_text()) if OUTPUT.exists() else {}
        places = json.loads((OUTPUT.parent / "places.json").read_text())
        checked = now_iso()
        groups, sources = discover(previous, checked)
        data = build_snapshot(groups, sources, places, previous, checked)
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
    print(f"{len(data['postings'])} job listings, {len(data['failedBoards'])} unavailable employer boards. Checked {data['checkedAt']}")
