"""Fixed official cells, geography separation and fail-closed refresh behaviour."""
from copy import deepcopy
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import regional_health as health

DATA = json.loads(health.OUT.read_text())
REGIONS = DATA['areas']


class RegionalHealthTests(unittest.TestCase):
    def test_coverage_and_failures(self):
        health.validate(DATA)
        self.assertEqual(len(DATA['hospitals']), 132)
        self.assertEqual(sum(DATA['hospitals'].values()), 430)
        self.assertEqual(DATA['hospitals']['3520005'], 36)
        self.assertNotIn('5923019', DATA['hospitals'])
        for mutation in ('duplicate-geography', 'truncated'):
            changed = deepcopy(DATA)
            if mutation == 'truncated':
                del changed['areas']['3503']['provider']
            else:
                changed['byCsd']['3520005']['region'] = ['2406']
            with self.assertRaises(ValueError):
                health.validate(changed)

    def test_boundary_editions_and_split(self):
        codes = DATA['byCsd']
        self.assertEqual(codes['4806016'], {'alberta': ['4832'], 'region': ['4843']})
        self.assertEqual(codes['5915022'], {'bc': ['5932'], 'region': ['5930']})
        self.assertEqual(codes['3506008']['region'], ['3504'])
        self.assertEqual(codes['2481017']['region'], ['2407'])
        self.assertEqual(codes['1209034']['region'], ['1201', '1202', '1204'])
        self.assertEqual(sum(len(row['region']) > 1 for row in codes.values()), 1)

    def test_primary_and_wait_tables(self):
        self.assertEqual(REGIONS['3503']['provider'], {'value': 84.4, 'low': 79.4, 'high': 88.3, 'caution': False})
        self.assertEqual(REGIONS['3503']['nextDay']['value'], 35.1)
        self.assertEqual(REGIONS['3503']['emergency'], {'partial': False, 'p90': 3.6})
        self.assertEqual(REGIONS['5930']['emergency'], {'partial': True, 'p90': 3.4})
        self.assertEqual(REGIONS['4832']['provider']['value'], 91.2)
        self.assertEqual(REGIONS['4843']['physicians'], 138.2)
        self.assertIsNone(REGIONS['3503']['physicians'])
        self.assertNotIn('provider', REGIONS['4843'])
        self.assertTrue(REGIONS['1305']['provider']['caution'])
        self.assertEqual(REGIONS['1305']['nextDay'], {'value': None, 'reason': 'Suppressed'})
        self.assertEqual(REGIONS['2417']['provider'], {'value': None, 'reason': 'Not available'})
        self.assertEqual(health.estimate('Suppressed', None, None, '–')['value'], None)
        for row in [(80, 82, 90, '–'), (0, 0, 0, 'revised'), ('', None, None, '–')]:
            with self.assertRaises(ValueError):
                health.estimate(*row)

    def test_territories_and_historical_series(self):
        for code, rate, regular in [('60', 159.5, 77.6), ('61', 102.3, 58.8), ('62', 52.6, 41.5)]:
            self.assertEqual(REGIONS[code + '01']['physicians'], rate)
            self.assertNotIn('provider', REGIONS[code + '01'])
            self.assertEqual(DATA['regular']['2016A0002' + code]['value'], regular)
            self.assertNotIn('2016A0002' + code, DATA['family'])
        self.assertEqual(DATA['regular']['2011S050535505']['value'], 87.3)
        self.assertEqual(DATA['regular']['2011S050524505']['value'], 82.6)
        self.assertEqual(DATA['family']['2016A000235']['value'], 91.7)

    def test_failed_refresh_preserves_last_success(self):
        with tempfile.TemporaryDirectory() as directory:
            out = Path(directory) / 'test.json'
            original = health.OUT.read_bytes()
            out.write_bytes(original)
            with patch.object(subprocess, 'run', side_effect=subprocess.CalledProcessError(22, 'curl')):
                with self.assertRaises(subprocess.CalledProcessError):
                    health.refresh(out)
            self.assertEqual(out.read_bytes(), original)


if __name__ == '__main__':
    unittest.main()
