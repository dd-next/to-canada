"""Refresh only the official immigration feeds, retaining each failed source's last entries."""
from __future__ import annotations

import argparse
import fcntl
import json
import os
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from xml.etree.ElementTree import ParseError

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from common.fetch import FetchError, fetch  # noqa: E402
from sources import SOURCES, NEWS_PAGE, PDU_ENDPOINT, ROUNDS_PAGE, NS_FEED, PEI_PAGE, PEI_NEWS_FEED, NL_PAGE
from provincial_rss import parse_ns, parse_pei_news
from provincial_draws import check_pei_dates, parse_pei, parse_nl
from ingest import (news_endpoint, rounds_endpoint,
                    news_atom_endpoint, news_publication_types,
                    parse_news, parse_pdu, parse_rounds, merge_source, validate_feed)  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
OUTPUT = ROOT / "public/data/updates.json"


def refresh(previous, read, checked_at):
    year = int(checked_at[:4])
    def news():
        endpoint = news_endpoint(read(NEWS_PAGE))
        publication_types = news_publication_types(read(news_atom_endpoint(endpoint)))
        return parse_news(read(endpoint), publication_types)

    loaders = {
        "ircc-news": news,
        "ircc-program-delivery": lambda: parse_pdu(read(PDU_ENDPOINT), year - 2),
        "ircc-express-entry": lambda: parse_rounds(read(rounds_endpoint(read(ROUNDS_PAGE)))),
        "ns-program-updates": lambda: parse_ns(read(NS_FEED)),
        "pei-eoi-draws": lambda: check_pei_dates(parse_pei(read(PEI_PAGE)), previous, checked_at),
        "pei-workforce-news": lambda: parse_pei_news(read(PEI_NEWS_FEED)),
        "nl-ita-updates": lambda: parse_nl(read(NL_PAGE)),
    }
    entries, states = [], []
    for source in SOURCES:
        load = loaders[source["id"]]
        try:
            rows = load()
            merged, state = merge_source(previous, rows, source, checked_at)
        except (FetchError, TimeoutError, ConnectionError, ValueError, KeyError, ParseError) as error:
            # Isolate publisher outages and rejected input. Unexpected runner errors must surface.
            merged, state = merge_source(previous, [], source, checked_at, str(error) or type(error).__name__)
        entries.extend(merged)
        states.append(state)
    result = {"schemaVersion": 2, "generatedAt": checked_at,
              "entries": sorted(entries, key=lambda r: (r["publishedAt"][:10], r["publishedAt"], r["id"]), reverse=True),
              "sources": states}
    validate_feed(result)
    return result


def write_atomic(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, temp = tempfile.mkstemp(prefix=".updates-", dir=path.parent)
    try:
        with os.fdopen(fd, "w") as file:
            json.dump(value, file, ensure_ascii=False, indent=1, allow_nan=False)
            file.write("\n")
        Path(temp).replace(path)
    finally:
        Path(temp).unlink(missing_ok=True)


def report_sources(states, *, warn_on_source_failure):
    skipped = []
    for state in states:
        print(f"{state['id']}: {state['status']}; {state['count']} records; "
              f"{state['coverageStart']} to {state['coverageEnd']}")
        if state["status"] == "failed":
            # Only controlled labels, counts and dates go into Actions commands and Markdown.
            last = state["lastSuccessfulCheckAt"] or "never"
            count = state["count"]
            unit = "record" if count == 1 else "records"
            message = f"{state['label']} skipped. Retained {count} {unit}. Last successful check: {last}."
            skipped.append(message)
            print("  " + " ".join(state["error"].splitlines()))
            if warn_on_source_failure:
                print(f"::warning::{message}")
    if not skipped:
        return 0
    if not warn_on_source_failure:
        return 2
    if summary := os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(summary, "a", encoding="utf-8") as out:
            print(f"### Immigration updates · {len(skipped)} of {len(states)} sources skipped\n", file=out)
            for message in skipped:
                print(f"- {message}", file=out)
            print("\nThe next scheduled refresh will retry these sources.", file=out)
    return 0


def refresh_locked(*, warn_on_source_failure):
    previous = json.loads(OUTPUT.read_text()) if OUTPUT.exists() else {"entries": [], "sources": []}
    if OUTPUT.exists():
        validate_feed(previous)
    checked_at = datetime.now(timezone.utc).replace(microsecond=0).isoformat()
    downloads = {}

    def read(url):
        if url not in downloads:
            # Check each official endpoint once per run. common.fetch raises on
            # failed refresh, so an old cached page cannot count as a fresh check.
            path = fetch(url, max_age_days=0, retries=2, timeout=45)
            downloads[url] = path.read_text(encoding="utf-8-sig")
        return downloads[url]

    result = refresh(previous, read, checked_at)
    write_atomic(OUTPUT, result)
    return report_sources(result["sources"], warn_on_source_failure=warn_on_source_failure)


def main(*, warn_on_source_failure=False):
    # Statistics refresh and standalone app-data builds exchange whole data
    # directories. Serialize before reading the previous feed as well as during
    # the final write, so neither stale merges nor directory swaps lose entries.
    raw = ROOT / "data" / "raw"
    raw.mkdir(parents=True, exist_ok=True)
    with (raw / ".publication.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        return refresh_locked(warn_on_source_failure=warn_on_source_failure)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--warn-on-source-failure", action="store_true",
                        help="Report skipped feeds as warnings after a validated snapshot is saved.")
    args = parser.parse_args()
    raise SystemExit(main(warn_on_source_failure=args.warn_on_source_failure))
