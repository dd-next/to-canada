"""Link six-digit IRCC classes to the published tuition and graduate classifications."""
from collections import defaultdict
import csv
from html import unescape
from html.parser import HTMLParser
import json
from pathlib import Path
import re

from common.fetch import fetch, meta_for
from common.statcan import LICENCE, table_url
from study import fields
from study.dli import parse_source_date
from study.occupation_fields import ALT_ID, ALT_URL, verify_class_inventory
from study.source_receipts import source_error, source_input

TLAC_SOURCE = json.loads(Path(__file__).with_name("tlac-source.json").read_text(encoding="utf-8"))
GUIDE_ID = TLAC_SOURCE["id"]
SURVEY_URL = TLAC_SOURCE["surveyUrl"]
MBA_REASON = ("Business administration can be a non-MBA degree, an executive MBA or a regular MBA. "
              "The graduate program determines the applicable fee group.")
UNCLASSIFIED = "This IRCC code has no verified class in CIP Canada 2021."
LEVELS = ("undergraduate", "graduate")
TUITION_TABLES = {"undergraduate": "37-10-0005-01", "graduate": "37-10-0006-01"}
DEGREES = {"undergraduate": {"BA", "BS", "BSc", "BArch", "BSLA", "BLA", "BSN", "BScN", "BPharm", "BPH"},
           "graduate": {"MA", "MS", "MSc", "MSN", "MScN", "MSLA", "MLA", "MArch", "DArch", "PhD", "MPH", "DPH"}}
PROFESSIONAL = {"DC", "DO", "DPM", "DDS", "DMD", "DVM", "OD", "PharmD", "RD", "ND", "NMD"}
DEGREE_TERMS = PROFESSIONAL.union(*DEGREES.values())
# Other designations printed alongside degrees in TLAC and CIP Canada credential lists.
CREDENTIAL_TERMS = DEGREE_TERMS | {"Cert.", "RN", "ASN", "MD", "LLB", "JD", "BCL", "JM", "MJ",
                                   "LLM", "MCL", "MCJ", "ML", "MLI", "MSL", "MLS", "LLD", "JSD", "SJD"}


def directory_codes(directory):
    rows = directory["rows"]
    codes = {row["cip"] for row in rows}
    if not codes or not all(fields.CLASS.fullmatch(code) for code in codes):
        raise ValueError("A six-digit IRCC directory is required for the study cost crosswalk")
    with source_input(fields.CIP_ID, fields.CIP_INDEX, "The CIP Canada 2021 structure or class titles could not be verified."):
        with fetch(fields.CIP_URL).open(encoding="utf-8-sig", newline="") as source:
            standard, counts = fields.parse_structure(source)
            source.seek(0)
            for row in csv.DictReader(source):
                if row["Hierarchical structure"] == "Class":
                    standard[row["Code"]]["classTitle"] = row["Class title"]
        if counts != fields.CIP_COUNTS:
            raise ValueError("Incomplete official CIP Canada 2021 Version 1.0 structure")
    for row in rows:
        expected = standard.get(row["cip"], {"series": None, "subseries": None})
        if any(row[key] != expected[key] for key in ("series", "subseries")):
            raise ValueError(f"Directory and CIP structure disagree for {row['cip']}")
    return sorted(codes), standard


class Appendix(HTMLParser):
    """Capture each item's own text in the Appendix A list, excluding its child list."""
    def __init__(self):
        super().__init__()
        self.pending = self.complete = False
        self.depth = 0
        self.items = []
        self.groups = {}
        self.group = None

    def finish_label(self):
        if self.items[-1] is None:
            return
        lines = [" ".join(line.split()) for line in "".join(self.items[-1]).split("\0")]
        self.items[-1] = None
        if len(self.items) == 1:
            label = " ".join(lines)
            match = re.fullmatch(r"(\d{2})\s*[-–]\s*(.+)", label)
            if not match or match[1] in self.groups:
                raise ValueError(f"Invalid TLAC group heading {label!r}")
            self.group = match[1]
            self.groups[self.group] = {"label": match[2], "prefixes": set(), "entries": {}}
        else:
            # Two-digit series are headings for explicitly listed subsets. The same heading
            # can introduce different fields (for example CIP 51 in Nursing and Medicine).
            for line in lines:
                match = re.match(r"^(\d{2}\.(?:\d{4}|\d{2}))(?=\s|$)", line)
                if match:
                    group = self.groups[self.group]
                    group["prefixes"].add(match[1])
                    group["entries"][match[1]] = line

    def handle_starttag(self, tag, attrs):
        if tag == "h2" and dict(attrs).get("id") == "V":
            if self.pending or self.complete:
                raise ValueError("Duplicate TLAC Appendix A")
            self.pending = True
        elif tag == "ul" and (self.pending or self.depth):
            if self.items:
                self.finish_label()
            self.pending = False
            self.depth += 1
        elif tag == "li" and self.depth:
            self.items.append([])
        elif tag == "br" and self.items and self.items[-1] is not None:
            self.items[-1].append("\0")

    def handle_data(self, text):
        if self.items and self.items[-1] is not None:
            self.items[-1].append(text)

    def handle_endtag(self, tag):
        if tag == "li" and self.depth:
            self.finish_label()
            self.items.pop()
        elif tag == "ul" and self.depth:
            self.depth -= 1
            if not self.depth:
                self.complete = True


def parse_guide(html, period):
    parser = Appendix()
    parser.feed(html)
    expected = {f"{n:02d}" for n in range(1, 23)}
    if (not parser.complete or parser.items or parser.groups.keys() != expected
            or any(not group["prefixes"] for group in parser.groups.values())
            or f"(TLAC) {period} - Respondent Guide" not in html):
        raise ValueError("Incomplete TLAC Appendix A or a different guide edition")
    body = " ".join(unescape(re.sub(r"<[^>]+>", " ", html)).split())
    requirements = ("Includes all of the undergraduate program groupings with the exception of Medicine",
                    "only professional designations for Law (LLB, JD, BCL)",
                    "only professional Law degrees from a Faculty of Law (post-LLB/JD)",
                    "Dental, Medical and Veterinary Residency Programs offered in teaching hospitals",
                    "DO NOT include associate degrees, diplomas and certificates")
    if any(text not in body for text in requirements):
        raise ValueError("TLAC reporting scope changed; verify the program restrictions")
    return parser.groups


def single_official_link(html, pattern):
    links = {unescape(link) for link in re.findall(r'href="([^"]+)"', html, re.I)
             if re.fullmatch(pattern, unescape(link))}
    if len(links) != 1:
        raise ValueError("The TLAC survey no longer identifies one current official reporting guide")
    return links.pop()


@source_input(GUIDE_ID, SURVEY_URL, "The current TLAC respondent guide or its tuition reporting instructions could not be verified.")
def load_guide(period):
    survey = fetch(SURVEY_URL, max_age_days=7).read_text(encoding="utf-8-sig")
    instruments = single_official_link(survey, r"https://www23\.statcan\.gc\.ca/imdb/p3Instr\.pl\?"
                                               r"Function=getInstrumentList&Item_Id=\d+&UL=1V&?")
    listing = fetch(instruments, max_age_days=7).read_text(encoding="utf-8-sig")
    url = single_official_link(listing, re.escape(TLAC_SOURCE["guideUrlPrefix"]) + r"[0-9]+")
    with source_input(GUIDE_ID, url, "The TLAC guide edition, Appendix A or reporting instructions could not be verified."):
        path = fetch(url, max_age_days=7)
        html = path.read_text(encoding="utf-8-sig")
        groups = parse_guide(html, period)
        release = parse_source_date(html)
        retrieved = meta_for(path)["retrievedAt"]
    source = {"id": GUIDE_ID, "title": f"Tuition and Living Accommodation Costs (TLAC) {period} — Respondent Guide",
              "publisher": "Statistics Canada", "url": url, "licence": LICENCE, "status": "ok",
              "releaseDate": release, "retrievedAt": retrieved,
              "referencePeriod": period, "transformations": [
                  "Follow SDDS 3123 to its reporting guide. Use Appendix A subseries and classes, the "
                  "undergraduate and graduate reporting lists and the instructions on professional programs."]}
    return groups, source


def credential_scope(label):
    """Only a list of credentials describes the level of the entire class or subseries."""
    credentials, context = set(), set()
    for phrase in re.findall(r"\(([^()]*)\)", label):
        terms = {part.strip() for part in re.split(r"[,/]", phrase)}
        if terms <= CREDENTIAL_TERMS:
            credentials.update(terms)
        elif DEGREE_TERMS.intersection(re.findall(r"[A-Za-z]+", phrase)):
            # A named program with its degree, e.g. "Geomatics BA/BSc", qualifies that program.
            context.add("named programs" if any(" " in term for term in terms) else "unverified")
    levels = {level for level, degrees in DEGREES.items() if degrees & credentials}
    if re.search(r"advanced/graduate dentistry|graduate medical studies", label, re.I):
        levels.add("graduate")
    if credentials & PROFESSIONAL:
        context.add("professional")
    if levels or context:
        return levels or set(LEVELS), context
    return None


def program_levels(code, standard, group, prefix, levels):
    """Intersect the guide's applicable subseries/class rules with the official six-digit CIP title."""
    evidence = []
    allowed = set(levels)
    context = set()
    for key, text, source in [(p, group["entries"][p], GUIDE_ID) for p in dict.fromkeys((prefix, code))
                              if p in group["entries"]] + [(code, standard[code].get("classTitle", ""), fields.CIP_ID)]:
        rule = credential_scope(text)
        if not rule:
            continue
        supported, notes = rule
        allowed &= supported
        context.update(notes)
        if source == fields.CIP_ID and any(item["text"].removeprefix(key + " ").casefold() == text.casefold()
                                            for item in evidence):
            continue
        evidence.append({"sourceId": source, "prefix": key, "text": text})
    return allowed, evidence, context


def tuition_crosswalk(codes, standard, groups, members, guide_url=SURVEY_URL):
    # Match the publisher's names. Guide ordinals are not WDS member IDs.
    by_prefix = defaultdict(set)
    group_fields = {}
    for group, item in groups.items():
        label = item["label"].removesuffix(" (graduate programs)").casefold()
        if label == "other":
            label = "other, field of study"
        levels = ("graduate",) if group in ("20", "21") else ("undergraduate", "graduate")
        if group == "12":  # Only the MD is reported, under undergraduate Medicine.
            levels = ("undergraduate",)
        group_fields[group] = {}
        for level in levels:
            matches = [m["id"] for m in members[level] if m["label"].casefold() == label]
            if len(matches) != 1:
                table = TUITION_TABLES[level]
                raise source_error(f"The TLAC guide group cannot be linked to its {level} WDS field.",
                                   (GUIDE_ID, guide_url), (f"statcan-{table}", table_url(table)),
                                   detail=f"TLAC guide group {item['label']} cannot be linked to {level} WDS fields")
            group_fields[group][level] = matches[0]
        for prefix in item["prefixes"]:
            by_prefix[prefix].add(group)

    output = {}
    for code in codes:
        result = {"undergraduate": [], "graduate": [], "reason": None, "matchedPrefixes": []}
        output[code] = result
        if code not in standard:
            result["reason"] = UNCLASSIFIED
            continue
        prefix = standard[code]["subseries"]["code"]
        # The source's most specific entry takes precedence, e.g. Nursing education within
        # the wider Bioethics/Medical Ethics subseries. Non-MBA business also reports 52.0201.
        matches = by_prefix.get(code) or by_prefix.get(prefix)
        if not matches:
            if code.startswith(("60.01", "60.03", "61.")):
                result["reason"] = ("TLAC excludes dental, medical and veterinary residency programs in "
                                    "teaching hospitals and similar settings.")
            else:
                result["reason"] = "Appendix A lists no tuition group for this class or subseries."
            continue
        result["matchedPrefixes"] = [code if code in by_prefix else prefix]
        if code == "52.0201":
            if matches != {"20", "21"} or by_prefix.get(prefix) != {"06"}:
                raise source_error("The TLAC MBA correspondence changed.", (GUIDE_ID, guide_url))
            matches = matches | by_prefix[prefix]
            result["matchedPrefixes"].append(prefix)
            result["reason"] = MBA_REASON
        evidence, program_context = [], set()
        for group in sorted(matches):
            eligible, guides, context = program_levels(code, standard, groups[group], prefix, group_fields[group])
            evidence += guides
            program_context.update(context)
            for level, member in group_fields[group].items():
                if level not in eligible or (group == "05" and ((level == "graduate") == (code == "22.0101"))):
                    continue
                result[level].append(member)
        if evidence:
            result["credentialEvidence"] = evidence
        if "05" in matches:
            result["reason"] = ("Law covers professional faculty-of-law degrees. Report the first LLB, JD or "
                                "BCL at the undergraduate level and post-LLB/JD programs at the graduate level.")
        elif "12" in matches:
            result["reason"] = "Only the MD is reported under undergraduate Medicine in TLAC."
        elif evidence:
            valid = [level for level in LEVELS if result[level]]
            if len(valid) == 1:
                result["reason"] = f"The listed degree credentials support the {valid[0]} tuition group only."
            elif not valid:
                result["reason"] = "The published credential descriptions do not establish a common tuition level."
            else:
                result["reason"] = "Confirm the degree and its tuition reporting level with the school."
            if "named programs" in program_context:
                result["reason"] += (" The degrees shown beside named programs apply only to those programs. "
                                     "The tuition figure is the average for the broader published field.")
            if "professional" in program_context and len(valid) != 2:
                result["reason"] += " Ask the school how it reports the professional credential."
        elif len(matches) > 1 and not result["reason"]:
            result["reason"] = "Appendix A lists multiple fee groups for this code. Confirm the program with the school."
    return output


def alternative_class_parents(lines, standard):
    """Traverse the actual Canadian alternative hierarchy, including four-digit sub-groupings."""
    broad, groups, parents, classes = {}, {}, {}, {}
    for row in csv.DictReader(lines):
        kind, code, parent, title = (row[k] for k in ("Hierarchical structure", "Code", "Parent ", "Class title"))
        if kind == "Alternative primary groupings":
            target, value = broad, title
        elif kind == "Sub-Grouping":
            target, value = groups, parent
        elif kind == "Subseries":
            target, value = parents, parent
        elif kind == "Class":
            target, value = classes, parent
        else:
            raise ValueError(f"Unknown alternative CIP hierarchy level {kind}")
        if not value or code in target:
            raise ValueError(f"Invalid alternative CIP {kind} {code}")
        target[code] = value
    verify_class_inventory(classes, standard)
    if set(groups.values()) - broad.keys() or set(parents.values()) - groups.keys():
        raise ValueError("Alternative CIP grouping parents disagree")
    result = {}
    for code, parent in classes.items():
        subgroup = parent if parent in groups else parents[parent]
        result[code] = (groups[subgroup], subgroup.rstrip("."))
    return result


def outcome_crosswalk(codes, standard, field_members, qualification_members, metadata, table):
    with source_input(ALT_ID, fields.CIP_INDEX, "The alternative CIP Canada 2021 class parents could not be verified."):
        with fetch(ALT_URL).open(encoding="utf-8-sig", newline="") as f:
            parents = alternative_class_parents(f, standard)
    roots = [row["id"] for row in field_members.values() if row["parentId"] is None]
    if len(roots) != 1:
        raise ValueError("Missing outcomes all-fields member")
    links = {}
    for member in field_members.values():
        parent = field_members.get(member["parentId"])
        if not parent or parent["id"] == roots[0]:
            continue
        broad = parent["classificationCode"].zfill(2)
        narrow = member["classificationCode"].zfill(2)
        key = broad, narrow
        if key in links:
            raise ValueError(f"Duplicate outcomes alternative classification {key}")
        links[key] = [parent["id"], member["id"]]
    if not links.keys() <= set(parents.values()):
        raise source_error("The graduate table's field codes disagree with the alternative CIP groupings.",
                           (f"statcan-{table}", table_url(table)), (ALT_ID, fields.CIP_INDEX),
                           detail="Unknown outcomes alternative classification codes")
    professional = next(m["id"] for m in qualification_members.values() if m["label"] == "Professional degree")
    note = next(n["footnotesEn"] for n in metadata["footnote"]
                if n["link"]["dimensionPositionId"] == 2 and str(n["link"]["memberId"]) == professional
                and "6-digit classes" in n["footnotesEn"])
    professional_codes = set(re.findall(r"\b\d{2}\.\d{4}\b", note))
    if not professional_codes:
        raise ValueError("Invalid professional-degree CIP footnote")
    if not professional_codes <= parents.keys():
        raise source_error("The graduate table's professional-degree footnote names an unverified CIP class.",
                           (f"statcan-{table}", table_url(table)), (ALT_ID, fields.CIP_INDEX),
                           detail="Invalid professional-degree CIP footnote")
    output = {}
    for code in codes:
        ids = links.get(parents.get(code), [])
        result = {"fieldIds": ids, "reason": None}
        if not ids:
            result["reason"] = UNCLASSIFIED if code not in standard else "This alternative subgroup is outside the graduate table."
        if code in professional_codes:
            result["professionalQualificationId"] = professional
            result["qualificationNote"] = ("Statistics Canada groups undergraduate and post-baccalaureate "
                                            "non-graduate degree programs in this class under Professional degree.")
        output[code] = result
    return output
