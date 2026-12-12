"""Run with python3 -I pipeline/tests/test_municipal_environment.py [--online].

The online check re-reads the ECCC station and Air Quality Health Index pages.
Review provincial wildfire summaries manually before changing their dates.
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'pipeline'))
from geo.climate import fetch, parse_page, row_after


def check(online):
    data = ROOT / 'src/data'
    places = {p['id']: p for p in json.loads((data / 'municipalities.json').read_text())}
    rows = json.loads((data / 'municipal-environment.json').read_text())
    assert len(rows) == len({r['id'] for r in rows})
    assert sum('station' in r for r in rows) == 25
    assert sum('aqhi' in r for r in rows) == 16
    for row in rows:
        place = places[row['id']]
        province = {'AB': 'Alberta', 'BC': 'British Columbia'}[place['province']]
        if 'station' in row:
            station = row['station']
            expected = 'Drumheller East' if place['id'] == 'drumheller' else place['name']
            assert station['name'] == expected
            assert station['quality'] in ('A', 'B', 'C')
            assert re.fullmatch(r'https://climate\.weather\.gc\.ca/climate_normals/results_1991_2020_e\.html\?stnID=&climate_id=[A-Z0-9]{7}&autofwd=1', station['url'])
            if online:
                page = parse_page(fetch(station['url'], max_age_days=0).read_text())
                assert page['title'] == expected.upper()
                values = row_after(page['rows'], 'Daily Average (°C)')
                assert [float(values[0]), float(values[6]), values[-1]] == [
                    station['january'], station['july'], station['quality']
                ], expected
        if 'aqhi' in row:
            assert row['aqhi'].startswith('https://weather.gc.ca/airquality/pages/' + place['province'].lower() + 'aq-')
            if online:
                title = f"<title>{place['name']}, {province} - Air Quality Health Index"
                assert title in fetch(row['aqhi'], max_age_days=0).read_text(), title
    print('Verified 25 climate records and 16 forecast areas.')


if __name__ == '__main__':
    check('--online' in sys.argv)
