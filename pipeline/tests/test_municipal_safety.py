"""Verify the snapshot offline, or run this file with --online to compare StatCan.
Review geographic footnotes before using --refresh for the July 22, 2026 edition.
"""
import csv
import io
import json
import re
import sys
import subprocess
import zipfile
from pathlib import Path

DATA = Path(__file__).resolve().parents[2] / 'src/data'
FILE = DATA / 'municipal-safety.json'
TABLES = {'BC': ('35100063', 'British Columbia'), 'AB': ('35100190', 'Alberta')}
PLACES = {p['id']: p for p in json.loads((DATA / 'municipalities.json').read_text())
          if p['province'] in TABLES}
GAPS = {'tofino', 'ucluelet', 'golden', 'jasper'}


def download():
    result = {}
    for code, (table, province) in TABLES.items():
        names = {p['name'].replace('.', ''): key for key, p in PLACES.items()
                 if p['province'] == code}
        url = f'https://www150.statcan.gc.ca/n1/tbl/csv/{table}-eng.zip'
        response = subprocess.check_output(["curl", "-fsSL", "--max-time", "60", url])
        archive = zipfile.ZipFile(io.BytesIO(response))
        with archive.open(table + '.csv') as source:
            for row in csv.DictReader(io.TextIOWrapper(source, encoding='utf-8-sig')):
                year = row['REF_DATE']
                if year not in ('2024', '2025') or row['Statistics'] != 'Crime severity index':
                    continue
                name, _, area = row['GEO'].partition(', ')
                if name not in names or not re.fullmatch(
                    province + r', (Royal Canadian Mounted Police, )?municipal \[\d{5}\]', area
                ):
                    continue
                if row['STATUS'] == '..' and not row['VALUE']:
                    continue  # Includes the inactive Fernie series 59018.
                assert not row['STATUS'] and row['UOM'] == 'Index'
                record = result.setdefault(names[name], {'service': row['GEO']})
                assert record['service'] == row['GEO'] and year not in record
                record[year] = float(row['VALUE'])
    return result


def test_municipal_safety():
    rows = json.loads(FILE.read_text())
    assert rows.keys() == PLACES.keys() - GAPS
    assert len({row['service'] for row in rows.values()}) == len(rows) == 34
    for key, row in rows.items():
        place = PLACES[key]
        assert row['service'].startswith(place['name'].replace('.', '') + ', ' + TABLES[place['province']][1])
        assert ', municipal [' in row['service']
        assert all(0 <= row[y] < float('inf') for y in ('2024', '2025'))
    assert rows['fernie']['service'].endswith('[59043]')
    assert rows['drumheller']['service'].endswith('[48715]')
    assert rows['banff']['2025'] == 60.5
    assert rows['nanaimo']['2025'] == 113.61


if __name__ == '__main__':
    if '--refresh' in sys.argv:
        FILE.write_text(json.dumps(download(), indent=2, sort_keys=True) + '\n')
    test_municipal_safety()
    if '--online' in sys.argv:
        assert download() == json.loads(FILE.read_text())
    print('Verified 34 municipal police services and four gaps.')
