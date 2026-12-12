"""Add stand-alone CSD profiles without changing the 31-place core matrix."""
import json

from common.contract import ROOT, geo
from common.statcan import table_url
from geo import popest
from geo.places import PRCODE
from study.source_receipts import source_input


def places():
    result = []
    for row in json.loads((ROOT / "src/data/municipalities.json").read_text(encoding="utf-8")):
        csd = row["csduid"]
        if PRCODE.get(csd[:2]) != row["province"] or len(csd) != 7:
            raise ValueError(f"Municipal CSD province mismatch for {row['id']}")
        result.append({"id": row["id"], "province": row["province"], "name": row["name"],
                       "geo": {"principalCsd": geo("csd", csd, row["name"], "2021A0005" + csd, "2021")}})
    if not result or len({p["id"] for p in result}) != len(result):
        raise ValueError("Missing or duplicate municipal study profile")
    return result


def population(municipalities):
    with source_input(popest.CSD_SID, table_url(popest.CSD_TABLE), "The municipal July population estimates could not be verified."):
        rows, record = popest.estimates(municipalities, popest.CSD_TABLE)
        record["transformations"].append("Divide matched school permit bounds by the same municipality's July estimate.")
    return [{**o, "metricId": "pop_estimate"} for o in rows], record


def pack(series):
    """Intern repeated ranges (including true zeros and unknowns) without losing quality flags."""
    points, ids = [None], {"null": 0}

    def key(point):
        token = json.dumps(point, sort_keys=True)
        if token not in ids:
            ids[token] = len(points)
            points.append(point)
        return ids[token]

    by_place = {pid: {**flow, "monthly": list(map(key, flow["monthly"])),
                      "rolling12": list(map(key, flow["rolling12"]))} for pid, flow in series.items()}
    return {"points": points, "byPlace": by_place}


def unpack(packed):
    points = packed["points"]
    if points[0] is not None:
        raise ValueError("Missing municipal permit window sentinel")
    return {pid: {**flow, "monthly": [points[i] for i in flow["monthly"]],
                  "rolling12": [points[i] for i in flow["rolling12"]]} for pid, flow in packed["byPlace"].items()}
