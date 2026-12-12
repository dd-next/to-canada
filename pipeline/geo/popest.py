"""July 1 estimates for the statistical area and, separately, its principal municipality."""
from __future__ import annotations

import re
import sys
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from common.contract import obs  # noqa: E402
from common.statcan import clean_value, flags_for, pid_of, read_table, source_record, table_zip  # noqa: E402

TABLE = "17-10-0148-01"
CSD_TABLE = "17-10-0155-01"
SID = f"statcan-{TABLE}"
CSD_SID = f"statcan-{CSD_TABLE}"
METRIC = {
    "id": "pop_estimate", "label": "Population estimate, July 1", "shortLabel": "Population (July 1 est.)",
    "category": "people", "unit": "persons", "decimals": 0, "higherIs": "neutral",
    "description": "July 1 population of the metropolitan area or agglomeration, the provincial part for Ottawa and Gatineau, or the municipality for Iqaluit.",
    "basis": "Population estimate on 2021 boundaries, adjusted for net census undercoverage. All ages.",
    "geoLevel": "cma", "periodType": "year", "mapLayer": False, "seasonalAdjustment": "not_applicable",
    "sourceIds": [SID, CSD_SID],
    "comparabilityNote": "Iqaluit is a municipality outside a CMA or CA. Estimates and raw census counts use different methods and dates.",
}
CSD_METRIC = {
    **METRIC, "id": "pop_municipality", "label": "Principal municipality population estimate, July 1",
    "shortLabel": "Municipality population (July 1 est.)", "geoLevel": "csd", "mapLayer": True,
    "description": "Population of the principal municipality (census subdivision) alone, even when the place represents a larger metro area.",
    "comparabilityNote": "Municipal boundaries vary. For example, Kitchener excludes Waterloo and Cambridge. Use the area population for metro-wide rates.",
    "sourceIds": [CSD_SID],
}


def preliminary_years(table: str) -> set[str]:
    # The publisher flags entire years in the notes even when SYMBOL is empty.
    path, _ = table_zip(table)
    with zipfile.ZipFile(path) as archive:
        notes = archive.read(f"{pid_of(table)}_MetaData.csv").decode("utf-8-sig")
    return set(re.findall(r"preliminary postcensal for (\d{4})", notes, flags=re.I))


def estimates(places: list[dict], table: str) -> tuple[list[dict], dict]:
    municipal = table == CSD_TABLE
    metric = CSD_METRIC if municipal else METRIC
    keep = {}
    for p in places:
        g = p["geo"]
        area = g["principalCsd"] if municipal else g.get("cmaPart") or g.get("cma")
        if area:
            keep[p["id"]] = area
    dguids = {g["dguid"] for g in keep.values()}
    cols = ["REF_DATE", "GEO", "DGUID", "VALUE", "STATUS", "SYMBOL", "UOM", "SCALAR_FACTOR"]

    def selected(chunk):
        mask = chunk["DGUID"].isin(dguids)
        if not municipal:
            mask &= chunk["Gender"].eq("Total - gender") & chunk["Age group"].eq("All ages")
        return chunk[mask]

    df = read_table(table, usecols=cols + ([] if municipal else ["Gender", "Age group"]), row_filter=selected)
    year = str(max(int(y) for y in df["REF_DATE"]))
    latest = df[df["REF_DATE"] == year].set_index("DGUID", verify_integrity=True)
    if not latest["UOM"].eq("Persons").all() or not latest["SCALAR_FACTOR"].eq("units").all():
        raise ValueError(f"{table}: unexpected population units")
    preliminary = year in preliminary_years(table)
    out = []
    for pid, area in keep.items():
        dguid = area["dguid"]
        if dguid not in latest.index:
            out.append(obs(pid, metric["id"], None, year, area, f"statcan-{table}",
                           note=f"No July 1, {year} estimate for this geography in {table}."))
            continue
        r = latest.loc[dguid]
        value = clean_value(r["VALUE_NUM"], r["STATUS"])
        flags = flags_for(r["STATUS"], r["SYMBOL"])
        if preliminary and value is not None:
            flags.append("preliminary")
        out.append(obs(pid, metric["id"], value, year, area, f"statcan-{table}", flags=flags,
                       note=f"July 1, {year} estimate, {r['GEO']}"))
    if not any(o["value"] is not None for o in out):
        raise ValueError(f"{table}: no matched population values")
    method = ("Matched each principal census subdivision by its 2021 DGUID. Used as headline only outside CMAs and CAs."
              if municipal else "All ages and genders. Matched by 2021 DGUID, using the provincial parts of Ottawa–Gatineau.")
    src = source_record(table, reference_period=f"July 1, {min(df['REF_DATE'])} to {year} (annual); {year} used",
                        transformations=[method], notes=[f"The {year} estimates are preliminary."] if preliminary else [])
    return out, src


def main(places: list[dict]) -> tuple[list[dict], list[dict], list[dict]]:
    metro, source = estimates(places, TABLE)
    cities, city_source = estimates(places, CSD_TABLE)
    standalone = {p["id"] for p in places if not p["geo"].get("cma")}
    metro.extend({**o, "metricId": "pop_estimate"} for o in cities if o["placeId"] in standalone)
    return [METRIC, CSD_METRIC], metro + cities, [source, city_source]
