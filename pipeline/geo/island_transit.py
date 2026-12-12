"""Build a dated sample of direct bus service from BC Transit static GTFS archives.

Download each operator from https://www.bctransit.com/open-data/ as <id>.zip.
Run python3 pipeline/geo/island_transit.py DIRECTORY with the original archives.
When refreshing, review service dates, stop assignments and ferry guidance together.
"""
import csv
import hashlib
import io
import json
import sys
from collections import defaultdict
from pathlib import Path
from zipfile import ZipFile

OUTPUT = Path(__file__).resolve().parents[2] / 'src/data/island-transit.json'
DATES = ('20261216', '20261219', '20261220')
PAIRS = {
    'nanaimo': (41, 'Downtown Nanaimo Exchange', '104177 104178 104179 104180 104181 104182 104183 109873',
                'Departure Bay Ferry Terminal', '109880'),
    'courtenay': (45, 'Downtown Courtenay', '111486 110530 111270', 'Little River Ferry Terminal', '111449'),
    'campbell-river': (12, '16th & Willow', '112097', 'Campbell River Hospital', '112084 112085'),
    'tofino': (51, 'Campbell at First', '119025', 'Ucluelet Community Centre', '119007'),
    'ucluelet': (51, 'Ucluelet Community Centre', '119007', 'Campbell at First in Tofino', '119025'),
}


def rows(feed, name):
    with feed.open(name + '.txt') as file:
        yield from csv.DictReader(io.TextIOWrapper(file, encoding='utf-8-sig'))


def direct_times(stops, origins, destinations):
    """Only count regular pickup with a subsequent regular drop-off on the same trip."""
    can_exit = False
    for stop in sorted(stops, key=lambda s: int(s['stop_sequence']), reverse=True):
        if can_exit and stop['stop_id'] in origins and stop['pickup_type'] in ('', '0'):
            time = stop['departure_time']
            if len(time) != 8 or not time.endswith(':00'):
                raise ValueError(time)
            yield time[:5]
        if stop['stop_id'] in destinations and stop['drop_off_type'] in ('', '0'):
            can_exit = True


def sample(path, origin, start, destination, end):
    start, end = start.split(), end.split()
    with ZipFile(path) as feed:
        if {'calendar.txt', 'frequencies.txt'} & set(feed.namelist()):
            raise ValueError('Expected explicit service dates and scheduled trips only')
        info, = rows(feed, 'feed_info')
        service = defaultdict(set)
        for row in rows(feed, 'calendar_dates'):
            if row['exception_type'] != '1':
                raise ValueError('Unexpected service exception')
            service[row['date']].add(row['service_id'])
        for day in DATES:
            if not service[day] or not info['feed_start_date'] <= day <= info['feed_end_date']:
                raise ValueError(f'No schedule for {day}')
        names = {r['stop_id']: r['stop_name'] for r in rows(feed, 'stops')}
        calls = defaultdict(list)
        for row in rows(feed, 'stop_times'):
            if row['stop_id'] in start + end:
                calls[row['trip_id']].append(row)
        routes = {r['route_id']: r['route_short_name'] for r in rows(feed, 'routes')}
        lines = set()
        days = {day: [] for day in DATES}
        for trip in rows(feed, 'trips'):
            for time in direct_times(calls.get(trip['trip_id'], []), start, end):
                for day in DATES:
                    if trip['service_id'] in service[day]:
                        days[day].append(time)
                        lines.add(routes[trip['route_id']])
        if not lines:
            raise ValueError(f'No matching trips from {origin}')
        return {
            'origin': origin, 'destination': destination, 'routes': sorted(lines),
            'stops': {s: names[s] for s in start + end},
            'feed': 'https://bct.tmix.se/Tmix.Cap.TdExport.WebApi/gtfs/?operatorIds=' + path.stem,
            'version': info['feed_version'], 'sha256': hashlib.sha256(path.read_bytes()).hexdigest(),
            'departures': {d: sorted(times) for d, times in days.items()},
        }


if __name__ == '__main__':
    data = {slug: sample(Path(sys.argv[1]) / f'{operator}.zip', *pair)
            for slug, (operator, *pair) in PAIRS.items()}
    OUTPUT.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
