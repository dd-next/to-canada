"""Offline checks using a metadata excerpt from Nova Scotia's RSS channel."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from provincial_rss import parse_ns


class NovaScotiaTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.feed = (Path(__file__).parent / "fixtures/ns-program-updates.xml").read_text()

    def test_rss_publication_date_and_official_links(self):
        fees, closure = parse_ns(self.feed)
        self.assertEqual(fees["sourceId"], "ns-program-updates")
        self.assertEqual(fees["type"], "provincial_notice")
        self.assertEqual(fees["topics"], ["Nova Scotia"])
        self.assertEqual(fees["publishedAt"], "2026-08-06T14:14:41+00:00")
        self.assertIn("Effective September 1, 2026", fees["title"])
        self.assertNotIn("effectiveDate", fees)
        self.assertNotIn("description", fees)
        self.assertEqual(closure["url"], "https://liveinnovascotia.com/stream-modern-temp-portal-closure")
        self.assertIn(" & ", closure["title"])

    def test_missing_or_unzoned_pubdate_fails_whole_source(self):
        for value in ("", "invalid", "Thu, 05 Feb 2026 16:10:55"):
            with self.subTest(value=value), self.assertRaises(ValueError):
                parse_ns(self.feed.replace("Thu, 05 Feb 2026 16:10:55 +0000", value))

    def test_wrong_or_empty_feed_fails(self):
        for raw in ('<html/>', self.feed.replace("Program Updates", "All news"),
                    '<rss><channel><title>Program Updates</title></channel></rss>'):
            with self.subTest(raw=raw[:50]), self.assertRaises(ValueError):
                parse_ns(raw)

    def test_missing_or_unofficial_item_link_fails(self):
        link = "https://liveinnovascotia.com/stream-modern-temp-portal-closure"
        for replacement in ("", "#", "/resources/a", "https://example.com/news"):
            with self.subTest(link=replacement), self.assertRaises(ValueError):
                parse_ns(self.feed.replace(link, replacement))
