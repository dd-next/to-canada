"""Verified campaign management roles on employers' public job boards."""
from functools import partial
from html import unescape
import re

from jobs.employers import Feed, Opening, read_json
from jobs.sources import board_jobs, listing_fields, posted_date


# Adjacent titles were checked for these employers. Include them only if the
# current description also assigns this role campaign or media-plan duties.
BOARDS = (
    ("ashby", "1password", "1Password", r"performance marketing manager"),
    ("ashby", "lightspeedhq", "Lightspeed", r"growth marketing manager, paid media"),
    ("greenhouse", "wppmedia", "WPP Media", r"programmatic manager|manager, media planning"),
    ("greenhouse", "stackadapt", "StackAdapt",
     r"director, performance marketing|(?:integrated|lifecycle) marketing manager"),
    ("greenhouse", "digitalextremes", "Digital Extremes",
     r"influencer marketing manager|product marketing manager \(strategist\)"),
)
CAMPAIGN_MANAGER = re.compile(
    r"\bcampaigns? manager\b|\bmanager, (?:marketing )?campaigns?\b|\bgestionnaire (?:de|des) campagnes?\b", re.I)
NOT_AN_OPEN_ROLE = re.compile(r"talent (?:pool|community)|expression of interest|future opportunit|"
                              r"vivier de talents|candidature spontanée", re.I)
CANADIAN_LABEL = re.compile(r"\bCanada\b|,\s*(?:Alberta|British Columbia|Manitoba|New Brunswick|"
                            r"Newfoundland and Labrador|Nova Scotia|Ontario|Prince Edward Island|Qu[eé]bec|"
                            r"Saskatchewan|Northwest Territories|Nunavut|Yukon)\b", re.I)
PROVINCE_CODE = re.compile(r",\s*(?:AB|BC|MB|NB|NL|NS|NT|NU|ON|PE|QC|SK|YT)(?=\s*(?:$|[,;/(]|\bor\b|\b(?:Remote|Hybrid|On-site)\b))")
DUTY = re.compile(r"(?:^|\byou[’']ll\s|\byou (?:will|would)\s|\bresponsible (?:for|to)\s|\bto help\s)"
                  r"(?:(?:actively|directly|effectively|also|help|the)\s+)*"
                  r"\b(?:own|lead|manag|launch|execut|oversee|plan|develop|optimi[sz]|build|creat|"
                  r"set the strategic|ensure ongoing|drive|deliver|coordinat)[a-z]*\b"
                  r".{0,155}?\b(?:campaigns?|paid (?:marketing |media )?(?:programs?|channels?)|"
                  r"(?:media|influencer marketing) plans?)\b(?!\s+(?:managers?|teams?|departments?)\b)", re.I)


def canadian(locations):
    return any(
        str(country or "").casefold() in ("ca", "can", "canada")
        or (not country and (CANADIAN_LABEL.search(label or "") or PROVINCE_CODE.search(label or "")))
        for label, country in locations
    )


def campaign_duties(description):
    text = unescape(description)
    text = re.sub(r"</?(?:br|p|li|div|h[1-6])\b[^>]*>", "\n", text, flags=re.I)
    text = unescape(re.sub(r"<[^>]+>", " ", text))
    for sentence in re.split(r"\n+|(?<=[.!?])\s+", text):
        sentence = re.sub(r"\s+", " ", sentence).strip(" •–—-\t")
        if DUTY.search(sentence):
            return True
    return False


MODES = {"remote": "Remote", "hybrid": "Hybrid", "onsite": "On-site", "on-site": "On-site"}


def load_board(provider, board, employer, adjacent):
    def complete_board(url):
        payload = read_json(url)
        if payload is None:
            raise ValueError(f"Missing employer board: {board}")
        if provider == "greenhouse" and not isinstance(payload.get("meta", {}).get("total"), int):
            raise ValueError("Unknown Greenhouse job count")
        return payload

    records = board_jobs((provider, board), (), read=complete_board)
    for vacancy, row in records.items():
        title, company, url, published, mode, locations = listing_fields(provider, row, employer)
        if not canadian(locations) or NOT_AN_OPEN_ROLE.search(title):
            continue
        if not CAMPAIGN_MANAGER.search(title):
            if not re.search(adjacent, title, re.I):
                continue
            if provider == "greenhouse":
                # Read full descriptions only for relevant Canadian roles.
                detail = read_json(f"https://boards-api.greenhouse.io/v1/boards/{board}/jobs/{vacancy}")
                if detail is None:
                    continue
                if str(detail["id"]) != vacancy:
                    raise ValueError("Greenhouse returned a different vacancy")
                title, company, url, published, mode, locations = listing_fields(provider, detail, employer)
                if not canadian(locations) or NOT_AN_OPEN_ROLE.search(title) or not re.search(adjacent, title, re.I):
                    continue
                description = detail.get("content") or ""
            else:
                description = row.get("descriptionPlain") or row.get("descriptionHtml") or ""
            if not campaign_duties(description):
                continue
        yield Opening(f"{provider}/{board}/{vacancy}", unescape(title), unescape(company), url,
                      locations, posted_date(published), MODES.get((mode or "").lower()))


FEEDS = tuple(
    Feed(f"{board}-campaigns", employer, (f"https://jobs.ashbyhq.com/{board}" if provider == "ashby"
                                          else f"https://job-boards.greenhouse.io/{board}"), "campaign",
         partial(load_board, provider, board, employer, adjacent))
    for provider, board, employer, adjacent in BOARDS
)
