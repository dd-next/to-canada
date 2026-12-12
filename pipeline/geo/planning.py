"""Build comparable CSD transit shares and statistical regions for the relocation planner."""
import argparse
import csv
import json
import re
import sys
from pathlib import Path

from shapely.geometry import Point, shape

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parent), str(HERE.parent / "housing")]
from common.fetch import fetch, meta_for
from common.statcan import cube_metadata, full_table_csv
from geo.places import CBF, T_CSD_HIER, PRCODE
from housing import mbm
from housing.municipal import API, DIRECTORY

DATA = DIRECTORY.parent
TOTAL = "2603"
TRANSIT = "2607"
NAMES = {"BC": "British Columbia", "AB": "Alberta", "SK": "Saskatchewan", "MB": "Manitoba",
         "ON": "Ontario", "QC": "Quebec", "NB": "New Brunswick", "NS": "Nova Scotia",
         "PE": "Prince Edward Island", "NL": "Newfoundland and Labrador"}


def transit_rows(rows, codes):
    values = {code: {} for code in codes}
    scope = {"DATAFLOW": "STC_CP:DF_CSD(1.3)", "FREQ": "A5", "TIME_PERIOD": "2021", "GEO_LEVEL": "4",
             "GENDER": "1", "STATISTIC": "1", "TOPIC": "17", "RELEASE_DATE": "2022-11-30"}
    for r in rows:
        code, key = r["ALT_GEO_CODE"], r["CHARACTERISTIC"]
        if (code not in values or r["REF_AREA"] != "2021A0005" + code or key not in (TOTAL, TRANSIT)
                or key in values[code] or any(r[k] != v for k, v in scope.items())):
            raise ValueError(f"Unexpected Census commuting record {code}/{key}")
        raw = r["OBS_VALUE"]
        if r["FLAG"] or not raw:
            if r["FLAG"] not in ("x", "F", "..", "...", "X"):
                raise ValueError(f"Review Census flag for {code}/{key}")
            values[code][key] = None
        else:
            values[code][key] = int(raw)
    result = {}
    for code, pair in values.items():
        total, transit = pair[TOTAL], pair[TRANSIT]
        if total is None or transit is None or not total:
            result[code] = None
        elif 0 <= transit <= total:
            result[code] = [transit, total]
        else:
            raise ValueError(f"Invalid commuter counts for {code}")
    return result


def geography(towns):
    places = json.loads((DATA.parents[1] / "public/data/places.json").read_text())
    codes = sorted([p["geo"]["principalCsd"]["id"] for p in places] + list(towns))
    if len(set(codes)) != len(codes):
        raise ValueError("Principal CSDs must be unique")
    results, dates = {}, []
    for start in range(0, len(codes), 35):
        batch = codes[start:start + 35]
        areas = "+".join("2021A0005" + code for code in batch)
        path = fetch(f"{API}/A5.{areas}.1.{TOTAL}+{TRANSIT}.1?format=csv")
        with path.open(encoding="utf-8-sig") as stream:
            results.update(transit_rows(csv.DictReader(stream), batch))
        dates.append(meta_for(path)["retrievedAt"])

    path = fetch(CBF + "/2/query", params={"where": "1=1", "outFields": "*", "outSR": 4326,
                 "f": "geojson", "maxAllowableOffset": 0.0007, "returnGeometry": "true"}, suffix=".geojson")
    regions = json.loads(path.read_text())
    if regions.get("exceededTransferLimit"):
        raise ValueError("Incomplete economic region layer")
    boundaries = [(item["properties"], shape(item["geometry"])) for item in regions["features"]]
    by_csd, names = {}, {}
    for code, town in sorted(towns.items()):
        marker = Point(town["lon"], town["lat"])
        matches = [r for r, polygon in boundaries if polygon.contains(marker)]
        if len(matches) != 1:
            raise ValueError(f"Ambiguous economic region for {code}")
        r = matches[0]
        uid = r["ERUID"]
        if (r["PRUID"] != code[:2] or r["DGUID"] != "2021S0500" + uid
                or not uid.startswith(code[:2]) or PRCODE[code[:2]] != town["province"]):
            raise ValueError(f"Unexpected economic region for {code}")
        by_csd[code] = uid
        names[uid] = r["ERNAME"]
    return {"transit": {"referencePeriod": "2021", "releaseDate": "2022-11-30", "retrievedAt": min(dates),
                        "url": API, "counts": results},
            "economicRegions": {"url": CBF + "/2", "retrievedAt": meta_for(path)["retrievedAt"],
                                "names": dict(sorted(names.items())), "byCsd": by_csd}}


def basket_class(area, pop):
    if area.startswith("2021S0503") and 100000 <= pop < 500000:
        return "population 100,000 to 499,999"
    if area.startswith("2021S0504") and 0 < pop < 100000:
        return "population under 30,000" if pop < 30000 else "population 30,000 to 99,999"
    raise ValueError(f"Review population class for {area}")


def baskets(towns):
    # Use the population of the whole CMA/CA, never the population of its principal CSD.
    path, _, receipt = full_table_csv(T_CSD_HIER)
    links, provinces = {}, {}
    with path.open(encoding="utf-8-sig") as stream:
        for row in csv.DictReader(stream):
            dg = row["DGUID"]
            if not dg:
                continue
            if row["REF_DATE"] != "2021":
                raise ValueError("Review Census geography vintage")
            if re.fullmatch(r"2021S050[34]\d{3}", dg):
                area = dg
                provinces[area] = set()
                pop = int(row["Population and dwelling counts (13): Population, 2021 [1]"])
            elif dg.startswith("2021A0005"):
                code = dg[-7:]
                provinces[area].add(code[:2])
                if code in towns:
                    town = towns[code]
                    if code in links or row["GEO"] != town["name"] or PRCODE[code[:2]] != town["province"]:
                        raise ValueError(f"Unexpected CSD {code}")
                    links[code] = (area, pop, town["province"])
    path, _, data = full_table_csv(mbm.TABLE)
    meta = cube_metadata(mbm.TABLE)
    if not any("CMAs between 100,000 and 499,999" in f["footnotesEn"] for f in meta["footnote"]):
        raise ValueError("Review MBM population classes")
    members = {m["memberNameEn"]: str(m["memberId"]) for d in meta["dimension"]
               if d["dimensionNameEn"] == "Geography" for m in d["member"]}
    latest = meta["cubeEndDate"][:4]
    by_csd, groups = {}, {}
    for code, (area, pop, prov) in sorted(links.items()):
        if len(provinces[area]) != 1:
            continue  # A provincial part cannot be assigned from the total population.
        name = NAMES[prov] + ", " + basket_class(area, pop)
        uid = members[name]
        groups[uid] = {"name": name, "values": {}}
        by_csd[code] = {"area": area, "population": pop, "region": uid}
    with path.open(encoding="utf-8-sig") as stream:
        for row in csv.DictReader(stream):
            if (row["REF_DATE"] != latest or row["Base year"] != mbm.BASE
                    or row["Dollar concept"] != mbm.DOLLARS):
                continue
            if row["DGUID"] and row["DGUID"] in {v["area"] for v in by_csd.values()}:
                raise ValueError("Review a newly named MBM region")
            uid = members[row["GEO"]]
            if uid not in groups:
                continue
            key = mbm.COMPONENTS[row["Component"]]
            values = groups[uid]["values"]
            if (key in values or row["UOM"] != mbm.DOLLARS or row["SCALAR_FACTOR"] != "units"
                    or row["STATUS"] or row["TERMINATED"] or not row["VALUE"].isdigit()):
                raise ValueError(f"Unexpected MBM value {uid}/{key}")
            values[key] = int(row["VALUE"])
    for group in groups.values():
        v = group["values"]
        if set(v) != set(mbm.COMPONENTS.values()) or abs(sum(v.values()) - 2 * v["total"]) > 3:
            raise ValueError(f"Review MBM components for {group['name']}")
    if len(by_csd) != 68:
        raise ValueError("Review changed Census geography coverage before replacing baskets")
    return {"referencePeriod": latest, "releaseDate": meta["releaseTime"][:10], "retrievedAt": data["retrievedAt"],
            "hierarchyRetrievedAt": receipt["retrievedAt"], "referenceHouseholdSize": 4,
            "regions": groups, "byCsd": by_csd}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--baskets-only", action="store_true")
    args = parser.parse_args()
    towns = {p["csduid"]: p for p in json.loads(DIRECTORY.read_text())}
    outputs = {"municipal-baskets.json": baskets(towns)}
    if not args.baskets_only:
        outputs["planning-geography.json"] = geography(towns)
    for filename, snapshot in outputs.items():
        target = DATA / filename
        temporary = target.with_suffix(".tmp")
        temporary.write_text(json.dumps(snapshot, ensure_ascii=False, indent=2) + "\n")
        temporary.replace(target)
