"""Reconcile dated, human-reviewed policy claims with the official pages."""
from datetime import date, timedelta
from html.parser import HTMLParser
import json
from pathlib import Path

from common.fetch import fetch, meta_for
from study.dli import parse_source_date
from study.source_receipts import source_error, source_input

RECORDS = Path(__file__).with_name("records.json")


class PageText(HTMLParser):
    def __init__(self):
        super().__init__()
        self.skip = 0
        self.words = []

    def handle_starttag(self, tag, attrs):
        if tag in ("style", "script"):
            self.skip += 1

    def handle_endtag(self, tag):
        if tag in ("style", "script"):
            self.skip -= 1

    def handle_data(self, data):
        if not self.skip:
            self.words.append(data)


def build(as_of=None):
    rules = json.loads(RECORDS.read_text(encoding="utf-8"))
    reviewed = rules["reviewedOn"]
    due = (date.fromisoformat(reviewed) + timedelta(days=90)).isoformat()
    overdue = (as_of or date.today()).isoformat() >= due
    records, sources = [], []
    for source in rules["sources"]:
        with source_input(source["id"], source["url"], "The official IRCC policy page or its modification date could not be verified."):
            path = fetch(source["url"], max_age_days=7)
            html = path.read_text(encoding="utf-8-sig")
            version = parse_source_date(html)
            parser = PageText()
            parser.feed(html)
            body = " ".join(" ".join(parser.words).split())
            retrieved = meta_for(path)["retrievedAt"]
        changed = version != source["modified"]
        for claim in source["claims"]:
            missing = [quote for quote in claim["quotes"] if quote not in body]
            if missing and not changed:
                raise source_error("The reviewed policy evidence is missing from the published IRCC edition.",
                                   (source["id"], source["url"]), detail=f"{source['id']}: reviewed evidence missing for {claim['id']}")
            records.append({**claim, "sourceId": source["id"], "url": source["url"],
                            "sourceUpdated": source["modified"], "checkedAt": reviewed,
                            "reviewDue": due, "needsReview": changed or overdue})
        sources.append({
            "id": source["id"], "title": source["title"],
            "publisher": "Immigration, Refugees and Citizenship Canada", "url": source["url"],
            "licence": "Government of Canada website terms and conditions",
            "retrievedAt": retrieved, "releaseDate": version,
            "referencePeriod": source["modified"], "reviewDue": due,
            "status": "partial" if changed or overdue else "ok",
            "notes": [f"Policy wording reviewed against the {source['modified']} page on {reviewed}. Review due {due}."],
        })
    return records, sources
