"""Rebuild the reviewed study cap edition. Only replace the snapshot after all checks pass."""
from __future__ import annotations

import argparse
import html
import json
import re
import sys
from pathlib import Path

from openpyxl import load_workbook

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from common.fetch import ROOT, fetch, meta_for

OUTPUT = ROOT / 'src/data/permit-allocations.json'
IRCC = 'https://www.canada.ca/en/immigration-refugees-citizenship/'
NOTICES = IRCC + 'news/notices/'
COMMITTEES = IRCC + 'corporate/transparency/committees/'
PUBLISHER = 'Immigration, Refugees and Citizenship Canada (IRCC)'
NAMES = {
    'Alberta': 'AB', 'British Columbia': 'BC', 'Manitoba': 'MB', 'New Brunswick': 'NB',
    'Newfoundland and Labrador': 'NL', 'Northwest Territories': 'NT', 'Nova Scotia': 'NS',
    'Nunavut': 'NU', 'Ontario': 'ON', 'Prince Edward Island': 'PE', 'Quebec': 'QC',
    'Saskatchewan': 'SK', 'Yukon': 'YT', 'Total': 'CA',
}
NOTICES_BY_YEAR = {
    2024: ('2024-04-05', IRCC + 'news/2024/04/minister-miller-issues-statement-on-international-student-allocations-for-provinces-and-territories.html'),
    2025: ('2025-01-24', NOTICES + '2025-provincial-territorial-allocations-under-international-student-cap.html'),
    2026: ('2025-11-25', NOTICES + '2026-provincial-territorial-allocations-under-international-student-cap.html'),
    2027: ('2026-12-01', NOTICES + '2027-provincial-territorial-allocations-international-student-cap.html'),
}
# The first two application limits are distinct from the federal issuance targets.
LIMITS = {
    2024: ('2024-02-03', 606250, '2024-01-22', '2025-01-21'),
    2025: ('2025-01-18', 550162, '2025-01-22', '2025-12-31'),
    2026: ('2025-12-20', 309670, '2026-01-01', '2026-12-31'),
    2027: (None, 309670, '2027-01-01', '2027-12-31'),
}
# Checked against the notices, including the 2026 notice's retrospective target for 2024.
PLANS = {
    2024: (485000, None, None), 2025: (437000, None, None),
    2026: (408000, 155000, 253000), 2027: (403000, 150000, 253000),
}
DATASET = '9b34e712-513f-44e9-babf-9df4f7256550'
WORKBOOK = 'https://www.ircc.canada.ca/opendata-donneesouvertes/data/Open%20Data%20-%20OPS%20SP%20Processed%20en.xlsx'


def require(ok, message):
    if not ok:
        raise ValueError(message)


def clean(raw):
    return ' '.join(html.unescape(re.sub(r'<[^>]*>', ' ', raw)).split())


def table(page, label):
    hits = [t for t in re.findall(r'<table\b.*?</table>', page, re.I | re.S) if label in clean(t)]
    require(len(hits) == 1, f'Expected exactly one table containing {label}')
    rows = re.findall(r'<tr\b.*?</tr>', re.sub(r'<sup\b.*?</sup>', '', hits[0], flags=re.I | re.S), re.I | re.S)
    return [[clean(c) for c in re.findall(r'<t[dh]\b[^>]*>(.*?)</t[dh]>', r, re.I | re.S)] for r in rows]


def count(cell):
    require(re.fullmatch(r'(?:0|[1-9]\d*|[1-9]\d{0,2}(?:,\d{3})+)', str(cell)), f'Invalid count {cell!r}')
    return int(str(cell).replace(',', ''))


def column(rows, index, header):
    require(rows[-15][index] == header and len(rows) in (15, 16), f'Unexpected column or row count for {header}')
    values = {}
    for row in rows[-14:]:
        name = row[0]
        require(name in NAMES and NAMES[name] not in values, f'Unknown or duplicate jurisdiction {name}')
        values[NAMES[name]] = count(row[index])
    return values


def extract_plan(year, page):
    total, arrivals, extensions = PLANS[year]
    require(all(f'{n:,}' in clean(page) for n in PLANS[year] if n is not None), f'{year} issuance figures changed')
    allocations = table(page, {2024: 'Revised PT Allocations with Top-Up', 2025: 'Total Allocations',
                               2026: '2026 allocations for all', 2027: '2027 application allocation'}[year])
    targets = None
    if year == 2024:
        targets = allocations
    elif year == 2025:
        targets = table(page, 'Expected number of study permits')
    elif year == 2026:
        targets = table(page, '2026 study permit target')
    spaces = column(allocations, -2 if year == 2024 else -1, {
        2024: 'Revised PT Allocations with Top-Up (A+C)', 2025: 'Total Allocations',
        2026: '2026 allocations for all PAL/TAL-required applications', 2027: '2027 application allocation',
    }[year])
    expected = column(targets, -1, {
        2024: 'Projected SPs Approved (same as B',
        2025: 'Expected number of study permits to be issued to all PAL/TAL-required cohorts',
        2026: '2026 study permit target for PAL/TAL-required cohorts',
    }[year]) if targets else {}
    by_code = {code: {'spaces': value, 'target': expected.get(code)} for code, value in spaces.items()}
    if year == 2025:
        graduate = column(allocations, 1, 'Allocations for Graduate Students')
        other = column(allocations, 2, 'Allocations for All Other PAL/TAL-Required Students')
        for code, row in by_code.items():
            require(graduate[code] + other[code] == row['spaces'], f'Invalid cohort split for {code}')
            row.update(graduate=graduate[code], other=other[code])
    _, maximum, start, end = LIMITS[year]
    return dict(year=year, start=start, end=end, maximum=maximum, issuance=total, newArrivals=arrivals,
                extensions=extensions, regions=by_code)


def processed_applications(path):
    wb = load_workbook(path, read_only=True, data_only=True)
    try:
        rows = list(wb.active.values)
    finally:
        wb.close()
    require('New Study Permit Applications (in Persons)' in rows[2][0] and
            'January 2023 to September 2026' in rows[2][0] and rows[6][0] == 'Total' and
            any('approved, refused and withdrawn' in str(row[0]) for row in rows) and
            any('MBR as of October 6, 2026' in str(row[0]) for row in rows), 'Review the IRCC processing edition')
    totals = {}
    for i, year in enumerate(rows[4]):
        if isinstance(year, int):
            stop = i + (9 if year == 2026 else 12)
            require(rows[5][i].strip() == 'January' and rows[5][stop] == 'Total', 'Period changed')
            totals[year] = count(rows[6][stop])
    require(list(totals) == [2023, 2024, 2025, 2026], 'Processing periods changed')
    return totals


def validate(plans):
    require([p['year'] for p in plans] == list(LIMITS), 'Missing or unordered cap years')
    for plan in plans:
        year, regions = plan['year'], plan['regions']
        require(set(regions) == set(NAMES.values()), f'{year} jurisdictions')
        for key in ('spaces', 'target'):
            cells = [r[key] for r in regions.values()]
            if year == 2027 and key == 'target':
                require(all(v is None for v in cells), '2027 target breakdown is unpublished')
                continue
            require(all(type(v) is int and v >= 0 for v in cells), f'{year} missing {key}')
            # The April 2024 table's final national allocation exceeds its 13 rows by one.
            provincial_sum = sum(row[key] for code, row in regions.items() if code != 'CA')
            expected_gap = 1 if year == 2024 and key == 'spaces' else 0
            require(regions['CA'][key] - provincial_sum == expected_gap, f'{year} {key} sum')
        require(regions['CA']['spaces'] == (552095 if year == 2024 else plan['maximum']), 'National allocation')
        if plan['newArrivals'] is not None:
            require(plan['issuance'] == plan['newArrivals'] + plan['extensions'], 'Invalid national split')
    require(all(plans[-1]['regions'][code]['spaces'] == row['spaces'] for code, row in plans[-2]['regions'].items()),
            '2027 notice says allocations are unchanged')


def build():
    sources = []

    def read(sid, url, title, period, method, limit, release, *checks, publisher=PUBLISHER, workbook=False):
        path = fetch(url)
        meta = meta_for(path)
        raw = '' if workbook else path.read_text(encoding='utf-8', errors='replace')
        text = clean(raw)
        require(all(s in text for s in checks), f'Review content for {sid}')
        if url.startswith(IRCC):
            require(f'name="dcterms.modified" title="W3CDTF" content="{release}"' in raw, f'Review new edition for {sid}')
        geography = {'bc-study-attestation': 'British Columbia', 'mb-study-attestation': 'Manitoba'}.get(sid, 'Canada')
        if sid.startswith('ircc-allocations-'):
            geography = 'Canada, provinces and territories'
        source = dict(id=sid, title=title, publisher=publisher, url=url, referencePeriod=period, geographyLabel=geography,
                      transformations=[method], notes=[limit, 'Weekly content verification. Changes require manual review.'],
                      retrievedAt=meta['retrievedAt'], sha256=meta['sha256'],
                      licence='Government of Canada website terms and conditions' if publisher == PUBLISHER else 'Provincial website terms')
        if release:
            source['releaseDate'] = release
        if url.startswith(IRCC):
            published = re.search(r'name="dcterms.issued" title="W3CDTF" content="([0-9-]+)"', raw)
            require(published, f'Missing publication date for {sid}')
            if published[1] != release:
                source['notes'].append(f'First published {published[1]}. The edition date records the latest update.')
        if workbook:
            source.update(url='https://open.canada.ca/data/en/dataset/' + DATASET, downloadUrl=url,
                          licence='Open Government Licence – Canada', datasetModified=catalogue['metadata_modified'])
            source['notes'].append('The edition date records the catalogue update. The workbook cites October 6, 2026 as its data source date.')
        sources.append(source)
        return path if workbook else raw

    index = clean(fetch(NOTICES[:-1] + '.html').read_text())
    require('2027 provincial and territorial allocations' in index and
            not re.search(r'20(?:2[89]|[3-9]\d) provincial and territorial allocations', index, re.I), 'Review the latest IRCC notices')
    plans = []
    for year, (date, url) in NOTICES_BY_YEAR.items():
        page = read(f'ircc-allocations-{year}', url, f'{year} international student cap and allocations', str(year),
                    'Read final application spaces and separately published permit projections for Canada, provinces and territories.',
                    {2024: 'The national allocation exceeds the sum of the final provincial and territorial rows by one.',
                     2025: 'The target table totals 316,276. The accompanying text says 316,267.',
                     2026: 'Nunavut has no allocated spaces despite a published issuance target.',
                     2027: 'The notice gives no jurisdiction-level issuance targets.'}[year], date, str(year))
        if year == 2025:
            require('316,267' in clean(page), 'Review the text and table discrepancy in 2025')
        if year == 2026:
            require(all(v in clean(page) for v in ('49,000', '115,000', '64,000', '485,000')), 'Review national targets')
        plans.append(extract_plan(year, page))
        publication, maximum, start, end = LIMITS[year]
        if publication:
            read(f'gazette-study-cap-{year}', f'https://gazette.gc.ca/rp-pr/p1/{publication[:4]}/{publication}/html/notice-avis-eng.html',
                 f'Canada Gazette · {year} study permit ministerial instructions', f'{start} to {end}',
                 'Read the national maximum for applications accepted for processing.',
                 'The instructions exempt certain applicants. An intake ceiling does not measure applications received.',
                 publication, f'maximum of {maximum:,} study permit applications'.replace(',', ' '))
    validate(plans)

    catalogue = json.loads(fetch('https://open.canada.ca/data/api/action/package_show?id=' + DATASET).read_text())['result']
    require(any(r['url'].replace(' ', '%20') == WORKBOOK for r in catalogue['resources']), 'New processing resource')
    processed = processed_applications(read('ircc-study-processed', WORKBOOK, 'New study permit applications processed by IRCC',
        'January 2023 to September 2026', 'Use the national Total row and annual columns in persons. The final year is partial.',
        'Includes approved, refused and withdrawn cases. Counts are rounded to five. Processing may follow submission in a previous year.',
        catalogue['metadata_modified'][:10], workbook=True))
    stats = read('ircc-student-arrivals', IRCC + 'corporate/reports-statistics/statistics-open-data/immigration-stats/students-workers.html',
                 'Student arrivals and people holding a study permit in Canada', 'December 2023 to September 2026',
                 'Read annual arrivals and separate month-end counts of study permit holders for Canada.',
                 'Arrivals exclude extensions and asylum claimants. Stocks exclude asylum claimants, protected persons and related groups.',
                 '2026-11-17', 'permit extensions', 'protected persons', 'Sep-26')
    annual = table(stats, 'New student and worker arrivals to Canada – Annual')
    require([r[0] for r in annual[1:]] == ['2024', '2025', '2026 (Jan-September)'], 'Arrival periods changed')
    arrivals = {int(r[0][:4]): count(r[1]) for r in annual[1:]}
    holders = {r[0]: count(r[1]) for r in table(stats, 'People who hold a study permit')[1:]}
    observations = [dict(period='Jan–Sep 2026' if year == 2026 else str(year), processed=processed[year],
                         arrivals=arrivals.get(year), holders=holders['Sep-26' if year == 2026 else f'Dec-{year % 100}'])
                    for year in processed]
    read('ircc-permits-issued-2025', COMMITTEES + 'cimm-may-04-2026/international-students.html',
         'International students · briefing for May 4, 2026', '2025', 'Use IRCC’s approximate national count of permits issued.',
         'Includes new arrivals and extensions. Separate from the count of individual holders.', '2026-09-04',
         'roughly 403,600 permits were issued, including new arrivals and permit extensions')
    read('ircc-study-cap-impacts', COMMITTEES + 'cow-may-28-2026/student-cap-impacts-institutions.html',
         'Student cap impacts on institutions · briefing for May 28, 2026', '2024 and 2025',
         'Check whether all available spaces were used across Canada.', 'The briefing gives no count of unused spaces.',
         '2026-09-25', 'provinces and territories did not use all the spaces available to them')
    read('bc-study-attestation', 'https://www2.gov.bc.ca/gov/content/education-training/post-secondary-education/international-education',
         'International education · provincial attestation letters', 'April 2025 guidance',
         'Identify how students obtain a letter in British Columbia.', 'Check current federal exemptions separately.',
         '2025-04-23', 'April 23, 2025', 'issues Provincial Attestation Letters to eligible post-secondary institutions',
         publisher='Government of British Columbia')
    read('mb-study-attestation', 'https://www.edu.gov.mb.ca/ie/study/att_letters.html',
         'Manitoba’s provincial attestation letters for new international students', 'Undated guidance on the 2024 process',
         'Identify who provides a letter in Manitoba.', 'Use only for delivery instructions. Federal exemption rules have changed.',
         None, 'will not issue the PAL directly to students', publisher='Manitoba Advanced Education and Training')
    return dict(plans=plans, observations=observations, approximateIssued2025=403600, sources=sources)


def comparable(snapshot):
    # Ignore volatile download timestamps and hashes of pages with dynamic navigation.
    return {**snapshot, 'sources': [
        {k: v for k, v in source.items() if k not in ('retrievedAt', 'sha256')} for source in snapshot['sources']
    ]}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true', help='Read live sources and compare without replacing the snapshot')
    args = parser.parse_args()
    if args.check:
        import os
        os.environ['NORTHWARD_REFRESH'] = '1'
    result = build()
    if args.check:
        require(comparable(result) == comparable(json.loads(OUTPUT.read_text())), 'Review changed study permit allocations or outcomes')
        print('Verified 2024–2027 IRCC allocations, 13 jurisdictions and 13 official source records.')
        return
    staged = OUTPUT.with_suffix('.tmp')
    staged.write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n')
    staged.replace(OUTPUT)


if __name__ == '__main__':
    main()
