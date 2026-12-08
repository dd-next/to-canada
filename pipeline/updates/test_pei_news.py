"""Offline regression cases for PEI's mixed-topic departmental feed."""
import sys
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from provincial_rss import parse_pei_news


class PeiNewsTests(unittest.TestCase):
    def setUp(self):
        path = Path(__file__).parent / "fixtures/pei-workforce-news.xml"
        self.feed = ET.parse(path).getroot()
        self.item = self.feed.find("./channel/item")

    def parse(self):
        return parse_pei_news(ET.tostring(self.feed))

    def test_filters_news_and_preserves_publisher_timestamp_and_link(self):
        row, = self.parse()
        self.assertEqual(row["sourceId"], "pei-workforce-news")
        self.assertEqual(row["type"], "provincial_notice")
        self.assertEqual(row["topics"], ["Prince Edward Island"])
        self.assertEqual(row["publishedAt"], "2026-08-20T09:24:04-03:00")
        self.assertEqual(row["url"], self.item.findtext("link"))
        self.assertEqual(row["title"], self.item.findtext("title").strip())
        self.assertNotIn("description", row)

    def test_unrelated_titles_are_a_successful_empty_result(self):
        ET.SubElement(self.item, "description").text = "Immigration and foreign workers"
        for title in ("New registry for workers", "Bird migration research",
                      "Foreign trade and provincial awards", "Postsecondary enrolment"):
            with self.subTest(title=title):
                self.item.find("title").text = title
                self.assertEqual(self.parse(), [])

    def test_recognizes_explicit_program_names(self):
        for title in ("PEI PNP update", "Changes to the Provincial Nominee Program",
                      "Atlantic Immigration Program endorsement", "Express Entry update",
                      "Changes to PEI work permits"):
            with self.subTest(title=title):
                self.item.find("title").text = title
                self.assertEqual(len(self.parse()), 1)

    def test_unexpected_channel_and_malformed_items_raise(self):
        with self.assertRaises(ValueError):
            parse_pei_news("<html/>")
        self.feed.find("./channel/title").text = "Other news"
        with self.assertRaises(ValueError):
            self.parse()
        self.feed.find("./channel/title").text = "Workforce and Advanced Learning"
        for field, value in (("pubDate", "yesterday"), ("link", "https://www.canada.ca/example"),
                             ("title", "")):
            with self.subTest(field=field):
                element = self.item.find(field)
                previous, element.text = element.text, value
                with self.assertRaises(ValueError):
                    self.parse()
                element.text = previous
