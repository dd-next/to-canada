import unittest
from unittest.mock import patch

from jobs.sections import ece


def posting(jid="926334", title="Early Childhood Assistant (ECA)", city="Oakville", country="CA", campus="1147"):
    return {
        "title": title, "brand": "BrightPath Kids Canada", "country": country,
        "city": city, "statename": "Ontario", "location": "Centre name", "state": "08",
        "date": "Tue, 10 Nov 2026 00:00:00 GMT", "referencenumber": f"{jid}-{campus}",
        "url": f"http://recruit.hirebridge.com/v3/careercenter/v2/details.aspx?jid={jid}&cid=8116&locvalue={campus}&bid=6",
        "ApplicationURL": f"https://recruit.hirebridge.com/v3/application/applink.aspx?cid=8116&jid={jid}&bid=6",
    }


class BrightPathTests(unittest.TestCase):
    def load(self, rows):
        with patch.object(ece, "read_json", return_value={"source": {"job": rows}}) as fetch:
            result = ece.FEEDS[0].load()
        fetch.assert_called_once_with(ece.JOB_FEED)
        return result

    def test_assistant_and_related_educators_retain_their_qualifications(self):
        rows = [posting(),
                posting("2", "Montessori Teacher - Child Care - ECE Level 1"),
                posting("3", "Casual Registered Early Childhood Educator (RECE)")]
        openings = self.load(rows)
        self.assertEqual([o.title for o in openings], [r["title"] for r in rows])
        assistant = openings[0]
        self.assertEqual(assistant.id, "hirebridge/8116/926334")
        self.assertEqual(assistant.locations, [("Oakville, Ontario", "CA")])
        self.assertEqual(assistant.posted_date, "2026-11-10")
        self.assertEqual(assistant.url, rows[0]["url"].replace("http:", "https:"))
        self.assertIsNone(assistant.international)

    def test_city_rows_merge_by_jid_and_closed_roles_drop_out(self):
        first = posting()
        second = posting(city="Toronto", campus="1150")
        (opening,) = self.load([first, first, second])
        self.assertEqual(opening.locations, [("Oakville, Ontario", "CA"), ("Toronto, Ontario", "CA")])
        self.assertEqual(self.load([]), [])

    def test_uses_the_same_requisitions_syndicated_description_and_pay_qualifiers(self):
        row = {**posting(), "jobdesc": "<p>Pay Range: $17.95 - $18per hour, plus an enhancement for full-time staff.</p>"
               "<p>What will you be doing?</p><ul><li>Assist teachers in the classroom.</li></ul>"
               "<p>Requirements:</p><p>Certificate preferred.</p>",
               "description": "Duplicate syndicated body that should be skipped.",
               "qualificationsdesc": "<p>Current first aid.</p>"}
        text = self.load([row])[0].description
        for part in ("$18 per hour, plus an enhancement for full-time staff.", "Assist teachers in the classroom.",
                     "Certificate preferred.", "Current first aid."):
            self.assertIn(part, text)
        self.assertNotIn("Duplicate", text)
        self.assertNotIn("<", text)
        self.assertEqual(self.load([{**posting(), "jobdesc": "<p> </p>", "description": "Alternate body."}])[0]
                         .description, "Alternate body.")

    def test_filters_foreign_openings_and_non_educator_child_care_work(self):
        self.assertEqual(self.load([
            posting(country="US"), posting(title="Child Care Kitchen Assistant"),
            posting(title="Child Care Assistant Centre Director"), posting(title="ECE Administrative Assistant"),
            posting(title="Child Care Centre Speech Assistant"), posting(title="ECE Program Manager"),
        ]), [])

    def test_partial_or_broken_feed_fails_instead_of_confirming_closures(self):
        for malformed in (None, {}, {"source": {}}, {"source": {"job": {}}}):
            with self.subTest(malformed=malformed), patch.object(ece, "read_json", return_value=malformed):
                with self.assertRaises(ValueError):
                    ece.load_brightpath()
        row = posting()
        with self.assertRaises(ValueError):
            self.load([{**row, "ApplicationURL": posting("999")["ApplicationURL"]}])
        with self.assertRaises(ValueError):
            self.load([{**row, "url": row["url"].replace("recruit.hirebridge.com", "other.example")}])


if __name__ == "__main__":
    unittest.main()
