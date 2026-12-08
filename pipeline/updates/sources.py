"""Publisher pages and source identities used by the updates snapshot."""
BASE = "https://www.canada.ca"
NEWS_PAGE = BASE + "/en/immigration-refugees-citizenship/news/rss.html"
PDU_PAGE = BASE + "/en/immigration-refugees-citizenship/corporate/publications-manuals/operational-bulletins-manuals.html"
PDU_ENDPOINT = BASE + "/content/dam/ircc/documents/json/pdi/pdu-en.json"
ROUNDS_PAGE = BASE + "/en/immigration-refugees-citizenship/corporate/mandate/policies-operational-instructions-agreements/ministerial-instructions/express-entry-rounds.html"
NS_PAGE = "https://liveinnovascotia.com/taxonomy/term/3"
NS_FEED = NS_PAGE + "/feed"
PEI_PAGE = "https://www.princeedwardisland.ca/en/information/office-of-immigration/expression-of-interest-draws"
PEI_NEWS_FEED = "https://www.princeedwardisland.ca/en/department/news/1574/rss.xml"
NL_PAGE = "https://www.gov.nl.ca/immigration/invitations-to-apply-updates/"

IRCC_SOURCES = [
    {"id": "ircc-news", "label": "IRCC newsroom", "url": NEWS_PAGE},
    {"id": "ircc-program-delivery", "label": "Program delivery updates", "url": PDU_PAGE},
    {"id": "ircc-express-entry", "label": "Express Entry rounds", "url": ROUNDS_PAGE},
]
IRCC_IDS = {source["id"] for source in IRCC_SOURCES}
SOURCES = [
    *IRCC_SOURCES,
    {"id": "ns-program-updates", "label": "Nova Scotia program updates", "url": NS_PAGE},
    {"id": "pei-eoi-draws", "label": "Prince Edward Island EOI draws", "url": PEI_PAGE},
    {"id": "pei-workforce-news", "label": "PEI workforce department immigration news", "url": PEI_NEWS_FEED},
    {"id": "nl-ita-updates", "label": "Newfoundland and Labrador invitations to apply", "url": NL_PAGE},
]
SOURCE_BY_ID = {source["id"]: source for source in SOURCES}
SOURCE_TYPES = {
    "ircc-news": "news",
    "ircc-program-delivery": "program_delivery",
    "ircc-express-entry": "express_entry",
    "ns-program-updates": "provincial_notice",
    "pei-eoi-draws": "provincial_draw",
    "pei-workforce-news": "provincial_notice",
    "nl-ita-updates": "provincial_draw",
}
