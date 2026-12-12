"""Check the small regional datasets in isolation from the core and independent feeds."""
from __future__ import annotations

import argparse
import fcntl
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from dataclasses import dataclass
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common.fetch import RAW, ROOT, now_iso
from refresh import exchange

DIRECTORY = ROOT / "src/data"
RECEIPT = "supplement-checks.json"
VOLATILE = {"checked", "checkedAt", "retrieved", "retrievedAt", "hierarchyRetrievedAt", "lastCheckedAt"}


@dataclass(frozen=True)
class Job:
    name: str
    title: str
    command: tuple[str, ...]
    files: tuple[str, ...]
    review_changes: bool = False


JOBS = [
    Job("allocations", "Study permit allocations and outcomes", ("study/allocations.py", "--check"),
        ("permit-allocations.json",), True),
    Job("rents", "Municipal rental surveys", ("housing/municipal_rents.py",), ("municipal-rents.json",)),
    Job("baskets", "Regional budget baskets", ("geo/planning.py", "--baskets-only"), ("municipal-baskets.json",)),
    Job("services", "Local schools, child care and hospitals", ("family_services.py",), ("familyServices.json",)),
    Job("scans", "Provincial primary care and imaging waits", ("health_access.py",), ("health-access.json",), True),
    Job("health", "Health regions and hospitals", ("regional_health.py",), ("regional-health.json",), True),
    Job("safety", "Crime severity and police services", ("safety.py", "--refresh"),
        ("crime-severity.json", "police-services.json")),
]


def comparable(item):
    if isinstance(item, dict):
        return {k: comparable(v) for k, v in item.items() if k not in VOLATILE}
    if isinstance(item, list):
        return [comparable(v) for v in item]
    return item


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def validate_change(job, old, new, registry):
    """Prevent regressions and never attach a new edition to a previous release's labels."""
    if not isinstance(new, dict) or not new:
        raise ValueError("Empty or unrecognized dataset")
    if job.name == "rents":
        for section in ("asking", "cmhc"):
            if new[section]["released"] < old[section]["released"] or new[section]["period"] < old[section]["period"]:
                raise ValueError("Older survey returned")
        if new["asking"]["released"] != registry["statcan-46-10-0092-01"]["releaseDate"]:
            raise ValueError("Asking rent release differs from the core snapshot")
        if new["byCsd"].keys() != old["byCsd"].keys():
            raise ValueError("Changed survey coverage")
        for code, row in new["byCsd"].items():
            before = old["byCsd"][code]
            if any(row[k] != before[k] for k in ("province", "censusDguid", "centre")):
                raise ValueError("Changed survey geography")
    if job.name == "baskets":
        source = registry["statcan-11-10-0066-01"]
        if (new["releaseDate"] != source["releaseDate"] or new["releaseDate"] < old["releaseDate"]
                or not source["referencePeriod"].startswith(new["referencePeriod"])):
            raise ValueError("Basket edition differs from the core snapshot")
    if job.name == "services":
        if any(new[key] < old[key] for key in ("bcSchools", "bcCare", "bcHospitals", "abSchools")):
            raise ValueError("Older service directory returned")
        if old["places"].keys() != new["places"].keys():
            raise ValueError("Changed service geography")
        for place, before in old["places"].items():
            after = new["places"][place]
            for key in ("schools", "childcare"):
                count = after[key]
                if before[key] is None and count is None:
                    continue
                if (type(count) is not int or count < 0 or before[key] is None
                        or (before[key] > 0 and count == 0)):
                    raise ValueError("Lost school or licensed child care coverage")
            names = after["hospitals"]
            if (not isinstance(names, list) or any(not isinstance(n, str) or not n.strip() for n in names)
                    or not set(before["hospitals"]).issubset(names)):
                raise ValueError("Review missing or renamed hospital records")


def job_status(job, directory, candidate, previous, registry, run):
    """Validate the entire result before copying any member of a multi-file set."""
    record = {"title": job.title, "lastSuccessfulCheckAt": previous.get("lastSuccessfulCheckAt")}
    try:
        run()
        changed = False
        for name in job.files:
            before, after = read(directory / name), read(candidate / name)
            validate_change(job, before, after, registry)
            changed |= comparable(before) != comparable(after)
        if changed and job.review_changes:
            record.update(status="review", detail="Changed source data. A review of the dated definitions is required.")
        elif changed:
            for name in job.files:
                shutil.copyfile(candidate / name, directory / name)
            record.update(status="updated", detail="Validated a new snapshot.")
        else:
            record.update(status="current", detail="The selected editions match the stored data.")
        record["lastSuccessfulCheckAt"] = now_iso()
    except (subprocess.SubprocessError, ValueError, KeyError, TypeError, FileNotFoundError) as exc:
        # Do not publish request strings, temporary paths or signed download URLs.
        detail = "Download or content check failed."
        if isinstance(exc, subprocess.TimeoutExpired):
            detail = "The publisher did not respond in time."
        elif isinstance(exc, subprocess.CalledProcessError):
            message = str(exc.stderr or "")
            code = re.search(r"(?:HTTP |returned error: )(\d{3})\b", message)
            if code:
                detail = f"Publisher request returned HTTP {code[1]}."
            elif "ValueError:" in message or "AssertionError" in message:
                detail = "The publisher response did not pass the content checks."
        elif type(exc) is ValueError:
            detail = str(exc) + "."
        record.update(status="failed", detail=detail + " Previous snapshot retained.")
        print(f"::warning::{job.title} · {detail}", flush=True)
    record["checkedAt"] = now_iso()
    return record


def refresh(selected):
    # Prepare beside the destination for an atomic exchange on a single filesystem.
    # Copy only source files and necessary inputs. Large feeds and raw archives stay in place.
    registry = {source["id"]: source for source in read(ROOT / "public/data/sources.json")}
    previous = read(DIRECTORY / RECEIPT) if (DIRECTORY / RECEIPT).exists() else {}
    result = dict(previous)
    with tempfile.TemporaryDirectory(prefix=".checks-", dir=DIRECTORY.parent) as tmp:
        stage = Path(tmp)
        target = stage / "validated"
        candidate = stage / "src/data"
        shutil.copytree(DIRECTORY, target)
        shutil.copytree(ROOT / "pipeline", stage / "pipeline", ignore=shutil.ignore_patterns("__pycache__"))
        (stage / "public/data").mkdir(parents=True)
        shutil.copyfile(ROOT / "public/data/places.json", stage / "public/data/places.json")
        env = {**os.environ, "NORTHWARD_REFRESH": "1", "NORTHWARD_RAW": str(RAW.resolve())}
        for job in JOBS:
            if job.name not in selected:
                continue
            shutil.copytree(target, candidate, dirs_exist_ok=True)
            def run():
                command = [sys.executable, "-I", "pipeline/" + job.command[0], *job.command[1:]]
                subprocess.run(command, cwd=stage, env=env, check=True, timeout=720, text=True, capture_output=True)
            record = job_status(job, target, candidate, previous.get(job.name, {}), registry, run)
            print(job.title, record["status"], flush=True)
            result[job.name] = record
        (target / RECEIPT).write_text(json.dumps(result, ensure_ascii=False, indent=2, sort_keys=True) + "\n")
        exchange(target, DIRECTORY)
    return int(any(result[key]["status"] == "failed" for key in selected))


if __name__ == "__main__":
    names = [job.name for job in JOBS]
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--only", nargs="+", choices=names, default=names)
    args = parser.parse_args()
    RAW.mkdir(exist_ok=True, parents=True)
    with (RAW / ".publication.lock").open("w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        sys.exit(refresh(args.only))
