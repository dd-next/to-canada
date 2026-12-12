"""Check the City's census releases and name differences without assigning any profiles."""
import json
import re
import sys
from html import unescape
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from common.contract import PROCESSED
from common.fetch import fetch, meta_for

LISTING = "https://www.winnipeg.ca/census/2021/Alpha/default.asp"


def name_differences(bundle, html):
    if bundle["boundaryVintage"] != "2016" or bundle["boundarySourceId"] != "winnipeg-re9d-6c9j":
        raise ValueError("Expected the 2016 census geography")
    names = [unescape(s).strip() for s in re.findall(
        r'<a\s+href="/Census/2021/Alpha/[A-Z]/[^"]+\.asp">([^<]+)</a>', html, re.I)]
    published = {row["name"]: row["id"] for row in bundle["neighbourhoods"]}
    links = re.findall(r'href="/Census/2021/Alpha/[^"]+"', html, re.I)
    if (len(names) != len(links) or len(names) < len(published) or len(names) != len(set(names))
            or len(published) != len(bundle["neighbourhoods"])):
        raise ValueError("Incomplete or ambiguous neighbourhood listing")
    return {
        "listingCount": len(names),
        "boundaryCount": len(published),
        "identicalNamesOnly": len(published.keys() & set(names)),
        "onlyInListing": sorted(set(names) - published.keys()),
        "onlyInBoundaries": {k: published[k] for k in sorted(published.keys() - set(names))},
    }


def main():
    bundle = json.loads((PROCESSED / "neighbourhoods/winnipeg.json").read_text())
    paths = {"listing": fetch(LISTING)}
    report = name_differences(bundle, paths["listing"].read_text())
    for key, table in (("boundaries", "re9d-6c9j"), ("values", "ckim-fid6")):
        paths[key] = fetch(f"https://data.winnipeg.ca/resource/{table}.json", params={
            "$select": "year,boundary_type,count(*)", "$group": "year,boundary_type"})
        rows = json.loads(paths[key].read_text())
        counts = {row["year"]: int(row["count"]) for row in rows if row["boundary_type"] == "Neighbourhood"}
        if "2016" not in counts or (key == "boundaries" and counts["2016"] != report["boundaryCount"]):
            raise ValueError(f"Unexpected Winnipeg {key} coverage")
        report[key + "RowsByYear"] = dict(sorted(counts.items()))
    report["sources"] = {key: {k: meta_for(path)[k] for k in ("url", "retrievedAt", "sha256")}
                         for key, path in paths.items()}
    print(json.dumps(report, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
