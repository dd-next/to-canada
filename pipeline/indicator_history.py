"""Compare successive validated statistical snapshots before publishing a weekly update."""
import json
import math
import re
from collections import Counter
from pathlib import Path

HISTORY = "indicator-history.json"
MISSING = {"suppressed", "too_unreliable", "not_available"}


def keyed(rows):
    result, seen = {}, set()
    for row in rows:
        key = row["placeId"], row["metricId"]
        identity = (*key, row["period"])
        if identity in seen:
            raise ValueError(f"Duplicate statistical cell for {key}")
        seen.add(identity)
        value = row["value"]
        if value is not None and not math.isfinite(value):
            raise ValueError(f"Nonfinite observation for {key}")
        if key not in result or row["period"] > result[key]["period"]:
            result[key] = row
    return result


def usable(row):
    return row["value"] is not None and not MISSING.intersection(row.get("flags", []))


def compare(before, after, metrics):
    """Return comparable numerical changes only, including revisions within one period."""
    old, new = keyed(before), keyed(after)
    for index in (old, new):
        if not index:
            raise ValueError("Empty statistical snapshot")
    prior, current = [Counter(r["metricId"] for r in index.values() if usable(r)) for index in (old, new)]
    for metric, n in prior.items():
        if n >= 5 and current[metric] < 0.7 * n:
            raise ValueError(f"{metric} coverage fell from {n} to {current[metric]} places")
    changes = []
    for key in sorted(old.keys() & new.keys()):
        a, b = old[key], new[key]
        if not (usable(a) and usable(b)):
            continue
        metric = key[1]
        if any(a.get(field) != b.get(field) for field in
               ("geo", "sourceId", "referenceHouseholdSize", "methodology")):
            continue
        if re.fullmatch(r"\d{4}(?:-\d{2}|-Q[1-4])?", a["period"]) and b["period"] < a["period"]:
            raise ValueError(f"{key} period regressed from {a['period']} to {b['period']}")
        previous, value = a["value"], b["value"]
        if previous == value:
            continue
        unit = metrics[metric]["unit"]
        if unit in ("CAD_month", "CAD_year", "CAD_hour") and previous > 0:
            if not previous * 0.5 <= value <= previous * 2:
                raise ValueError(f"{key} amount changed from {previous} to {value} {unit}")
        rate = metric.startswith(("lfs_", "cpi_")) or metric in ("rent_vacancy_rate", "jvws_vacancy_rate")
        if rate and abs(value - previous) > 20:
            raise ValueError(f"{key} moved more than 20 percentage points")
        changes.append({"placeId": key[0], "metricId": metric, "sourceId": b["sourceId"],
                        "area": b["geo"]["name"], "unit": unit, "previous": previous,
                        "previousPeriod": a["period"], "value": value, "period": b["period"],
                        "flags": sorted(set(a.get("flags", [])) | set(b.get("flags", [])))})
    return changes


def stage_history(retained: Path, staged: Path, checked_at: str):
    """The history lives in the same atomic directory as the new observations."""
    if not (retained / "observations.json").exists():
        return  # Initial build. There is no prior statistical generation.
    before, after = [json.loads((path / "observations.json").read_text()) for path in (retained, staged)]
    metrics = {row["id"]: row for row in json.loads((staged / "metrics.json").read_text())}
    for prior in json.loads((retained / "metrics.json").read_text()):
        current = metrics.get(prior["id"])
        if current and (prior["unit"], prior.get("periodType")) != (current["unit"], current.get("periodType")):
            raise ValueError(f"Units or frequency changed for {prior['id']}")
    changes = compare(before, after, metrics)
    history = json.loads((retained / HISTORY).read_text()) if (retained / HISTORY).exists() else []
    if changes:
        history = [{"observedAt": checked_at, "changes": changes}, *history][:52]
    (staged / HISTORY).write_text(json.dumps(history, ensure_ascii=False, separators=(",", ":"), allow_nan=False) + "\n")
