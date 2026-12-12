"""Build the study snapshot. Run python3 -I pipeline/study/run.py from the repository root."""
from __future__ import annotations

from collections import Counter, defaultdict
import json
import os
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from common.contract import PROCESSED, load_places, obs, validate, write_processed
from common.statcan import table_url, table_zip
from geo.places import T_CSD_ALL, T_CSD_HIER
from study import detailed_fields, dli, fields, matching, municipal, occupation_fields, outcomes, permits, policy, tuition
from study.source_receipts import source_input

DLI_ID = "ircc-dli"
TOTAL = "study_dli_count"
PGWP = "study_dli_pgwp_count"


def observations(schools, locations, places, updated):
    known = defaultdict(set)
    possible = defaultdict(set)
    for school in schools:
        for campus in school["campuses"]:
            loc = locations[(campus["province"], campus["city"])]
            for metric in ([TOTAL, PGWP] if campus["pgwpListed"] else [TOTAL]):
                if loc.place_id:
                    known[loc.place_id, metric].add(school["dliNumber"])
                else:
                    for place_id in loc.possible_places:
                        possible[place_id, metric].add(school["dliNumber"])
    result = []
    for place in places:
        for metric in (TOTAL, PGWP):
            key = place["id"], metric
            count = len(known[key])
            uncertain = possible[key] - known[key]
            flags, note = [], None
            if uncertain:
                # Unknown locations could add institutions. A false zero would hide the gap.
                flags = ["use_with_caution"] if count else ["not_available"]
                note = ("The count covers matched campus locations. Unresolved city labels in the match report "
                        "could place additional institutions here.")
            value = count if count or not uncertain else None
            result.append(obs(place["id"], metric, value, updated, matching.place_geo(place), DLI_ID, flags, note))
    return result


def metrics():
    common = {"category": "study", "higherIs": "neutral", "unit": "count", "decimals": 0, "geoLevel": "cma",
              "periodType": "period", "sourceIds": [DLI_ID, f"statcan-{T_CSD_HIER}", f"statcan-{T_CSD_ALL}",
                                                  "nrcan-cgn-study", "statcan-cbf-2021"],
              "basis": "Distinct IRCC DLI numbers with a published campus city in the measured geography",
              "comparabilityNote": "Ottawa and Gatineau use their respective provincial CMA parts. Iqaluit uses "
                                   "its city. Additional profiles use 2021 municipalities. Some city names remain unresolved."}
    return [{**common, "id": TOTAL, "label": "Designated learning institutions", "shortLabel": "DLIs",
             "description": "Post-secondary institutions listed by IRCC with a campus city in this area.",
             "mapLayer": False},
            {**common, "id": PGWP, "label": "DLIs listed as offering PGWP-eligible programs",
             "shortLabel": "DLIs with listed PGWP programs",
             "description": "Institutions with a campus city in this area on IRCC’s PGWP list. "
                            "Check the individual program against the official requirements.",
             "mapLayer": True}]


def sources(updated, retrieved, url, type_source, alias_source):
    directory = {"id": DLI_ID, "title": "Designated learning institutions list", "publisher": dli.PUBLISHER,
                 "url": dli.DLI_URL, "downloadUrl": url, "releaseDate": updated, "retrievedAt": retrieved,
                 "referencePeriod": updated, "licence": "Government of Canada website terms and conditions",
                 "attribution": "Source: Immigration, Refugees and Citizenship Canada, Designated learning institutions list.",
                 "transformations": ["Read the common source declared in the all-school and PGWP tabs. "
                                     "Keep the official eligible-programs cell and details link at each campus.",
                                     "Count a DLI number once per place, using cities on its own listed rows "
                                     "for the PGWP count. Match component cities to 2021 census subdivisions."],
                 "notes": ["IRCC assesses individual programs and applicants against its PGWP requirements.",
                           "Published campus labels may list several sites with one city. The counts use IRCC’s City "
                           "column. The catalogue preserves the original campus and city text."], "status": "ok"}
    census = {s["id"]: s for s in json.loads((PROCESSED / "geo/sources.json").read_text(encoding="utf-8"))}
    result = [directory, type_source, alias_source]
    for table, method in ((T_CSD_ALL, "Index 2021 CSD names by province, including municipalities outside CMAs/CAs."),
                          (T_CSD_HIER, "Assign each campus CSD to its 2021 CMA/CA or provincial part.")):
        record = census[f"statcan-{table}"]
        with source_input(f"statcan-{table}", table_url(table), "The Census table download could not be verified."):
            _, meta = table_zip(table)
            retrieved_at = meta["retrievedAt"]
        result.append({**record, "retrievedAt": retrieved_at, "transformations": [*record["transformations"], method]})
    return result


def census_snapshot(rebuild):
    destination = PROCESSED / "study"
    path, source_path = destination / "occupation-fields.json", destination / "sources.json"
    if not rebuild and path.is_file() and source_path.is_file():
        census = json.loads(path.read_text(encoding="utf-8"))
        required = {"statcan-98-10-0447-01", "statcan-cip-2021-alternative"}
        records = [s for s in json.loads(source_path.read_text(encoding="utf-8")) if s["id"] in required]
        if {s["id"] for s in records} == required and census.get("period") == "2021":
            occupation_fields.validate_noc_inventory(census, json.loads((PROCESSED / "work/occupations.json").read_text()))
            return census, records
    if not rebuild and os.environ.get("NORTHWARD_REFRESH") == "1":
        raise ValueError("The static Census slice needs rebuilding with npm run study:refresh:census before weekly refresh.")
    census, records = occupation_fields.build()
    occupation_fields.validate_noc_inventory(census, json.loads((PROCESSED / "work/occupations.json").read_text()))
    return census, records


def build(rebuild_census=False):
    updated, retrieved, rows, data_url = dli.read_directory()
    workbook, type_source = dli.read_types()
    places = load_places()
    aliases = matching.read_aliases()
    extra = municipal.places()
    geography = matching.read_geography([*places, *extra], aliases)
    schools, locations, report = matching.catalogue(rows, geography, updated, retrieved)
    names = matching.SchoolNames(rows, aliases["institutionNames"])
    report.update(matching.assign_types(schools, names, workbook))
    observations_by_place = observations(schools, locations, places, updated)
    status_counts = Counter(loc.status for loc in locations.values())
    meta = {"sourceId": DLI_ID, "sourceUpdated": updated, "retrievedAt": retrieved}
    summary = {"sourceRows": len(rows), "dliNumbers": len(schools), "pgwpDliNumbers": sum(s["pgwpListed"] for s in schools),
               "campusLocations": sum(len(s["campuses"]) for s in schools),
               "uniqueProvinceCityLabels": len(locations), "cityLabelsByStatus": dict(sorted(status_counts.items())),
               "dliNumbersInCoverage": sum(any(c["placeId"] for c in s["campuses"]) for s in schools),
               "placeIdsWithCampuses": sorted({loc.place_id for loc in locations.values() if loc.place_id}),
               "schoolsWithInstitutionType": sum(s["institutionType"] is not None for s in schools)}
    records, policy_sources = policy.build()
    directory, field_sources, field_report = fields.build()
    occupations, census_sources = census_snapshot(rebuild_census)
    details, detail_source = detailed_fields.snapshot(occupations["byNoc"], rebuild_census)
    population = [o for o in json.loads((PROCESSED / "geo/observations.json").read_text(encoding="utf-8"))
                  if o["metricId"] == "pop_estimate"]
    municipal_pop, population_source = municipal.population(extra)
    flows = permits.build(schools, updated, [*places, *extra], [*population, *municipal_pop],
                          institution_inventory=(workbook, type_source), geography=geography,
                          insight_ids={p["id"] for p in places})
    by_place = flows["bundle"]["byPlace"]
    additional = {p["id"]: by_place.pop(p["id"]) for p in extra}
    flows["bundle"]["municipal"] = municipal.pack(additional)
    supplemental = [*observations(schools, locations, extra, updated),
                    *(o for o in flows["observations"] if o["placeId"] in additional)]
    summary["municipalProfiles"] = len(extra)
    summary["municipalPermitProfiles"] = sum(bool(f["includedSchools"]) for f in additional.values())
    fees = tuition.build(directory)
    earnings = outcomes.build(directory)
    return {"municipal": supplemental, "detailed-fields": details,
            "pgwp-fields": directory, "occupation-fields": occupations, "schools": {**meta, "schools": schools},
            "tuition": fees["bundle"], "student-budget": fees["budget"], "outcomes": earnings["bundle"],
            "permits": flows["bundle"], "insights": flows["insights"],
            "match-report": {**meta, "institutionTypeSourceId": dli.TYPE_ID, "summary": summary,
                             "fields": field_report, "permits": flows["report"],
                             "tuition": fees["report"], "outcomes": earnings["report"], **report},
            "policies": records, "metrics": [*metrics(), *flows["metrics"]],
            "observations": [*observations_by_place, *(o for o in flows["observations"] if o["placeId"] in by_place)],
            "sources": [*sources(updated, retrieved, data_url, type_source, aliases["geographySourceRecord"]),
                        population_source, detail_source, *policy_sources, *field_sources, *census_sources, *flows["sources"], *fees["sources"], *earnings["sources"]]}


def main():
    outputs = build(rebuild_census="--rebuild-census" in sys.argv)
    # Complete all source reads, joins and contract checks before replacing any previous snapshot.
    for name, value in outputs.items():
        problems = validate(name, value)
        if problems:
            raise ValueError(f"study/{name}: {problems[:5]}")
    for name, value in outputs.items():
        write_processed("study", name, value)
    print(json.dumps(outputs["match-report"]["summary"], ensure_ascii=False))


if __name__ == "__main__":
    main()
