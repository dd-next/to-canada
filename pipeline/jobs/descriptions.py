"""Convert employer posting fragments into readable plain text for the directory."""
from html import unescape
from html.parser import HTMLParser
import re
import unicodedata


BLOCKS = {"address", "article", "aside", "blockquote", "div", "dl", "dt", "dd", "header",
          "h1", "h2", "h3", "h4", "h5", "h6", "p", "section", "table", "tr", "ul", "ol"}
IGNORE = {"script", "style", "noscript", "svg", "form", "button", "iframe", "template"}
VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source",
        "track", "wbr"}
HTML = re.compile(r"</?(?:a|abbr|b|br|div|em|font|h[1-6]|hr|i|li|ol|p|s|section|span|strong|"
                  r"table|u|ul|article|blockquote|dl|script|style|svg|form|button|iframe|template|noscript)\b[^>]*>", re.I)


class PostingText(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.parts = []
        self.hidden = []

    def handle_starttag(self, tag, attrs):
        if self.hidden:
            if tag in IGNORE:
                self.hidden.append(tag)
        elif tag in IGNORE:
            self.hidden.append(tag)
        elif tag in BLOCKS or tag == "hr":
            self.parts.append("\n\n")
        elif tag == "br":
            self.parts.append("\n")
        elif tag == "li":
            self.parts.append("\n• ")
        elif tag in {"th", "td"}:
            self.parts.append(" ")

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        if tag not in VOID:
            self.handle_endtag(tag)

    def handle_endtag(self, tag):
        if self.hidden:
            if tag == self.hidden[-1]:
                self.hidden.pop()
        elif tag in BLOCKS:
            self.parts.append("\n\n")
        elif tag == "li":
            self.parts.append("\n")

    def handle_data(self, data):
        if not self.hidden:
            # Some publishers mix HTML paragraphs with blank lines in a text node.
            # Keep those paragraphs while collapsing single layout/indentation breaks.
            paragraphs = re.split(r"\r?\n[^\S\r\n]*\r?\n", data)
            self.parts.append("\n\n".join(re.sub(r"\s+", " ", part) for part in paragraphs))


def description_text(*fragments: str | None) -> str | None:
    """Accept HTML, entity-encoded HTML or plain text; preserve paragraphs and list items."""
    blocks = []
    for value in fragments:
        if not value or not value.strip():
            continue
        fragment = value
        # Greenhouse sometimes wraps HTML in one or two layers of entity encoding.
        for _ in range(2):
            if HTML.search(fragment):
                break
            decoded = unescape(fragment)
            if decoded == fragment:
                break
            fragment = decoded
        if HTML.search(fragment):
            parser = PostingText()
            parser.feed(fragment)
            parser.close()
            fragment = "".join(parser.parts)
        fragment = fragment.replace("\r\n", "\n").replace("\r", "\n")
        fragment = "".join(c for c in fragment if c in "\n\t" or unicodedata.category(c) != "Cc")
        lines = [" ".join(line.split()).strip("\u200b\ufeff") for line in fragment.split("\n")]
        content = "\n".join(lines).strip()
        # HTML lists often wrap each item in a paragraph or insert blank lines between items.
        content = re.sub(r"(?m)^•[ \t]*\n+([^•\n])", r"• \1", content)
        content = re.sub(r"(?m)^(• [^\n]+)\n+(?=• )", r"\1\n", content)
        content = re.sub(r"\n{3,}", "\n\n", content).strip()
        if content and content not in blocks:
            blocks.append(content)
    return "\n\n".join(blocks) or None
