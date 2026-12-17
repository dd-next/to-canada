"""Reproduce the reviewed employer and provincial draw extracts from saved official pages.

This edition is deliberately pinned. Review new dates, sources and layouts before
changing these checks. A failed refresh never overwrites the published files.
Requires lxml and pdftotext, outside the regular pipeline. See IMMIGRATION_EXPLORER.md.
"""
import argparse
import hashlib
import json
import re
import subprocess
from datetime import datetime
from pathlib import Path

from lxml import html

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / 'public' / 'data'
CHECKED = '2026-12-15'
BC = 'https://www.welcomebc.ca/immigrate-to-b-c/about-the-bc-provincial-nominee-program'
SOURCES = {
    'aaip': ('https://www.alberta.ca/aaip-processing-information', '2026-12-03'),
    'bc': (BC + '/invitations-to-apply', '2026-12-10'),
    'bc-occupations': (BC + '/the-bc-provincial-nominee-program', '2026-06-17'),
    'aip-Nova': ('https://liveinnovascotia.com/sites/default/files/2024-07/Designated_AIP_employers.pdf', '2026-12-01'),
    'rcip-steinbach-Designated': ('https://southeastmanitoba.com/wp-content/uploads/2026/12/RCIP-Designated-Employers-1.pdf', None),
    'rcip-timmins-Designated': ('https://timminsedc.com/wp-content/uploads/2026/10/Designated-Employer-List-Timmins-Regional-RCIP-FCIP.pdf', '2026-10-07'),
    'rcip-altona-rhineland-Designated': ('https://ared-rpga.com/immigration/rcip-employers/', None),
    'rcip-sault-ste-marie-Designated': ('https://welcometossm.com/designated-employers/', None),
}


def require(ok, message):
    if not ok:
        raise ValueError(message)


def text(element):
    return ' '.join(element.text_content().split())


def html_page(path):
    return html.fromstring(path.read_text(encoding='utf-8'))


def pdf(path):
    return subprocess.check_output(['pdftotext', '-layout', str(path), '-'], encoding='utf-8')


def nova_scotia(path):
    source = pdf(path)
    require(source.count('Current as of December 01, 2026') == 38, 'Unexpected Nova Scotia edition')
    names = []
    for line in source.splitlines():
        line = line.strip()
        if line.startswith('•'):
            names.append(line[1:].strip())
        elif names and line and not line.startswith('Current as of'):
            names[-1] += ' ' + line
    require(len(names) == 1589 and len(set(names)) == 1589, 'Unexpected Nova Scotia list')
    return names


def timmins(path):
    pages = pdf(path).strip().split('\f')
    require(len(pages) == 4 and 'Updated as of October 7, 2026' in pages[-1], 'Unexpected Timmins edition')
    pilots = {'RCIP': [], 'FCIP': []}
    # Employer name column starts at a different offset on each page.
    for page, column in zip(pages, [21, 13, 16, 22]):
        for line in page.splitlines():
            if line.strip() == 'Residence':
                require(pilots['RCIP'][-1].endswith('Teck Pioneer'), 'Unexpected line continuation')
                pilots['RCIP'][-1] += ' Residence'
            entry = re.fullmatch(r'(.+?)\s+(RCIP/FCIP|RCIP|FCIP)', line[column:].strip())
            if entry:
                for pilot in entry[2].split('/'):
                    pilots[pilot].append(entry[1])
    # The PDF lists Millson Forestry Service in two sectors.
    grouped = {k: list(dict.fromkeys(v)) for k, v in pilots.items()}
    require(len(grouped['RCIP']) == 166 and len(grouped['FCIP']) == 38, 'Unexpected Timmins list')
    return grouped


def steinbach(path):
    pages = pdf(path).strip().split('\f')
    require(len(pages) == 3, 'Unexpected Southeast Manitoba page count')
    names = []
    for i, (page, expected) in enumerate(zip(pages, (15, 23, 11))):
        lines = [line.strip() for line in page.splitlines() if line.strip()]
        if i == 0:
            require(lines.pop(0) == 'List of Designated Employers:', 'Missing list heading')
        require(len(lines) == expected + 2 and lines[-2].startswith('PO Box 4450 STN Main, Steinbach')
                and lines[-1] == 'www.southeastmanitoba.com', 'Unexpected Southeast Manitoba layout')
        names.extend(lines[:-2])
    require(len(set(names)) == 49 and not any('@' in n for n in names), 'Unexpected Southeast Manitoba list')
    return names


def directory(raw):
    altona = [text(row) for row in html_page(raw / 'rcip-altona-rhineland-Designated').xpath('//table//tr') if text(row)]
    sault = html_page(raw / 'rcip-sault-ste-marie-Designated').xpath('//p[contains(., "ALGOMA TUBES")]')[0]
    sault = [text(row) for row in [sault] + sault.xpath('following-sibling::p') if text(row)]
    require(len(altona) == 24 and len(sault) == 150, 'Unexpected community list')
    regional = timmins(raw / 'rcip-timmins-Designated')
    return [
        ('aip', 'Nova Scotia', 'aip-Nova', nova_scotia(raw / 'aip-Nova')),
        ('rcip-altona-rhineland', 'Altona / Rhineland, MB', 'rcip-altona-rhineland-Designated', altona),
        ('rcip-sault-ste-marie', 'Sault Ste. Marie, ON', 'rcip-sault-ste-marie-Designated', sault),
        ('rcip-steinbach', 'Steinbach / Southeast Manitoba, MB', 'rcip-steinbach-Designated', steinbach(raw / 'rcip-steinbach-Designated')),
        *[(pilot.lower() + '-timmins', 'Timmins region, ON', 'rcip-timmins-Designated', names)
          for pilot, names in regional.items()],
    ]


def draws(path, is_bc):
    page = html_page(path)
    heading = 'Selection factors' if is_bc else 'Minimum score of invited candidates'
    table, = [t for t in page.xpath('//table') if heading in text(t)]
    records = []
    remaining = 0
    for row in table.xpath('.//tr')[1:]:
        cells = row.xpath('./th|./td')
        if not remaining:
            cell = cells.pop(0)
            date = datetime.strptime(text(cell), '%B %d, %Y').date().isoformat()
            remaining = int(cell.get('rowspan', 1))
        remaining -= 1
        if len(cells) == 1:  # Shared invitation count and score, two veterinary subgroups.
            require(is_bc and '32104' in text(cells[0]) and records[-1]['date'] == date and
                    records[-1]['focus'] == 'Care: Veterinary Care', 'Unexpected shared row')
            records[-1]['criteria'] += '. ' + text(cells[0])
            continue
        focus, *criteria, score, count = [text(c) for c in cells]
        require(len(criteria) == int(is_bc) and re.fullmatch(r'\d+|<5|Less than 10', count), 'Unexpected draw')
        records.append(dict(date=date, focus=focus, criteria=criteria[0].rstrip(' *') if is_bc else None,
                            score=None if score == 'N/A' else int(score), invitations=count))
    require(not remaining and len(records) == (52 if is_bc else 101), 'Unexpected table size')
    return records


def bc_targets(path):
    data = text(html_page(path)).split('Selection of workers The BC PNP prioritizes')[1].split('InnovateThe BC PNP issues')[0]
    groups = ['Health care', 'Childcare', 'Education', 'Veterinary care', 'Construction trades']
    result = {}
    for i, group in enumerate(groups):
        portion = data.split(group)[-1]
        if i + 1 < len(groups):
            portion = portion.split(groups[i + 1])[0]
        result[group] = re.findall(r'\d{5}', portion)
    result = {k: list(dict.fromkeys(v)) for k, v in result.items()}
    require([len(v) for v in result.values()] == [31, 1, 2, 2, 9], 'Unexpected BC occupation groups')
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('raw', type=Path, help='Directory of saved documents named as in SOURCES')
    parser.add_argument('--write', action='store_true', help='Write the reviewed edition instead of validating')
    parser.add_argument('--employers-only', action='store_true', help='Process employer lists independently of provincial draws')
    args = parser.parse_args()
    raw = args.raw

    def metadata(key):
        url, edition = SOURCES[key]
        checked = '2026-12-17' if key.startswith(('rcip-', 'aip-')) else CHECKED
        return dict(url=url, edition=edition, checked=checked, sha256=hashlib.sha256((raw / key).read_bytes()).hexdigest())

    employers = [dict(program=program, area=area, **metadata(key), names=names)
                 for program, area, key, names in directory(raw)]
    output = {'designated-employers': employers}
    if not args.employers_only:
        rounds = [dict(province=province, **metadata(key), rows=draws(raw / key, province == 'BC'))
                  for province, key in [('AB', 'aaip'), ('BC', 'bc')]]
        targets = dict(**metadata('bc-occupations'), groups=bc_targets(raw / 'bc-occupations'))
        output['provincial-draws'] = dict(rounds=rounds, targets=targets)
    for name, data in output.items():
        path = DATA / f'{name}.json'
        if args.write:
            path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
        else:
            require(json.loads(path.read_text(encoding='utf-8')) == data, f'{name} differs from the reviewed edition')
        print(f'{name} validated')


if __name__ == '__main__':
    main()
