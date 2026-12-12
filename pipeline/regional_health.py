"""Join Canadian indicators to verified regional codes. Refresh is all or nothing."""
import csv
from collections import Counter, defaultdict
from datetime import datetime, timezone
from io import TextIOWrapper
import json
import math
from pathlib import Path
import re
import subprocess
from tempfile import TemporaryDirectory
from zipfile import ZipFile

import openpyxl

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'src/data/regional-health.json'
STATS = 'https://www150.statcan.gc.ca/n1'
CIHI = 'https://www.cihi.ca/sites/default/files/document/'
SOURCES = {
    'national': f'{STATS}/pub/82-402-x/2026001/corr/COMPREHENSIVE_HR2025_21.csv',
    'ontario': f'{STATS}/pub/82-402-x/2026001/corr/OHR_HR2025_21.csv',
    'bc': f'{STATS}/pub/82-402-x/2026001/corr/BCHSDA_HR2025_21.csv',
    'alberta': f'{STATS}/pub/82-402-x/2025001/corr/AB_HR2024_21.csv',
    'provider': CIHI + 'data-file/880-canadians-with-a-primary-health-care-provider-data-table-en.xlsx',
    'nextDay': CIHI + 'data-file/888-canadians-with-same-day-or-next-day-access-to-a-health-provider-data-table-en.xlsx',
    'emergency': CIHI + 'data-file/811-emergency-department-wait-time-for-physician-initial-assessment-data-table-en.xlsx',
    'supply': CIHI + 'supply-distribution-migration-physicians-in-canada-2025-data-tables-en.xlsx',
    'hospital': f'{STATS}/en/pub/13-26-0001/2020001/ODHF_v1.1.zip',
    '13100805': f'{STATS}/tbl/csv/13100805-eng.zip',
    '13100484': f'{STATS}/tbl/csv/13100484-eng.zip',
}
# Tables 880/888 use the pre-corridor Alberta zones and BC authorities.
# Other CIHI region labels and codes come directly from SMDB Table C.
ALTERNATES = {
    '4831': 'South Zone', '4832': 'Calgary Zone', '4833': 'Central Zone',
    '4834': 'Edmonton Zone', '4835': 'North Zone', '5910': 'Interior Health',
    '5920': 'Fraser Health', '5930': 'Vancouver Coastal Health', '5940': 'Island Health',
    '5950': 'Northern Health',
}
PROVINCES = dict(zip('10 11 12 13 24 35 46 47 48 59 60 61 62'.split(),
                     'Newfoundland and Labrador|Prince Edward Island|Nova Scotia|New Brunswick|Quebec|Ontario|Manitoba|Saskatchewan|Alberta|British Columbia|Yukon|Northwest Territories|Nunavut'.split('|'), strict=True))
TERRITORIES = {'60', '61', '62'}


def unique(rows, key, value):
    if key in rows:
        raise ValueError(f'Duplicate {key}')
    rows[key] = value


def numeric(value, upper):
    if type(value) not in (float, int) or not math.isfinite(value) or not 0 <= value <= upper:
        raise ValueError(f'Invalid value {value}')
    return value


def geography(files, csds):
    joined = {}
    for key, field, province in [('national', 'HRUID2025', ''), ('ontario', 'OHRUID2025', '35'),
                                 ('bc', 'BCHSDAUID2025', '59'), ('alberta', 'HRUID2024', '48')]:
        grouped = defaultdict(set)
        with files[key].open(encoding='latin1') as stream:
            rows = csv.reader(stream)
            if next(rows)[:3] != ['DBUID2021', 'CSDUID2021', field]:
                raise ValueError(f'Unexpected geography edition {key}')
            for db, csd, code, *_ in rows:
                if csd not in csds:
                    continue
                if not (code.isdigit() and len(code) == 4 and code[:2] == csd[:2] == db[:2]):
                    raise ValueError(f'Invalid block {db} for {csd} and {code}')
                grouped[csd].add(code)
        expected = {csd for csd in csds if csd.startswith(province)}
        if expected != grouped.keys():
            raise ValueError(f'Incomplete correspondence file {key}')
        joined[key] = grouped
    result = {}
    for csd in csds:
        # A CSD crossing a regional boundary is never assigned by centroid or majority.
        codes = joined['ontario'].get(csd) or joined['national'][csd]
        entry = {'region': sorted(codes)}
        for key in ['bc', 'alberta']:
            if csd in joined[key]:
                entry[key] = sorted(joined[key][csd])
        result[csd] = entry
    return result


def supply(path):
    book = openpyxl.load_workbook(path, read_only=True, data_only=True)
    table = list(book['Table C Health regions '].values)
    if 'Family medicine physicians per 100,000 population, 2025' != ' '.join(table[1][6].split()):
        raise ValueError('Unexpected physician measure')
    areas = {code: {'name': name} for code, name in ALTERNATES.items()}
    for _, code, name, _, _, _, rate, *_ in table[2:]:
        if not isinstance(code, int):
            continue
        code = str(code)
        delayed = code.startswith('35') and rate == '—'
        unique(areas, code, {'name': name.strip(), 'physicians': None if delayed else round(numeric(rate, 2000), 1)})
    territorial = list(book['Table 3.0 '].values)
    if ('2025' not in territorial[0][0] or territorial[1][11:14] != ('Y.T.', 'N.W.T.', 'Nun.')
            or territorial[2][0].strip() != '1.0 Family medicine'):
        raise ValueError('Check territorial supply')
    for code, value in zip(sorted(TERRITORIES), territorial[2][11:14], strict=True):
        unique(areas, code+'01', {'name': PROVINCES[code], 'physicians': round(numeric(value, 2000), 1)})
    book.close()
    return areas


def estimate(value, low, high, quality):
    if quality not in ('–', 'Use with caution'):
        raise ValueError(f'Unrecognized CIHI quality note {quality}')
    if value in ('Suppressed', 'Not available'):
        return {'value': None, 'reason': value}
    if not numeric(low, 100) <= numeric(value, 100) <= numeric(high, 100):
        raise ValueError('Invalid confidence interval')
    return {'value': value, 'low': low, 'high': high, 'caution': quality == 'Use with caution'}


def access(path, key, areas):
    emergency = key == 'emergency'
    book = openpyxl.load_workbook(path, read_only=True, data_only=True)
    edition = '2026-09-21' if emergency else '2026-10-06'
    if book['Instructions']['A4'].value != 'Creation date: ' + edition:
        raise ValueError(f'Review new CIHI {key} edition')
    # Province and full region name must agree. Central and Northern zones recur across provinces.
    names = {}
    for code, area in areas.items():
        unique(names, (PROVINCES[code[:2]], area['name']), code)
    rows = book['Table 1'].iter_rows(max_col=19, values_only=True)
    header = next(rows)[0]
    if header != {'provider': 'Table 1 Canadians With a Primary Health Care Provider',
                  'nextDay': 'Table 1 Canadians With Same Day or Next Day Access to a Health Provider',
                  'emergency': 'Table 1 Emergency Department Wait Time for Physician Initial Assessment'}[key]:
        raise ValueError(header)
    columns = next(rows)
    if columns[11 if emergency else 14] != ('90th percentile' if emergency else 'Percent (weighted)'):
        raise ValueError('Unexpected CIHI measure')
    for row in rows:
        if row[1] != 'Health region':
            continue
        if emergency:
            if row[9:11] != ('Fiscal year', '2025–2026'):
                continue
            if row[2] in ('Provincial Health Services Authority (B.C.)', 'Shared Health (Man.)', 'IWK Health (N.S.)'):
                continue  # Organizations have no geographic crosswalk.
            if row[14] not in ('–', 'Partial data coverage'):
                raise ValueError(row[14])
            info = {'p90': None if row[11] == 'Suppressed' else numeric(row[11], 200),
                    'partial': row[14] == 'Partial data coverage'}
        else:
            if row[9:14] != ('Adults', 'Calendar year', '2025', 'Not applicable', 'Not applicable'):
                continue
            info = estimate(*row[14:17], row[18])
        name = re.sub(r' \([A-Za-z.]+\)$', '', row[2])
        code = names[row[6], name]
        unique(areas[code], key, info)
    book.close()


def historical(path, table):
    family = table == '13100484'
    period = '2013' if family else '2021/2022'
    indicator = 'Regular family physician' if family else 'Has a regular healthcare provider'
    out = {}
    # Stream the large inactive table, retaining only the target series.
    with ZipFile(path) as archive, archive.open(table + '.csv') as raw:
        lines = TextIOWrapper(raw, encoding='utf-8-sig')
        keys = next(csv.reader(lines))
        for row in csv.DictReader((line for line in lines if indicator in line), fieldnames=keys):
            if row['REF_DATE'] != period or row['Characteristics'] not in (
                    'Percent', 'Low 95% confidence interval, percent', 'High 95% confidence interval, percent'):
                continue
            dguid = row['DGUID']
            if family:
                if row['Family physician'] != indicator or not re.fullmatch('2016A0002[1-5][0-9]', dguid):
                    continue
            elif (row['Age group'] != 'Total, 12 years and over' or row['Sex'] != 'Both sexes'
                  or row['Indicators'] != indicator or not re.fullmatch('2016S0503[0-9]{5}|2011S0505[0-9]{5}|2016A00026[012]', dguid)):
                continue
            if row['STATUS'] or row['UOM'] != 'Percent' or row['SCALAR_FACTOR'].strip() != 'units':
                raise ValueError(f"Review changed historical series {row['VECTOR']}")
            item = out.setdefault(dguid, {'name': row['GEO']})
            stat = {'Low': 'low', 'High': 'high', 'Percent': 'value'}[row['Characteristics'].split()[0]]
            unique(item, stat, numeric(float(row['VALUE']), 100))
    if len(out) != (10 if family else 37) or not all(r['low'] <= r['value'] <= r['high'] for r in out.values()):
        raise ValueError(f'Incomplete CCHS {table}')
    return out


def hospitals(path, places):
    counts = Counter()
    with ZipFile(path) as archive, archive.open('ODHF_v1.1/odhf_v1.1.csv') as raw:
        for r in csv.DictReader(TextIOWrapper(raw, encoding='latin1')):
            csd = r['CSDuid'].removesuffix('.0')
            if csd not in places or r['odhf_facility_type'] != 'Hospitals':
                continue
            if places[csd] != r['province'].upper() or r['Pruid'] != csd[:2]:
                raise ValueError(f'Hospital jurisdiction conflict {csd}')
            counts[csd] += 1
    return dict(counts)


def extract(files):
    places = {r['geo']['principalCsd']['id']: r['province'] for r in json.loads((ROOT / 'public/data/places.json').read_text())}
    for r in json.loads((ROOT / 'src/data/municipalities.json').read_text()):
        unique(places, r['csduid'], r['province'])
    areas = supply(files['supply'])
    for key in ['provider', 'nextDay', 'emergency']:
        access(files[key], key, areas)
    crosswalk = geography(files, places)
    result = {'areas': areas, 'byCsd': crosswalk, 'hospitals': hospitals(files['hospital'], places),
              'regular': historical(files['13100805'], '13100805'), 'family': historical(files['13100484'], '13100484')}
    validate(result)
    return result


def validate(result):
    areas = result['areas']
    for key, expected in [('provider', 62), ('nextDay', 62), ('physicians', 79), ('emergency', 48)]:
        if sum(key in area for area in areas.values()) != expected:
            raise ValueError(f'Unexpected {key} coverage')
    for key, expected in [('provider', 59), ('nextDay', 58)]:
        if sum(area.get(key, {}).get('value') is not None for area in areas.values()) != expected:
            raise ValueError(f'Unreviewed {key} suppression changes')
    for csd, levels in result['byCsd'].items():
        for codes in levels.values():
            for code in codes:
                if code not in areas or code[:2] != csd[:2]:
                    raise ValueError(f'Unmatched region {csd} {code}')
    if len(result['byCsd']) != 143 or len(result['hospitals']) != 132 or sum(result['hospitals'].values()) != 430:
        raise ValueError('Incomplete municipal coverage')


def refresh(output=OUT):
    with TemporaryDirectory(dir=output.parent) as directory:
        files = {}
        for key, url in SOURCES.items():
            files[key] = Path(directory) / url.split('/')[-1]
            subprocess.run(['curl', '-fsSL', '--max-time', '120', '--retry', '1', url, '-o', files[key]], check=True)
        result = extract(files)
        result['checked'] = datetime.now(timezone.utc).date().isoformat()
        temp = Path(directory) / 'snapshot.json'
        temp.write_text(json.dumps(result, ensure_ascii=False, sort_keys=True, indent=2) + '\n', encoding='utf-8')
        temp.replace(output)


if __name__ == '__main__':
    refresh()
