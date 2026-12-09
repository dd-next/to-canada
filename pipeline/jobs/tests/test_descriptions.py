import unittest

from jobs.descriptions import description_text


class DescriptionTextTests(unittest.TestCase):
    def test_preserves_paragraphs_lists_and_literal_qualifications(self):
        text = ("&lt;p&gt;Review R&amp;amp;D plans.&lt;/p&gt;&lt;ul&gt;"
                "&lt;li&gt;&lt;p&gt;Work with the team.&lt;/p&gt;&lt;/li&gt;"
                "&lt;li&gt;Travel &amp;lt; 10%.&lt;/li&gt;&lt;/ul&gt;")
        self.assertEqual(description_text(text), "Review R&D plans.\n\n• Work with the team.\n• Travel < 10%.")

    def test_excludes_non_description_elements_and_keeps_mixed_text_paragraphs(self):
        text = ("<p>Care for children.\r\n\r\nPay starts at $22/h.</p>"
                "<form>Application fields<button>Submit</button></form><style>.hidden {}</style>")
        self.assertEqual(description_text(text, "", None, "Work on site."),
                         "Care for children.\n\nPay starts at $22/h.\n\nWork on site.")
        self.assertIsNone(description_text("<div><br></div>"))
