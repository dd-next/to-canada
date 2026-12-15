"""Preview a browser-saved PEI results page. Only --apply SHA256 writes a reviewed capture."""
import argparse
import fcntl
import hashlib
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ingest import Document, merge_source, validate_feed
from provincial_draws import check_pei_dates, parse_pei
from run import OUTPUT, ROOT, write_atomic
from sources import PEI_PAGE, SOURCE_BY_ID

SOURCE = "pei-eoi-draws"


def preview(previous, body, captured, now):
    validate_feed(previous)
    if previous["schemaVersion"] != 2:
        raise ValueError("Refresh the complete feed before importing PEI")
    state = next(s for s in previous["sources"] if s["id"] == SOURCE)
    when = datetime.fromisoformat(captured)
    if when.tzinfo is None or when > now:
        raise ValueError("Use a dated capture with its time zone, no later than now")
    checked = when.astimezone(timezone.utc).isoformat()
    for earlier in (state["lastSuccessfulCheckAt"], state.get("manualCheck", {}).get("capturedAt")):
        if earlier and when <= datetime.fromisoformat(earlier):
            raise ValueError("The capture must be newer than the last verified PEI table")
    raw = body.decode("utf-8-sig")
    rows = check_pei_dates(parse_pei(raw, reconcile=True), previous, checked)
    page = Document(raw).root
    canonical = {link.attrs.get("href") for link in page.find("link") if link.attrs.get("rel") == "canonical"}
    canonical.update(m.attrs.get("content") for m in page.find("meta") if m.attrs.get("property") == "og:url")
    titles = [" ".join(node.text().split()).casefold() for node in page.find("h1")]
    if canonical != {PEI_PAGE} or "expression of interest draws" not in titles or "</html>" not in raw.lower():
        raise ValueError(f"Expected the full English page with a canonical URL of {PEI_PAGE}")

    merged, coverage = merge_source(previous, rows, SOURCE_BY_ID[SOURCE], checked)
    receipt = {"capturedAt": checked, "sha256": hashlib.sha256(body).hexdigest(), "count": len(rows)}
    # Keep the last automated attempt, its outcome and last success separate from manual evidence.
    updated = {**state, "manualCheck": receipt,
               **{key: coverage[key] for key in ("count", "coverageStart", "coverageEnd")}}
    entries = [item for item in previous["entries"] if item["sourceId"] != SOURCE] + merged
    entries.sort(key=lambda r: (r["publishedAt"][:10], r["publishedAt"], r["id"]), reverse=True)
    result = {**previous, "entries": entries, "generatedAt": now.isoformat(),
              "sources": [updated if s["id"] == SOURCE else s for s in previous["sources"]]}
    validate_feed(result)
    return result, receipt


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("html", type=Path)
    parser.add_argument("--captured-at", required=True, help="ISO date and time when you visited the official page")
    parser.add_argument("--apply", metavar="SHA256", help="Require this exact file digest, then write the result")
    args = parser.parse_args()
    raw = ROOT / "data/raw"
    raw.mkdir(parents=True, exist_ok=True)
    with (raw / ".publication.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        previous = json.loads(OUTPUT.read_text())
        result, receipt = preview(previous, args.html.read_bytes(), args.captured_at, datetime.now(timezone.utc))
        before = {r["id"]: r for r in previous["entries"]}
        for row in result["entries"]:
            if row["sourceId"] == SOURCE and row["contentHash"] != before.get(row["id"], {}).get("contentHash"):
                print(row["publishedAt"], before.get(row["id"], {}).get("description", "New"), "→", row["description"])
        print(json.dumps(receipt, indent=2))
        if args.apply is None:
            print("Preview only. Compare the rows and capture time with the official page before applying.")
        elif args.apply != receipt["sha256"]:
            parser.error("The capture does not match the reviewed SHA-256")
        else:
            write_atomic(OUTPUT, result)
            print("PEI manual evidence saved. The automated check status is unchanged.")


if __name__ == "__main__":
    main()
