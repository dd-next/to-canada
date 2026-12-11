"""Exact, province-scoped joins for IRCC school names and campus localities."""
from __future__ import annotations

import csv
import json
import re
import unicodedata
from collections import Counter, defaultdict
from dataclasses import dataclass
from pathlib import Path

from common.statcan import full_table_csv, table_url
from geo.places import PRCODE, T_CSD_ALL, T_CSD_HIER, csd_hierarchy
from study.dli import DLI_URL
from study.source_receipts import source_error, source_input

ALIASES = Path(__file__).with_name("aliases.json")


def normalize(value: str) -> str:
    text = value.casefold().replace("’", "").replace("'", "").replace("&", " and ")
    text = "".join(ch for ch in unicodedata.normalize("NFKD", text) if not unicodedata.combining(ch))
    return " ".join(re.findall(r"[^\W_]+", text))


class SchoolNames:
    """Names are indexed only in provinces where IRCC actually publishes that name."""

    def __init__(self, rows: list[dict], aliases: list[dict]):
        self.exact = defaultdict(set)
        for row in rows:
            self.exact[(row["province"], normalize(row["name"]))].add(row["dliNumber"])
        self.aliases = {}
        for alias in aliases:
            province, number = alias["province"], alias["dliNumber"]
            official = self.exact.get((province, normalize(alias["directoryName"])), set())
            key = province, normalize(alias["workbookName"])
            if not alias["reason"] or key in self.aliases:
                raise ValueError(f"Invalid or duplicate reviewed institution alias: {key}")
            # A later directory can remove or reassign a name. Do not carry its old link forward.
            if official == {number}:
                self.aliases[key] = number

    def match(self, province: str | None, name: str, *, allow_aliases: bool = True) -> tuple[str, list[str]]:
        key = province, normalize(name)
        matches = sorted(self.exact.get(key, ()))
        if matches:
            return ("exact" if len(matches) == 1 else "ambiguous"), matches
        if allow_aliases and key in self.aliases:
            return "alias", [self.aliases[key]]
        return "unmatched", []


def assign_types(schools: list[dict], matcher: SchoolNames, workbook: list[tuple]) -> dict:
    by_school = defaultdict(lambda: defaultdict(set))
    unmatched, ambiguous = [], []
    for province, name, kind in sorted(set(workbook), key=lambda r: (r[0] or "", r[1], r[2])):
        status, numbers = matcher.match(province, name, allow_aliases=False)
        if status == "exact":
            by_school[numbers[0]][province].add(kind)
        else:
            entry = {"province": province, "name": name, "institutionType": kind}
            if numbers:
                ambiguous.append({**entry, "candidateDliNumbers": numbers})
            else:
                unmatched.append(entry)
    missing = []
    for school in schools:
        evidence = by_school[school["dliNumber"]]
        types = set().union(*evidence.values())
        if len(types) == 1 and types != {"Not Stated"} and set(evidence) == set(school["provinces"]):
            school["institutionType"] = next(iter(types))
        else:
            school["institutionType"] = None
            missing.append({"dliNumber": school["dliNumber"], "name": school["name"], "provinces": school["provinces"],
                            "matchedTypesByProvince": {p: sorted(t) for p, t in sorted(evidence.items())}})
    return {"unmatchedInstitutionNames": unmatched, "ambiguousInstitutionNames": ambiguous,
            "schoolsWithoutInstitutionType": missing}


def place_geo(place: dict) -> dict:
    geography = place["geo"]
    return geography.get("cmaPart") or geography.get("cma") or geography["principalCsd"]


@dataclass(frozen=True)
class Location:
    csd_id: str | None
    place_id: str | None
    status: str
    candidates: tuple[str, ...]
    possible_places: tuple[str, ...]


class Geography:
    def __init__(self, subdivisions, hierarchy, places, aliases, city_components=()):
        self.by_name = defaultdict(set)
        self.province = {}
        for csd_id, name in subdivisions:
            province = PRCODE[csd_id[:2]]
            self.province[csd_id] = province
            # Some CSDs have an official English / French pair.
            for label in (name, *name.split(" / ")):
                self.by_name[province, normalize(label)].add(csd_id)
        self.place_by_csd = {}
        self.places_by_province = defaultdict(set)
        members = defaultdict(set)
        for csd_id, cma_dguid in hierarchy:
            if csd_id not in self.province:
                raise source_error("The CMA hierarchy contains an unrecognized CSD.",
                                   (f"statcan-{T_CSD_HIER}", table_url(T_CSD_HIER)),
                                   (f"statcan-{T_CSD_ALL}", table_url(T_CSD_ALL)),
                                   detail=f"CMA hierarchy contains an unrecognized CSD: {csd_id}")
            members[cma_dguid].add(csd_id)
        for place in places:
            geo, province = place["geo"], place["province"]
            if "cma" in geo:
                ids = members[geo["cma"]["dguid"]]
                if geo.get("cmaPart"):
                    ids = {c for c in ids if self.province[c] == province}
            else:
                ids = {geo["principalCsd"]["id"]}
            if geo["principalCsd"]["id"] not in ids:
                raise ValueError(f"Census hierarchy omits the principal CSD for {place['id']}")
            for csd_id in ids:
                if csd_id in self.place_by_csd or csd_id not in self.province:
                    raise ValueError(f"Unrecognized CSD or overlapping place geographies: {csd_id}")
                self.place_by_csd[csd_id] = place["id"]
                self.places_by_province[self.province[csd_id]].add(place["id"])
        self.aliases = {}
        for alias in aliases:
            key = alias["province"], normalize(alias["city"])
            csd_id = alias["csdId"]
            if self.province.get(csd_id) != key[0] or not alias["reason"] or key in self.aliases:
                raise ValueError(f"Invalid or duplicate reviewed city alias: {key}")
            self.aliases[key] = csd_id
        self.city_components = {}
        for record in city_components:
            key = record["province"], normalize(record["publishedCity"])
            cities = record["cities"]
            if len(cities) < 2 or key in self.city_components or not record["reason"]:
                raise ValueError(f"Invalid reviewed multi-city label: {key}")
            self.city_components[key] = cities

    def components(self, province: str, published: str) -> list[str]:
        key = province, normalize(published)
        if key in self.city_components:
            return self.city_components[key]
        if key in self.aliases or key in self.by_name:
            return [published]
        return [c.strip() for c in re.split(r"[,;/\n]+", published) if c.strip()] or [""]

    def locate(self, province: str, city: str) -> Location:
        key = province, normalize(city)
        ids = (self.aliases[key],) if key in self.aliases else tuple(sorted(self.by_name.get(key, ())))
        if not ids:
            return Location(None, None, "unresolved", (), tuple(sorted(self.places_by_province[province])))
        places = {self.place_by_csd.get(c) for c in ids}
        possible = tuple(sorted(p for p in places if p))
        # A municipality can be ambiguous while its CMA is known (both Langleys are in Vancouver).
        place_id = next(iter(places)) if len(places) == 1 else None
        if len(ids) > 1:
            return Location(None, place_id, "ambiguous", ids, possible)
        return Location(ids[0], place_id, "matched" if place_id else "outside_coverage", ids, possible)


def read_geography(places: list[dict], aliases: dict) -> Geography:
    with source_input(f"statcan-{T_CSD_ALL}", table_url(T_CSD_ALL), "The Census subdivision names and codes could not be verified."):
        path, _, _ = full_table_csv(T_CSD_ALL)
        with path.open(encoding="utf-8-sig", newline="") as handle:
            rows = [(r["DGUID"][-7:], r["GEO"]) for r in csv.DictReader(handle)
                    if re.fullmatch(r"2021A0005\d{7}", r["DGUID"])]
        if not rows or any(csd[:2] not in PRCODE or not name for csd, name in rows):
            raise ValueError("Missing or invalid census subdivisions in the official table")
    with source_input(f"statcan-{T_CSD_HIER}", table_url(T_CSD_HIER), "The Census metropolitan area hierarchy could not be verified."):
        hierarchy = csd_hierarchy()[["csduid", "cma_dguid"]].itertuples(index=False, name=None)
    return Geography(rows, hierarchy, places, aliases["geography"], aliases["cityComponents"])


def read_aliases() -> dict:
    return json.loads(ALIASES.read_text(encoding="utf-8"))


def catalogue(rows: list[dict], geography: Geography, updated: str, retrieved: str) -> tuple[list, dict, dict]:
    grouped = defaultdict(list)
    locations = {}
    city_schools = defaultdict(set)
    for row in rows:
        grouped[row["dliNumber"]].append(row)
    schools = []
    for number, entries in sorted(grouped.items()):
        names = Counter(e["name"] for e in entries)
        ordered_names = sorted(names, key=lambda name: (-names[name], name.casefold(), name))
        provinces = sorted({e["province"] for e in entries})
        ownership = {e["publicPrivate"] for e in entries}
        if len(ownership) != 1:
            raise source_error("The IRCC directory contains conflicting public/private status for a DLI.",
                               ("ircc-dli", DLI_URL), detail=f"Conflicting public/private status for {number}: {ownership}")
        programs = []
        campuses = []
        for entry in entries:
            for program in entry["pgwpPrograms"]:
                if program not in programs:
                    programs.append(program)
            for city in geography.components(entry["province"], entry["city"]):
                key = entry["province"], city
                if key not in locations:
                    locations[key] = geography.locate(*key)
                loc = locations[key]
                city_schools[key].add(number)
                campuses.append({"province": entry["province"], "city": city, "sourceCity": entry["city"],
                                 "campus": entry["campus"], "institutionName": entry["name"],
                                 "csdId": loc.csd_id, "placeId": loc.place_id, "matchStatus": loc.status,
                                 "pgwpListed": entry["pgwpListed"], "pgwpPrograms": entry["pgwpPrograms"]})
        schools.append({"dliNumber": number, "name": ordered_names[0], "names": ordered_names,
                        "province": provinces[0] if len(provinces) == 1 else None, "provinces": provinces,
                        "publicPrivate": ownership.pop(), "institutionType": None,
                        "pgwpListed": any(c["pgwpListed"] for c in campuses), "pgwpPrograms": programs,
                        "sourceUpdated": updated, "retrievedAt": retrieved, "campuses": campuses})
    schools.sort(key=lambda s: (s["name"].casefold(), s["dliNumber"]))
    report = {"unresolvedCities": [], "ambiguousCities": [], "outsideCoverage": [],
              "schoolsWithMultipleProvinces": [
                  {"dliNumber": s["dliNumber"], "name": s["name"],
                   "citiesByProvince": {p: sorted({c["city"] for c in s["campuses"] if c["province"] == p})
                                       for p in s["provinces"]}}
                  for s in schools if len(s["provinces"]) > 1]}
    for (province, city), loc in sorted(locations.items()):
        detail = {"province": province, "city": city, "dliNumbers": sorted(city_schools[province, city])}
        if loc.status == "unresolved":
            report["unresolvedCities"].append(detail)
        elif loc.status == "ambiguous":
            report["ambiguousCities"].append({**detail, "candidateCsdIds": list(loc.candidates),
                                             "candidatePlaceIds": list(loc.possible_places), "placeId": loc.place_id,
                                             "outsideCoveragePossible": any(c not in geography.place_by_csd for c in loc.candidates)})
        elif loc.status == "outside_coverage":
            report["outsideCoverage"].append({**detail, "csdId": loc.csd_id})
    return schools, locations, report
