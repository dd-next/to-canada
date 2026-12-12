"""Check the publisher editions used by the municipal adapters without changing observations."""
import csv
import io
import json
import re
import unicodedata
import zipfile
from datetime import datetime
from email.utils import parsedate_to_datetime
from urllib.parse import urljoin, urlsplit

from common.contract import PROCESSED
from common.fetch import fetch, meta_for
from common.statcan import table_zip, table_url
from neighbourhoods import quebec_city, victoria, winnipeg

CENSUS = "halifax-census-2021-profile"
POPULATION = "98-10-0014-01"
FEEDS = {
    "victoria-bc-transit-stops": (victoria.GTFS, "https://consat.se"),
    "winnipeg-transit-gtfs": (winnipeg.GTFS_URL, "https://winnipegtransit.com"),
    quebec_city.BUS_ID: (quebec_city.GTFS_URL, "https://www.rtc.ca"),
}
MONTHS = "janvier fevrier mars avril mai juin juillet aout septembre octobre novembre decembre".split()


def provider(sid):
    if sid == CENSUS:
        return "Halifax census"
    if sid in FEEDS:
        return "Transit"
    if sid == quebec_city.CENSUS_ID or sid.startswith("quebec-city-profile-"):
        return "Quebec profiles"
    if sid in victoria.DATASETS:
        return "Victoria"
    return None


def verify_halifax(rows, areas):
    """Published 2021 population must match each retained tract exactly, including its DGUID."""
    header = next(rows)
    if (header[:3] != ["REF_DATE", "GEO", "DGUID"]
            or header[4:6] != ["Population and dwelling counts (13): Population, 2021 [1]", "Symbols"]):
        raise ValueError("Unexpected tract population columns")
    expected = {}
    for area in areas:
        dguid = area["quality"]["censusDguid"]
        code = dguid.removeprefix("2021S0507")
        if (not re.fullmatch(r"205\d{4}\.\d{2}", code) or dguid != "2021S0507" + code
                or area["id"] != "ct-" + code.replace(".", "-") or dguid in expected):
            raise ValueError("Invalid retained Halifax tract")
        expected[dguid] = area["metrics"]["population"]["value"]
    found = set()
    for row in rows:
        if not row or row[2] not in expected:
            continue
        year, code, dguid = row[:3]
        if (len(row) != len(header) or year != "2021" or "2021S0507" + code != dguid
                or dguid in found or row[5] or not row[4].isdigit() or int(row[4]) != expected[dguid]):
            raise ValueError("Changed, suppressed or duplicate Halifax tract population")
        found.add(dguid)
    if not expected or found != expected.keys():
        raise ValueError("Incomplete Halifax tract coverage")
    return len(found)


def halifax(s, result):
    if (s["tableId"] != "98-401-X2021007" or s["referencePeriod"] != "2021"
            or s["url"] != "https://www150.statcan.gc.ca/n1/en/catalogue/98-401-X2021007"):
        raise ValueError("Unexpected Halifax census edition")
    page = fetch(s["url"], max_age_days=0, retries=1, timeout=30).read_text()
    dates = re.findall(r'download-telecharger\.cfm\?Lang=E">HTML</a></td>\s*<td>([^<]+)</td>', page)
    if len(dates) != 1 or "<title>" + s["title"] + "</title>" not in page or ">98-401-X2021007</span>" not in page:
        raise ValueError("Changed Census Profile catalogue")
    published = datetime.strptime(dates[0], "%B %d, %Y").date().isoformat()
    bundle = json.loads((PROCESSED / "neighbourhoods/halifax.json").read_text())
    if bundle["boundaryVintage"] != "2021" or len(bundle["neighbourhoods"]) != 99:
        raise ValueError("Review the Halifax tract crosswalk")
    path, _ = table_zip(POPULATION, max_age_days=0)
    with zipfile.ZipFile(path) as archive, archive.open("98100014.csv") as raw:
        count = verify_halifax(csv.reader(io.TextIOWrapper(raw, encoding="utf-8-sig")), bundle["neighbourhoods"])
    # The alternate table checks only one measure. Never advance the original download's success date.
    return {**result(s, "manual_update_required", "2021", published,
                     f"Statistics Canada lists this profile on {published}. Table {POPULATION} confirms all {count} tract "
                     "IDs and populations. The other nine Census measures still require the full profile archive."),
            "comparisonUrl": table_url(POPULATION), "comparisonTitle": f"Tract populations · {POPULATION}"}


def profile_edition(html):
    """Match all 35 named PDF links from a single, coherent publisher release."""
    found = {}
    for href in re.findall(r"""href=["']([^"']+)["']""", html):
        match = re.search(r"/(\d-\d)_[^/]+_Portrait_([^_/]+)_(20\d\d)\.pdf$", href)
        if not match:
            continue
        code, month, year = match.groups()
        url = urljoin(quebec_city.INDEX_URL, href)
        parts = urlsplit(url)
        if (code in found or parts.scheme != "https" or parts.netloc != "www.ville.quebec.qc.ca"
                or not parts.path.startswith("/apropos/portrait/quelques_chiffres/docs/")):
            raise ValueError("Unexpected or duplicate Quebec profile")
        month = "".join(c for c in unicodedata.normalize("NFD", month.lower()) if not unicodedata.combining(c))
        found[code] = (f"{year}-{MONTHS.index(month) + 1:02d}", url)
    if set(found) != {code for code, _ in quebec_city.AREAS.values()}:
        raise ValueError("Incomplete Quebec profile index")
    edition, = {entry[0] for entry in found.values()}
    return edition, {code: url for code, (_, url) in found.items()}


def profiles(s, result):
    path = fetch(quebec_city.INDEX_URL, max_age_days=0, retries=1, timeout=30)
    latest, links = profile_edition(path.read_text())
    ours = s["releaseDate"]
    datetime.strptime(ours, "%Y-%m")
    expected = quebec_city.INDEX_URL if s["id"] == quebec_city.CENSUS_ID else links[s["id"][-3:]]
    if latest < ours or latest > datetime.now().strftime("%Y-%m") or (latest == ours and s["url"] != expected):
        raise ValueError("Inconsistent Quebec profile link or edition")
    return result(s, "current" if latest == ours else "newer_available", None, latest,
                  f"The city lists all 35 profile PDFs for {latest}. This comparison covers the indexed edition. "
                  "Individual PDF content is monitored separately.")


def transit(s, result):
    sid = s["id"]
    url, publisher = FEEDS[sid]
    if s["downloadUrl"] != url:
        raise ValueError("Unexpected transit feed")
    path = fetch(url, max_age_days=0, timeout=150, retries=1)
    with zipfile.ZipFile(path) as archive:
        info, = csv.DictReader(io.TextIOWrapper(archive.open("feed_info.txt"), encoding="utf-8-sig"))
    if info["feed_publisher_url"].rstrip("/") != publisher:
        raise ValueError("Wrong transit publisher")
    start, end = (datetime.strptime(info[k], "%Y%m%d").date().isoformat() for k in ("feed_start_date", "feed_end_date"))
    if sid == "winnipeg-transit-gtfs":
        stops, _, _ = winnipeg.gtfs_stops(path)
    elif sid == quebec_city.BUS_ID:
        stops, _ = quebec_city.read_gtfs(path)
    else:
        stops, _ = victoria.read_gtfs(path)
    if len(stops) < 1000 or len({stop["id"] for stop in stops}) != len(stops):
        raise ValueError("Incomplete transit stop inventory")
    old_start, old_end = s["referencePeriod"].removeprefix("Feed ").split(" to ")
    modified = meta_for(path).get("lastModified")
    release = parsedate_to_datetime(modified).date().isoformat() if modified and s.get("releaseDate") else None
    if (start > end or start < old_start or end < old_end or (s.get("releaseDate") and (not release or release < s["releaseDate"]))):
        raise ValueError("Inconsistent transit validity or release dates")
    newer = start > old_start or end > old_end or (release and release > s["releaseDate"])
    if sid == "victoria-bc-transit-stops":
        version = info["feed_version"]
        if not version or not re.match(r"^\d{9}/", version):
            raise ValueError("Missing BC Transit version")
        previous, = [note.split(": ")[1].split(". ")[0] for note in s["notes"] if note.startswith("Feed version: ")]
        if version < previous:
            raise ValueError("BC Transit version predates the snapshot")
        newer = newer or version != previous
    return result(s, "newer_available" if newer else "current", f"{start} to {end}", release,
                  f"Verified {len(stops):,} distinct boarding stops in the publisher feed valid {start} to {end}. "
                  "This compares feed periods and published versions. Service frequency is outside this check.")


def victoria_snapshot(s, result):
    sid = s["id"]
    item_id, layer = victoria.DATASETS[sid]
    if s["url"] != "https://www.arcgis.com/home/item.html?id=" + item_id:
        raise ValueError("Unexpected Victoria item")
    if layer:
        where = victoria.PARK_FILTER if layer == victoria.PARKS else "1=1"
        _, candidate = victoria.arcgis_layer(layer, item_id, sid, s["publisher"], where=where, max_age_days=0)
    else:
        _, candidate = victoria.census_source(item_id, sid, max_age_days=0)
    if (candidate["downloadUrl"] != s["downloadUrl"] or candidate["title"] != s["title"]
            or not s.get("contentSha256")):
        raise ValueError("Unverified Victoria snapshot identity")
    same = candidate["contentSha256"] == s["contentSha256"]
    return result(s, "current" if same else "newer_available", candidate["referencePeriod"] if not layer else None,
                  candidate.get("releaseDate"), "The published features or CSV match the stored content fingerprint."
                  if same else "The published content changed. Review the data before updating this snapshot.")


def check(s, name, result):
    return {"Victoria": victoria_snapshot, "Quebec profiles": profiles,
            "Halifax census": halifax, "Transit": transit}[name](s, result)
