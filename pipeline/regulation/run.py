"""Build data/processed/regulation/{regulation,sources}.json from the curated, citation-carrying
pipeline/regulation/records.json and professions.json.

Usage (repository root):
    python3 -I pipeline/regulation/run.py            # offline build from records.json
    python3 -I pipeline/regulation/run.py --verify   # also fetch every source URL (honest user agent,
                                                     # cached) and record whether it answered

Both inputs hold hand-read facts (each tied to a source id and the official page read on the
source review date). Nothing here scrapes Job Bank; sites that refuse automated requests are recorded as
such and never worked around.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(HERE.parent))
from common.contract import PROCESSED  # noqa: E402

SRC_FILE = HERE / "records.json"
PROFESSIONS = HERE / "professions.json"
OUT = PROCESSED / "regulation"
OCC = PROCESSED / "work" / "occupations.json"

STATUSES = ("regulated", "not_regulated", "varies", "unknown")
REQUIREMENTS = ("licence", "registration", "certification", "classification", "qualification",
                "compulsory_trade", "mandatory_training", "title_protection", "listing", "none")
LICENCE = "Publisher website content. Short factual paraphrases with a link to the original page."


def trade_sets(src: dict, by_id: dict) -> list[dict]:
    """Expand only explicitly reviewed trade/province pairs. NOC groups can span other roles."""
    groups = []
    for trade in src["trades"]:
        jurisdictions = {}
        for code in trade["jurisdictions"]:
            route = src["tradeRoutes"][code]
            regulator = by_id[route["sourceId"]]
            evidence = [by_id[sid] for sid in route["evidence"]]
            if any(s["automatedAccess"] != "ok" for s in [regulator, *evidence]):
                raise ValueError(f"Trade route requires readable sources for {code}")
            details = {k: route[k] for k in ("rule", "recognition", "exams", "fees", "timing")}
            if code == "AB":
                details["fees"] += " " + trade.get("practicalFeeAB", "Confirm any additional practical assessment costs.")
            details["sources"] = [{"id": "reg-" + s["id"], "title": s["title"], "url": s["url"],
                                   "lastChecked": s["retrievedAt"]} for s in evidence]
            jurisdictions[code] = {
                "sourceId": regulator["id"], "tradeRoute": details,
                "regulator": {"name": regulator["publisher"], "url": regulator["url"]},
            }
        groups.append({
            "id": "trade-" + trade["noc"], "group": trade["trade"], "nocs": [trade["noc"]],
            "variant": "trade-" + trade["noc"], "variantLabel": trade["trade"],
            "commonNotes": "Only the named trade is covered here. Other jobs in this NOC group may have different rules.",
            "byJurisdiction": jurisdictions, "status": "regulated", "requirement": "compulsory_trade",
        })
    return groups


def build(verify: bool = False) -> tuple[dict, list[dict]]:
    src = json.loads(SRC_FILE.read_text())
    reviewed = json.loads(PROFESSIONS.read_text())
    as_of = max(src["asOf"], reviewed["reviewedAt"])
    for sid, source in reviewed["sources"].items():
        src["sources"].append({"id": sid, "automatedAccess": "ok", "retrievedAt": reviewed["reviewedAt"], **source})
    pathways = reviewed["pathways"]
    juris = src["jurisdictions"]
    titles = {o["noc"]: o["title"] for o in json.loads(OCC.read_text())}
    by_id = {s["id"]: s for s in src["sources"]}

    if len(by_id) != len(src["sources"]):
        raise ValueError("Duplicate regulation source")
    for source in by_id.values():
        source.setdefault("retrievedAt", src["defaultChecked"])

    access: dict[str, str] = {}
    if verify:
        from common.fetch import fetch, FetchError
        for s in src["sources"]:
            try:
                fetch(s["url"], max_age_days=7, retries=1, timeout=40)
                access[s["id"]] = "ok"
            except FetchError as e:
                access[s["id"]] = "refused" if "HTTP 403" in str(e) or "HTTP 401" in str(e) else "failed"

        for route in src["tradeRoutes"].values():
            for sid in [route["sourceId"], *route["evidence"]]:
                if access[sid] != "ok":
                    raise ValueError(f"Could not verify trade source {sid}. Review before rebuilding.")

        # A reachability probe never establishes the current law or changes a review date.
        failures = [sid for sid in reviewed["sources"] if access[sid] != "ok"]
        if failures:
            raise ValueError(f"Review the last successful snapshot before replacing it: {failures}")

    trades = trade_sets(src, by_id)
    for trade in trades:
        additions = reviewed["trades"].get(trade["nocs"][0], {})
        if additions.keys() & trade["byJurisdiction"].keys():
            raise ValueError("Competing trade pathways require review")
        trade["byJurisdiction"].update(additions)
    groups = src["recordSets"] + trades + reviewed["recordSets"]
    evidence = {sid for route in src["tradeRoutes"].values() for sid in route["evidence"]}
    for pathway in pathways.values():
        if not pathway["evidence"] or any(by_id[sid]["automatedAccess"] != "ok" for sid in pathway["evidence"]):
            raise ValueError(f'Pathway requires readable evidence: {pathway["title"]}')
        evidence.update(pathway["evidence"])
        pathway["evidence"] = ["reg-" + sid for sid in pathway["evidence"]]
    records = []
    for rs in groups:
        for noc in rs["nocs"]:
            for j, f in rs["byJurisdiction"].items():
                f = {**{k: rs[k] for k in ("status", "requirement") if k in rs}, **f}
                s = by_id[f["sourceId"]]
                rec = {"noc": noc, "jurisdiction": j, "status": f["status"], "requirement": f.get("requirement")}
                if rs.get("variant"):
                    rec["variant"] = rs["variant"]
                if f.get("regulator"):
                    rec["regulator"] = {**f["regulator"], "url": f["regulator"].get("url", s["url"])}
                if f.get("pathways"):
                    if set(f["pathways"]) - pathways.keys():
                        raise ValueError(f"Missing guidance for {noc}/{j}")
                    rec["pathways"] = f["pathways"]
                if f.get("supporting"):
                    evidence.update(f["supporting"])
                    rec["supporting"] = ["reg-" + sid for sid in f["supporting"]]
                titles_p = f["protectedTitles"] if "protectedTitles" in f else rs.get("protectedTitles")
                if titles_p and f["status"] != "unknown":
                    rec["protectedTitles"] = titles_p
                if f.get("internationalRoute"):
                    rec["internationalRoute"] = f["internationalRoute"]
                if "tradeRoute" in f:
                    rec["tradeRoute"] = f["tradeRoute"]
                notes = f.get("notes")
                if notes:
                    rec["notes"] = notes
                rec.update(sourceId=f["sourceId"], sourceUrl=s["url"], sourceRead=s["automatedAccess"] == "ok",
                           lastChecked=s["retrievedAt"], groupId=rs["id"])
                records.append(rec)

    occ = []
    for rs in groups:
        covered = sorted(rs["byJurisdiction"], key=juris.index)
        for noc in rs["nocs"]:
            occ.append({"noc": noc, "title": titles.get(noc), "group": rs["group"], "groupId": rs["id"],
                        **({"variant": rs["variant"], "variantLabel": rs.get("variantLabel")} if rs.get("variant") else {}),
                        "note": rs.get("commonNotes"), "jurisdictionsCovered": covered,
                        "jurisdictionsNotResearched": [j for j in juris if j not in covered]})

    used = sorted({r["sourceId"] for r in records} | evidence | {s["id"] for s in src["sources"] if s["automatedAccess"] == "refused"})
    sources = []
    for sid in used:
        s = by_id[sid]
        read = s["retrievedAt"]
        acc = s["automatedAccess"]
        notes = [s["note"]] if s.get("note") else []
        if acc == "refused" and not notes:
            notes.append("Automated request refused; not worked around.")
        sources.append({
            "id": f"reg-{sid}", "title": s["title"], "publisher": s["publisher"], "url": s["url"],
            "retrievedAt": read, "referencePeriod": s.get("referencePeriod", f"Page read on {read}")
            if acc != "refused" else f"Page requested on {read}; refused automated access",
            "geographyLabel": s["geographyLabel"], "licence": s.get("licence", LICENCE),
            "attribution": f"Source: {s['publisher']}, {s['url']}",
            "transformations": ["Facts paraphrased by hand; no requirement, fee or timeline added beyond the page."],
            "notes": notes, "status": "ok" if acc in ("ok", "unchecked") else "partial",
        })
    sources.append({
        "geographyLabel": by_id["cicic-dop"]["geographyLabel"],
        "id": "reg-cicic-dop", "title": by_id["cicic-dop"]["title"], "publisher": by_id["cicic-dop"]["publisher"],
        "url": by_id["cicic-dop"]["url"], "retrievedAt": by_id["cicic-dop"]["retrievedAt"], "referencePeriod": "Not queried", "licence": LICENCE,
        "notes": [by_id["cicic-dop"]["note"]], "status": "partial"})
    if set(reviewed["sources"]) - set(used):
        raise ValueError("Unreferenced professional licensing source")
    for r in records:
        r["sourceId"] = f"reg-{r['sourceId']}"
    doc = {"schemaVersion": 1, "pathways": pathways, "asOf": as_of, "jurisdictions": juris,
           "requirementTypes": src["requirementTypes"], "statusTypes": src["statusTypes"], "occupations": occ, "records": records}
    return doc, sources


def main() -> None:
    doc, sources = build(verify="--verify" in sys.argv)
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "regulation.json").write_text(json.dumps(doc, indent=1, ensure_ascii=False) + "\n")
    (OUT / "sources.json").write_text(json.dumps(sources, indent=1, ensure_ascii=False) + "\n")
    print(f"{len(doc['records'])} records, {len(sources)} sources")


if __name__ == "__main__":
    main()
