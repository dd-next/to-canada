"""Current Canadian early childhood educator and assistant openings at BrightPath."""
import re
from email.utils import parsedate_to_datetime
from urllib.parse import parse_qs, urlsplit

from jobs.employers import Feed, Opening, read_json


JOB_FEED = "https://rss.hirebridge.com/v2/8116.json"
CAREERS = "https://jobs.hirebridge.com/brightpath/#/brand/BrightPath%20Kids%20Canada"
EMPLOYER = "BrightPath Kids Canada"

EDUCATOR = re.compile(
    r"\bearly childhood (?:educators?|(?:education(?:al)? )?assistants?)\b"
    r"|^(?:(?:casual|contract|relief|registered|supply|lead) )*(?:ECEA?|ECA|RECE)\b"
    r"|\b(?:Montessori|preschool|child care) teacher\b.*\b(?:ECE|RECE)\b",
    re.I,
)
OTHER_ROLE = re.compile(r"\b(?:director|manager|administrator|administrative|driver|cook|kitchen|speech|psychologist)\b", re.I)


def posting_link(raw, path):
    url = urlsplit(raw)
    query = parse_qs(url.query)
    jids = query.get("jid", [])
    if (url.scheme not in {"http", "https"} or url.netloc != "recruit.hirebridge.com"
            or url.path.lower() != path or query.get("cid") != ["8116"]
            or len(jids) != 1 or not re.fullmatch(r"[0-9]+", jids[0])):
        raise ValueError("Unexpected BrightPath posting link")
    return jids[0], url._replace(scheme="https", fragment="").geturl()


def load_brightpath():
    data = read_json(JOB_FEED)
    source = data.get("source") if isinstance(data, dict) else None
    if not isinstance(source, dict) or not isinstance(source.get("job"), list):
        raise ValueError("BrightPath did not return its list of current openings")

    openings = {}
    for row in source["job"]:
        title = row["title"].strip()
        if row["country"] != "CA" or not EDUCATOR.search(title) or OTHER_ROLE.search(title):
            continue
        jid, url = posting_link(row["url"], "/v3/careercenter/v2/details.aspx")
        apply_jid, _ = posting_link(row["ApplicationURL"], "/v3/application/applink.aspx")
        if jid != apply_jid:
            raise ValueError("BrightPath detail and application identify different openings")
        location = ", ".join(filter(None, (row.get("city"), row.get("statename")))) or "Canada"
        if jid not in openings:
            date = parsedate_to_datetime(row["date"]).date().isoformat() if row.get("date") else None
            openings[jid] = Opening(f"hirebridge/8116/{jid}", title, row.get("brand") or EMPLOYER,
                                    url, [], posted_date=date)
        # One requisition can appear several times with different campus reference numbers.
        if (location, "CA") not in openings[jid].locations:
            openings[jid].locations.append((location, "CA"))
    return list(openings.values())


FEEDS = (Feed("brightpath-careers", EMPLOYER, CAREERS, "ece", load_brightpath),)
