"""Collect change signals for manual citations without changing the underlying claims."""
import argparse
import csv
import hashlib
import io
import json
import re
import sys
import time
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urldefrag, urlsplit

import requests
from bs4 import BeautifulSoup
from protego import Protego

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from common.fetch import CA_BUNDLE, RAW, ROOT, UA, now_iso

BASELINE = Path(__file__).with_name("baseline.json")
REPORT = RAW / "manual-sources.json"
NOC_ELEMENTS = "https://www.statcan.gc.ca/en/subjects/standard/noc/2021/indexV1/noc-2021-v1.0-elements.csv"
NOC_HEADER = ["Level", "Code - NOC 2021 V1.0", "Class title", "Element Type Label English", "Element Description English"]
BLOCKED = re.compile(
    r"radware page|access denied|request (?:rejected|blocked)|just a moment|attention required|"
    r"human verification|verify (?:that )?you(?: are|'re) (?:a )?human|are you a robot|"
    r"checking your browser|security check|enable javascript and cookies|"
    r"page not found|service unavailable|403 forbidden|404 not found", re.I
)


class Unavailable(Exception):
    pass


# These are review signals only. Never turn a keyword hit into an eligibility rule.
TOPICS = {
    "Language": r"language|CLB|NCLC|IELTS|CELPIP|anglais|français|linguistique",
    "Work and occupation": r"work experience|occupation|NOC|TEER|expérience|profession|CNP",
    "Education": r"education|degree|diploma|credential|ECA|études|diplôme",
    "Offer and employer": r"job offer|employer|offre d.emploi|employeur",
    "Funds": r"funds|income|financial|fonds|revenu|financi[èe]r",
    "Intake": r"intake|deadline|closed|open for|paused|suspended|date limite|fermé|suspendu",
}


def requirement_signals(content):
    blocks = [" ".join(tag.get_text(" ", strip=True).split())
              for tag in content.select("p, li, tr, dt, dd, h1, h2, h3, h4, h5, h6")]
    signals = {}
    for topic, terms in TOPICS.items():
        pattern = re.compile(rf"\b(?:{terms})", re.I)
        matching = [block for block in blocks if pattern.search(block)]
        if matching:
            signals[topic] = hashlib.sha256(json.dumps(matching).encode()).hexdigest()
    return signals


def validate_noc(mime, body):
    """Check the fixed English NOC 2021 edition against the separate classification structure."""
    if mime != "text/csv" or not body.endswith(b"\n"):
        raise Unavailable("Expected a complete NOC CSV")
    occupations = json.loads((ROOT / "public/data/occupations.json").read_text(encoding="utf-8"))
    expected = {occupation["noc"]: occupation["title"] for occupation in occupations}
    requirements = Counter()
    count = 0
    try:
        rows = csv.reader(io.StringIO(body.decode("utf-8-sig"), newline=""), strict=True)
        if next(rows, None) != NOC_HEADER:
            raise Unavailable("Unexpected NOC CSV header")
        for row in rows:
            if (len(row) != 5 or row[0] != "5" or expected.get(row[1]) != row[2]
                    or not row[3].strip() or not row[4].strip()):
                raise Unavailable("Invalid NOC unit group or element")
            count += 1
            if row[3] == "Employment requirements":
                requirements[row[1]] += 1
    except (csv.Error, UnicodeDecodeError) as error:
        raise Unavailable("Malformed NOC CSV") from error
    # The reviewed file has rows after the final group's requirements. Catch cuts there too.
    if len(expected) != 516 or requirements.keys() != expected.keys() or requirements.total() < 2_122 or count < 44_037:
        raise Unavailable("Incomplete NOC elements or employment requirements")


def fingerprint(url, mime, body, *, program=False):
    if url == NOC_ELEMENTS:
        validate_noc(mime, body)
        data = body
        kind = "noc-2021-elements-csv-v1"
    elif urlsplit(url).path.lower().endswith(".pdf"):
        if mime != "application/pdf" or not body.startswith(b"%PDF-") or not body.rstrip().endswith(b"%%EOF"):
            raise Unavailable("Invalid or incomplete PDF")
        data = body
        kind = "pdf"
    else:
        if mime not in ("text/html", "application/xhtml+xml") or b"</html>" not in body.lower():
            raise Unavailable("Expected a complete HTML page")
        page = BeautifulSoup(body, "html.parser")
        if not page.title or not page.body:
            raise Unavailable("Missing title or body")
        for tag in page.select("script, style, template, noscript, svg"):
            tag.decompose()
        if BLOCKED.search(page.get_text(" ", strip=True)[:2000]) or page.select_one(
            "#challenge-form, #cf-challenge-running, input[type=password]"
        ):
            raise Unavailable("Possible challenge, login or error page")
        content = page.find("main") or page.body
        text = " ".join(content.stripped_strings)
        text = " ".join(text.split())
        if len(text) < 250:
            raise Unavailable("Insufficient page text")
        # Ignore rotating email-protection tokens without decoding protected addresses.
        links = [a["href"] for a in content.select("a[href]") if "/cdn-cgi/l/email-protection" not in a["href"]]
        data = json.dumps([page.title.get_text(strip=True), text, links]).encode()
        kind = "html-text-links-v1"
    result = {"format": kind, "sha256": hashlib.sha256(data).hexdigest(), "bytes": len(body)}
    if program and kind == "html-text-links-v1":
        result["sections"] = requirement_signals(content)
    return result


def download(url, robots=False):
    with requests.get(url, headers={"User-Agent": UA}, verify=CA_BUNDLE, timeout=(5, 20),
                      stream=True, allow_redirects=False) as response:
        if robots and response.status_code in (404, 410):
            return "text/plain", b""
        if response.status_code != 200:
            raise Unavailable(f"HTTP {response.status_code}")
        limit = 512_000 if robots else 12_000_000
        body = bytearray()
        for chunk in response.iter_content(65536):
            body.extend(chunk)
            if len(body) > limit:
                raise Unavailable("Response exceeds size limit")
        mime = response.headers.get("Content-Type", "").split(";")[0].strip().lower()
        return mime, bytes(body)


def policy(host):
    mime, body = download(f"https://{host}/robots.txt", robots=True)
    text = body.decode("utf-8-sig")
    directives = [line.split("#", 1)[0].strip() for line in text.splitlines()]
    recognized = any(re.match(r"(?:user-agent|sitemap)\s*:\s*\S", line, re.I) for line in directives)
    if (mime != "text/plain" or "<" in text or BLOCKED.search(text)
            or (any(directives) and not recognized)):
        raise Unavailable("Unrecognized robots.txt")
    rules = Protego.parse(text)
    delay = max(3, rules.crawl_delay(UA) or 0)
    rate = rules.request_rate(UA)
    if rate and rate.requests:
        delay = max(delay, rate.seconds / rate.requests)
    if rules.visit_time(UA) or (rate and (not rate.requests or rate.start_time is not None)) or delay > 60:
        raise Unavailable("Requires a separate access schedule")
    return rules, delay


def observe_host(item):
    host, urls, program_urls = item
    result = {}
    try:
        rules, delay = policy(host)
    except (Unavailable, requests.RequestException, ValueError) as exc:
        error = str(exc) if isinstance(exc, Unavailable) else type(exc).__name__
        return {url: {"error": f"robots.txt: {error}", "checkedAt": now_iso()} for url in urls}
    stopped = False
    for url in urls:
        try:
            if stopped:
                raise Unavailable("Skipped after host refusal")
            if not rules.can_fetch(url, UA):
                raise Unavailable("Disallowed by robots.txt")
            time.sleep(delay)
            try:
                document = download(url)
            except requests.Timeout:
                # Allow one transient transport failure. Never retry a refusal or challenge.
                time.sleep(delay)
                document = download(url)
            result[url] = fingerprint(url, *document, program=url in program_urls)
        except (Unavailable, requests.RequestException, ValueError) as exc:
            error = str(exc) if isinstance(exc, Unavailable) else type(exc).__name__
            result[url] = {"error": error}
            if error in ("HTTP 401", "HTTP 403", "HTTP 405", "HTTP 429", "HTTP 503") or error.startswith("Possible"):
                stopped = True
        result[url]["checkedAt"] = now_iso()
    return result


def observe(urls, program_urls=()):
    groups = defaultdict(set)
    results = {}
    for url in urls:
        parts = urlsplit(url)
        if parts.scheme != "https" or not parts.hostname or parts.netloc != parts.hostname:
            results[url] = {"error": "Requires a direct HTTPS citation", "checkedAt": now_iso()}
        else:
            groups[parts.hostname].add(url)
    work = [(host, sorted(group), program_urls) for host, group in sorted(groups.items(), key=lambda item: -len(item[1]))]
    with ThreadPoolExecutor(max_workers=3) as pool:
        for group in pool.map(observe_host, work):
            results.update(group)
    return results


def sources():
    folder = ROOT / "public" / "data"
    records = {s["id"]: s["url"] for s in json.loads((folder / "sources.json").read_text())}
    checks = json.loads((folder / "freshness-checks.json").read_text())
    # The Quebec index signals new editions, but amended PDFs can keep the same URL.
    return {r["sourceId"]: records[r["sourceId"]] for r in checks
            if r["status"] == "manual_update_required" or (r["status"] == "static" and not r.get("latestRelease"))
            or r["sourceId"].startswith("quebec-city-profile-")}


def compare(url, attempt, prior):
    row = {"url": url, "checkedAt": attempt["checkedAt"]}
    last = prior.get("lastGood")
    if "error" in attempt:
        return {**row, "status": "unavailable", "error": attempt["error"], "lastGood": last,
                "previous": prior.get("previous")}
    good = {"url": url, **attempt}
    status = "baseline"
    previous = prior.get("previous")
    if last:
        changed = any(good[key] != last[key] for key in ("url", "format", "sha256"))
        status = "changed" if changed else "unchanged"
        if changed:
            previous = last
    return {**row, "status": status, "lastGood": good, "previous": previous}


def program_links(programs):
    """Include direct program, status and supporting citations. Exclude embedded map viewers."""
    refs = defaultdict(set)
    for program in programs:
        urls = [program["officialUrl"], program.get("status", {}).get("sourceUrl")]
        urls.extend(link["url"] for link in program.get("links", []))
        for url in urls:
            if url and not url.startswith("https://www.google.com/maps/"):
                refs[urldefrag(url).url].add(program["id"])
    return {url: sorted(ids) for url, ids in refs.items()}


def compare_program(url, programs, attempt, prior):
    row = compare(url, attempt, prior)
    history = list(prior.get("changes", []))
    if row["status"] == "changed":
        old = row["previous"].get("sections", {})
        new = attempt.get("sections", {})
        topics = sorted(key for key in old.keys() | new.keys() if old.get(key) != new.get(key))
        history.append({"observedAt": row["checkedAt"], "topics": topics})
    return {**row, "programIds": programs, "changes": history[-12:]}


def write_report(path, rows):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(rows, indent=2, sort_keys=True) + "\n")
    tmp.replace(path)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", action="append", help="Registry ID to check (repeatable, default all manual)")
    parser.add_argument("--report", type=Path, default=REPORT, help="Persistent local JSON report")
    parser.add_argument("--program-report", type=Path, help="Also track program requirement and intake pages")
    parser.add_argument("--programs-only", action="store_true", help="Skip the central registry when checking programs")
    parser.add_argument("--strict", action="store_true", help="Exit 1 on changes, unavailable pages or first observations")
    args = parser.parse_args()
    if args.programs_only and (args.source or not args.program_report):
        parser.error("--programs-only requires --program-report and cannot be used with --source")
    if args.program_report and args.program_report.resolve() == args.report.resolve():
        parser.error("Use separate paths for citation and program reports")
    registry = sources()
    selected = [] if args.programs_only else sorted(set(args.source or registry))
    if (not selected and not args.programs_only) or set(selected) - registry.keys():
        parser.error("Select at least one valid manual source ID")
    path = args.report if args.report.exists() else BASELINE
    rows = json.loads(path.read_text()) if path.exists() else {}
    if not args.source:
        rows = {key: value for key, value in rows.items() if key in registry}
    links = {}
    if args.program_report:
        links = program_links(json.loads((ROOT / "public/data/programs.json").read_text()))
        if not links:
            raise ValueError("No program references found")
    attempts = observe({registry[key] for key in selected} | links.keys(), links)
    counts = Counter()
    for key in selected:
        url = registry[key]
        attempt = {k: v for k, v in attempts[url].items() if k != "sections"}
        row = compare(url, attempt, rows.get(key, {}))
        rows[key] = row
        counts[row["status"]] += 1
        if row["status"] != "unchanged":
            print(f"- `{key}` {row['status']} {row.get('error', '')}".rstrip())
    failed = False
    if selected:
        write_report(args.report, rows)
        print(f"{len(selected)} manual records: {dict(counts)}")
        failed = counts["unavailable"] == len(selected) or (args.strict and counts["unchanged"] != len(selected))
    if links:
        path = args.program_report
        prior = json.loads(path.read_text()) if path.exists() else {}
        results = {url: compare_program(url, ids, attempts[url], prior.get(url, {})) for url, ids in links.items()}
        write_report(path, results)
        counts = Counter(row["status"] for row in results.values())
        for row in results.values():
            if row["status"] in ("changed", "unavailable"):
                detail = row.get("error") or ", ".join(row["changes"][-1]["topics"]) or "Page or document"
                print(f"- {', '.join(row['programIds'])} · {row['status']} · {detail}")
        print(f"{len(results)} program links: {dict(counts)}")
        failed |= counts["unavailable"] == len(results) or (args.strict and counts["unchanged"] != len(results))
    print(f"{len(attempts)} distinct URLs checked")
    return int(failed)


if __name__ == "__main__":
    sys.exit(main())
