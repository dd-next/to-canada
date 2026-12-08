"""Read explicitly dated government notices from a specific RSS channel."""
import re
import xml.etree.ElementTree as ET
from email.utils import parsedate_to_datetime
from urllib.parse import urlsplit

from ingest import record


def rss_items(raw, expected_title):
    channel = ET.fromstring(raw).find("channel")
    if channel is None or channel.findtext("title", "").strip() != expected_title:
        raise ValueError(f"Expected RSS channel: {expected_title}")
    items = channel.findall("item")
    if not items:
        raise ValueError(f"Empty RSS channel: {expected_title}")
    return items


def rss_notice(item, source, topics):
    title = item.findtext("title", "").strip()
    link = item.findtext("link", "").strip()
    url = urlsplit(link)
    if not title or url.scheme != "https" or not url.netloc:
        raise ValueError("RSS item lacks a title or absolute publication link")
    published = parsedate_to_datetime(item.findtext("pubDate", "").strip())
    if published.tzinfo is None:
        raise ValueError("RSS publication date has no time zone")
    # Descriptions may include the full article and CMS metadata.
    return record(source, "provincial_notice", title, link, published.isoformat(), topics=topics)


def parse_ns(raw):
    return [rss_notice(item, "ns-program-updates", ["Nova Scotia"])
            for item in rss_items(raw, "Program Updates")]


# The department also covers trades, wages, and other non-immigration issues.
# Match explicit terms in publication titles, independently of the teaser.
IMMIGRATION_TITLE = re.compile(
    r"\b(?:immigration|immigrants?|refugees?|foreign workers?|foreign nationals?|"
    r"migrant workers?|international students?|permanent residen(?:ce|cy|ts?)|"
    r"provincial nominee programs?|PEI PNP|express entry|(?:work|study) permits?)\b",
    re.IGNORECASE,
)


def parse_pei_news(raw):
    rows = []
    for item in rss_items(raw, "Workforce and Advanced Learning"):
        row = rss_notice(item, "pei-workforce-news", ["Prince Edward Island"])
        if IMMIGRATION_TITLE.search(row["title"]):
            rows.append(row)
    return rows
