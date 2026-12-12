"""Build the municipal profiles' rental benchmarks without changing the core place model."""
import json
import re
import sys
from contextlib import closing
from pathlib import Path

import openpyxl

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parent)]
import asking
import cmhc
from common.fetch import fetch, fetch_text, meta_for
from common.statcan import cube_metadata, table_url, table_zip
from geo.places import T_CSD_HIER, csd_hierarchy
from housing.municipal import DIRECTORY

OUTPUT = DIRECTORY.with_name("municipal-rents.json")
PROVINCES = {
    "BC": "British Columbia", "AB": "Alberta", "SK": "Saskatchewan", "MB": "Manitoba",
    "ON": "Ontario", "QC": "Québec", "NB": "New Brunswick", "NS": "Nova Scotia",
    "PE": "Prince Edward Island", "NL": "Newfoundland and Labrador",
}
# Direct census subdivisions identified by both name and legal type. Yarmouth
# and Lunenburg towns are distinct from the municipal districts in the survey.
MUNICIPAL_ROWS = {"5931020": "Whistler DM", "5929011": "Sechelt DM", "2403005": "Gaspé V"}
ASKING_UNITS = {name: asking.METRIC_IDS[key] for key, name in asking.UNIT_TYPES.items()}
ASKING_UNITS.update({name: key for key, name in asking.HOUSES.items()})


def number(raw, rate=False):
    text = str(raw)
    if not re.fullmatch(r'\d+\.\d' if rate else r'\d+|\d{1,3}(?:,\d{3})+', text):
        raise ValueError(f"Unexpected survey number {text!r}")
    if rate and float(text) > 100:
        raise ValueError(f"Invalid vacancy rate {text}")
    return float(text) if rate else int(text.replace(",", ""))


def cell(row, index, rate=False):
    value, quality = row[index:index + 2]
    if value == "**" and quality is None:
        return {"value": None, "quality": "**"}
    if quality not in ("a", "b", "c", "d"):
        raise ValueError(f"Unexpected CMHC quality code {quality!r} for {value!r}")
    return {"value": number(value, rate), "quality": quality}


def find_row(rows, name):
    matches = [row for row in rows if row[0] == name]
    if len(matches) != 1:
        raise ValueError(f"Expected one survey centre named {name}, found {len(matches)}")
    return matches[0]


def provincial_tables(book, province, period):
    """Verify the indicator, bedroom groups and current October columns before indexing them."""
    tables = []
    for key, title, span, offset in (
        ("1.1.1", "Private Apartment Vacancy Rates (%)", 5, 2),
        ("1.1.2", "Private Apartment Average Rents ($)", 4, 2),
        ("1.1.3", "Number of Private Apartment Units in the Universe", 2, 1),
    ):
        rows = list(book["Table " + key].values)
        expected = f"{key} {title}, by Bedroom Type - {province} 10,000+"
        if rows[2][0] != expected or rows[6][0] != "Centre":
            raise ValueError(f"Unexpected CMHC table for {province}: {rows[2][0]}")
        for n, (group, _) in enumerate(cmhc.GROUPS):
            start = 1 + n * span
            if rows[5][start] != group or rows[6][start + offset] != period:
                raise ValueError(f"Missing {group} for {period} in {expected}")
        if not any("based on the 2021 census geographic definitions" in str(r[0]) for r in rows):
            raise ValueError(f"Review changed survey boundaries for {province}")
        tables.append(rows[7:])
    return tables


def stock_record(tables, centre):
    vacancy, rent, units = [find_row(rows, centre) for rows in tables]
    return {
        "centre": centre,
        "units": number(units[10]),
        "stock": {key: cell(rent, 3 + i * 4) for i, (_, key) in enumerate(cmhc.GROUPS)},
        "vacancy": cell(vacancy, 23, rate=True),
    }


def turnover_record(rows, centre, period):
    if rows[1][0] != "6.0 Average Rent for Turnover and Non-turnover Units" or rows[9][0] != "Centre":
        raise ValueError("Unexpected CMHC turnover table")
    row = find_row(rows[10:], centre)
    result = {}
    for start, heading, key in [(10, "Turnover units", "changed"), (32, "Non-turnover units", "unchanged")]:
        if (rows[6][start] != heading or rows[7][start + 1] != "2 Bedroom"
                or rows[8][start] != "Average rent ($)" or rows[9][start + 2] != period):
            raise ValueError(f"Review CMHC two-bedroom turnover columns for {period}")
        result[key] = cell(row, start + 2)
    return result


def advertised_rents(rows, area, ref):
    result = {}
    for row in rows:
        if (row["REF_DATE"] != ref or row["GEO"] != area + ", Census metropolitan area (CMA)"
                or row["Estimates"] != asking.ASKING or row["UOM"] != "Dollars"
                or row["SCALAR_FACTOR"] != "units" or row["SYMBOL"] or row["TERMINATED"]):
            raise ValueError(f"Unexpected StatCan rent series for {area}")
        unit, status, value = ASKING_UNITS[row["Rental unit type"]], row["STATUS"], row["VALUE"]
        if unit in result or status not in ("", "E", "..") or (status == "..") != (value == ""):
            raise ValueError(f"Duplicate or unexpected StatCan rent for {area}/{unit}")
        result[unit] = {"value": number(value) if value else None, "quality": status}
    if result.keys() != set(ASKING_UNITS.values()):
        raise ValueError(f"Incomplete StatCan rents for {area}")
    return result


def build():
    places = json.loads(DIRECTORY.read_text(encoding="utf-8"))
    hierarchy = csd_hierarchy().set_index("csduid", verify_integrity=True)
    catalogue = cmhc.discover_catalog(fetch_text(cmhc.LANDING, max_age_days=1))
    year = catalogue["edition"]
    period = f"Oct-{year % 100:02d}"
    if not catalogue["releaseDate"]:
        raise ValueError("CMHC catalogue has no publication date")
    metadata = cube_metadata(asking.TABLE)
    ref = metadata["cubeEndDate"][:7]
    ads = asking.load()
    if ads.REF_DATE.max() != ref:
        raise ValueError("StatCan rent table and catalogue periods differ")
    ads = ads[(ads.REF_DATE == ref) & (ads.Estimates == asking.ASKING)]

    records, files = {}, {}

    def workbook(code, slug):
        url = catalogue["base"].format(slug=slug)
        path = fetch(url, max_age_days=1)
        files[code] = {"url": url, "retrieved": meta_for(path)["retrievedAt"][:10]}
        return closing(openpyxl.load_workbook(path, read_only=True, data_only=True))

    with workbook("CA", "canada") as book:
        turnover = list(book["Table 6.0"].values)
    for province, title in PROVINCES.items():
        slug = {"QC": "quebec", "NL": "newfoundland-labrador"}.get(province, title.lower().replace(" ", "-"))
        with workbook(province, slug) as book:
            tables = provincial_tables(book, title, period)
        for place in places:
            if place["province"] != province:
                continue
            code = place["csduid"]
            if code in hierarchy.index:
                link = hierarchy.loc[code]
                dguid = link.cma_dguid
                if (link.csd_dguid != "2021A0005" + code or link.csd_name != place["name"]
                        or not re.fullmatch(r"2021S050[34]\d{3}", dguid)):
                    raise ValueError(f"Invalid 2021 census hierarchy for {code}")
                suffix = " CMA" if dguid.startswith("2021S0503") else " CA"
                centre = link.cma_name + suffix
                if centre == "Portage la Prairie CA":
                    centre = "Portage La Prairie CA"
            elif code in MUNICIPAL_ROWS:
                dguid, centre = "2021A0005" + code, MUNICIPAL_ROWS[code]
            else:
                continue
            record = stock_record(tables, centre)
            record.update(province=province, censusDguid=dguid)
            if code == "1314014":
                # The two provincial workbooks split this cross-border census area.
                record["coverage"] = "New Brunswick workbook"
            if dguid.startswith("2021S0503"):
                record["asking"] = advertised_rents(ads[ads.DGUID == dguid].to_dict("records"), centre.removesuffix(" CMA"), ref)
                record["turnover2br"] = turnover_record(turnover, centre, period)
            records[code] = record
    if len(records) != 72:
        raise ValueError("Review changed CMHC centre coverage before replacing the snapshot")
    return {
        "geography": {"url": table_url(T_CSD_HIER), "retrieved": table_zip(T_CSD_HIER)[1]["retrievedAt"][:10]},
        "asking": {"url": table_url(asking.TABLE), "period": asking.quarter_label(ref),
                   "released": metadata["releaseTime"][:10], "retrieved": table_zip(asking.TABLE)[1]["retrievedAt"][:10]},
        "cmhc": {"url": cmhc.LANDING, "period": f"{year}-10", "released": catalogue["releaseDate"], "files": files},
        "byCsd": records,
    }


if __name__ == "__main__":
    snapshot = build()
    OUTPUT.write_text(json.dumps(snapshot, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
