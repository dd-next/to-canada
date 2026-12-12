"""Offline checks for the December 2026 BC Transit sample."""
import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from geo.island_transit import DATES, OUTPUT, PAIRS, direct_times


class IslandTransitTests(unittest.TestCase):
    def test_directions_and_restrictions(self):
        def call(seq, stop, pickup='0', dropoff='0'):
            return dict(stop_sequence=str(seq), stop_id=stop, pickup_type=pickup,
                        drop_off_type=dropoff, departure_time=f'0{seq}:00:00')

        stops = [call(3, 'a'), call(2, 'a', pickup='1'), call(1, 'b'), call(4, 'b'), call(5, 'a')]
        self.assertEqual(list(direct_times(stops, ['a'], ['b'])), ['03:00'])
        stops[3]['drop_off_type'] = '1'
        self.assertEqual(list(direct_times(stops, ['a'], ['b'])), [])

    def test_published_sample(self):
        data = json.loads(OUTPUT.read_text(encoding='utf-8'))
        counts = {'nanaimo': [37, 33, 18], 'courtenay': [6, 5, 0],
                  'campbell-river': [11, 9, 7], 'tofino': [10] * 3, 'ucluelet': [10] * 3}
        self.assertEqual(set(data), set(counts))
        for place, row in data.items():
            operator, origin, start, destination, end = PAIRS[place]
            self.assertTrue(row['feed'].endswith(f'operatorIds={operator}'))
            self.assertRegex(row['sha256'], r'^[a-f0-9]{64}$')
            self.assertEqual((origin, destination), (row['origin'], row['destination']))
            self.assertEqual(set(row['stops']), set(start.split() + end.split()))
            days = row['departures']
            self.assertEqual(tuple(days), DATES)
            self.assertEqual([len(times) for times in days.values()], counts[place])
            for times in days.values():
                self.assertEqual(times, sorted(times))
                for time in times:
                    self.assertRegex(time, r'^([01][0-9]|2[0-3]):[0-5][0-9]$')


if __name__ == '__main__':
    unittest.main()
