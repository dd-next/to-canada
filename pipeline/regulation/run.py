"""Build data/processed/regulation/{regulation,sources}.json from the curated, citation-carrying
pipeline/regulation/records.json.

Usage (repository root):
    python3 -I pipeline/regulation/run.py            # offline build from records.json
    python3 -I pipeline/regulation/run.py --verify   # also fetch every source URL (honest user agent,
                                                     # cached) and record whether it answered

records.json holds hand-read facts (each tied to a source id and the official page read on the
asOf date). Nothing here scrapes Job Bank; sites that refuse automated requests are recorded as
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
OUT = PROCESSED / "regulation"
OCC = PROCESSED / "work" / "occupations.json"

STATUSES = ("regulated", "not_regulated", "varies", "unknown")
REQUIREMENTS = ("licence", "registration", "certification", "classification", "qualification",
                "compulsory_trade", "mandatory_training", "title_protection", "none")
LICENCE = "Government website content; reproduced only as short factual paraphrases with a link to the original page"


def build(verify: bool = False) -> tuple[dict, list[dict]]:
    src = json.loads(SRC_FILE.read_text())
    as_of = src["asOf"]
    juris = src["jurisdictions"]
    titles = {o["noc"]: o["title"] for o in json.loads(OCC.read_text())}
    by_id = {s["id"]: s for s in src["sources"]}

    access: dict[str, str] = {}
    if verify:
        from common.fetch import fetch, FetchError
        for s in src["sources"]:
            try:
                fetch(s["url"], max_age_days=7, retries=1, timeout=40)
                access[s["id"]] = "ok"
            except FetchError as e:
                access[s["id"]] = "refused" if "HTTP 403" in str(e) or "HTTP 401" in str(e) else "failed"

    records = []
    for rs in src["recordSets"]:
        for noc in rs["nocs"]:
            for j, f in rs["byJurisdiction"].items():
                f = {**{k: rs[k] for k in ("status", "requirement") if k in rs}, **f}
                s = by_id[f["sourceId"]]
                rec = {"noc": noc, "jurisdiction": j, "status": f["status"], "requirement": f.get("requirement")}
                if rs.get("variant"):
                    rec["variant"] = rs["variant"]
                if f.get("regulator"):
                    rec["regulator"] = f["regulator"]
                titles_p = f["protectedTitles"] if "protectedTitles" in f else rs.get("protectedTitles")
                if titles_p and f["status"] != "unknown":
                    rec["protectedTitles"] = titles_p
                if f.get("internationalRoute"):
                    rec["internationalRoute"] = f["internationalRoute"]
                notes = f.get("notes")
                if notes:
                    rec["notes"] = notes
                rec.update(sourceId=f["sourceId"], sourceUrl=s["url"], sourceRead=access.get(s["id"], s["automatedAccess"]) != "refused",
                           lastChecked=as_of, groupId=rs["id"])
                records.append(rec)

    occ = []
    for rs in src["recordSets"]:
        covered = sorted(rs["byJurisdiction"], key=juris.index)
        for noc in rs["nocs"]:
            occ.append({"noc": noc, "title": titles.get(noc), "group": rs["group"], "groupId": rs["id"],
                        **({"variant": rs["variant"], "variantLabel": rs.get("variantLabel")} if rs.get("variant") else {}),
                        "note": rs.get("commonNotes"), "jurisdictionsCovered": covered,
                        "jurisdictionsNotResearched": [j for j in juris if j not in covered]})

    used = sorted({r["sourceId"] for r in records} | {s["id"] for s in src["sources"] if s["automatedAccess"] == "refused"})
    sources = []
    for sid in used:
        s = by_id[sid]
        acc = access.get(sid, s["automatedAccess"])
        notes = [s["note"]] if s.get("note") else []
        if acc == "refused" and not notes:
            notes.append("Automated request refused; not worked around.")
        sources.append({
            "id": f"reg-{sid}", "title": s["title"], "publisher": s["publisher"], "url": s["url"],
            "retrievedAt": as_of, "referencePeriod": f"Page read on {as_of}" if acc != "refused" else f"Page requested on {as_of}; refused automated access", "licence": LICENCE,
            "attribution": f"Source: {s['publisher']}, {s['url']}",
            "transformations": ["Facts paraphrased by hand; no requirement, fee or timeline added beyond the page."],
            "notes": notes, "status": "ok" if acc in ("ok", "unchecked") else "partial",
        })
    sources.append({
        "id": "reg-cicic-dop", "title": by_id["cicic-dop"]["title"], "publisher": by_id["cicic-dop"]["publisher"],
        "url": by_id["cicic-dop"]["url"], "retrievedAt": as_of, "referencePeriod": "Not queried", "licence": LICENCE,
        "notes": [by_id["cicic-dop"]["note"]], "status": "partial"})
    for r in records:
        r["sourceId"] = f"reg-{r['sourceId']}"
    doc = {"schemaVersion": 1, "asOf": as_of, "jurisdictions": juris,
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
