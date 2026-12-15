"""Rebuild move-in references from table 6.0 of the matching CMHC Canada workbook."""
import json
import sys
from contextlib import closing
from pathlib import Path

import openpyxl

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path[:0] = [str(HERE), str(HERE.parent)]
from cmhc import GROUPS, UT, cell, find_row
from common.fetch import fetch, meta_for

DATA = ROOT / 'src' / 'data'
OUTPUT = DATA / 'budget-turnover.json'
CENTRES = {
    'ottawa': 'Ottawa-Gatineau CMA (Ont. part)',
    'gatineau': 'Ottawa-Gatineau CMA (Qué. part)',
    'kitchener-waterloo': 'Kitchener-Cambridge-Waterloo CMA',
    'sudbury': 'Greater Sudbury/Grand Sudbury CMA',
    'abbotsford-mission': 'Abbotsford-Mission CMA',
}


def read_table(rows, period, centres):
    if (rows[1][0] != '6.0 Average Rent for Turnover and Non-turnover Units'
            or 'Privately Initiated Apartment Structures of Three Units and Over' not in rows[3][0]
            or rows[6][10] != 'Turnover units' or rows[9][0] != 'Centre'
            or not any('based on the 2021 census geographic definitions' in str(r[0]) for r in rows)):
        raise ValueError('Review CMHC table or boundary definitions')
    result = {}
    for dguid, name in centres.items():
        row = find_row(rows[10:], name)
        values = {}
        for i, (heading, key) in enumerate(GROUPS[:-1]):
            column = 4 * (i + 1)
            if (rows[7][column - 1] != heading or rows[8][column - 2] != 'Average rent ($)'
                    or rows[9][column] != 'Oct-' + period[2:4]):
                raise ValueError(f'Review {heading} turnover rent for {period}')
            value = cell(row, column)
            if value['value'] is not None and not 0 < value['value'] <= 10000:
                raise ValueError(f'Unexpected turnover rent for {name}')
            values[UT[key]] = value
        result[dguid] = values
    return result


def build():
    municipal = json.loads((DATA / 'municipal-rents.json').read_text(encoding='utf-8'))
    metadata = municipal['cmhc']
    period = metadata['period']
    url = metadata['files']['CA']['url']
    if not period.endswith('-10') or not url.endswith(f"/{period[:4]}/rmr-canada-{period[:4]}-en.xlsx"):
        raise ValueError('Review CMHC edition')
    path = fetch(url, max_age_days=1)
    main = json.loads((ROOT / 'public/data/observations.json').read_text(encoding='utf-8'))
    centres = {}
    for item in main:
        if item['metricId'] != 'rent_cmhc_avg_1br' or item['placeId'] in ('whitehorse', 'yellowknife', 'brandon'):
            continue
        geo = item['geo']
        if item['period'] != period or item['sourceId'] != 'cmhc-rms-' + period[:4] or geo['vintage'] != '2021':
            raise ValueError('Refresh the core and municipal survey together')
        centres[geo['dguid']] = CENTRES.get(item['placeId'], geo['name'] + ' ' + geo['level'].upper())
    extras = [r for r in municipal['byCsd'].values() if 'turnover2br' in r]
    centres.update({r['censusDguid']: r['centre'] for r in extras})
    if len(centres) != 39 or len(set(centres.values())) != 39:
        raise ValueError('Review changed turnover coverage')
    with closing(openpyxl.load_workbook(path, read_only=True, data_only=True)) as book:
        values = read_table(list(book['Table 6.0'].values), period, centres)
    for extra in extras:
        if values[extra['censusDguid']]['2 bedroom'] != extra['turnover2br']['changed']:
            raise ValueError(f"Check turnover price for {extra['centre']}")
    return {'period': period, 'url': url, 'retrieved': meta_for(path)['retrievedAt'][:10], 'byArea': values}


if __name__ == '__main__':
    snapshot = build()
    OUTPUT.write_text(json.dumps(snapshot, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
