"""Independent cell checks against the four English IRCC allocation tables."""
from copy import deepcopy
from datetime import date, datetime
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from study import allocations as caps

CODES = 'AB BC MB NB NL NT NS NU ON PE QC SK YT CA'.split()
SNAPSHOT = json.loads(caps.OUTPUT.read_text())


class AllocationTests(unittest.TestCase):
    def test_final_allocations_and_targets(self):
        # Use the published last two columns in 2024, including the one-space discrepancy.
        spaces = [
            [40894, 83000, 18652, 14651, 3153, 333, 20378, 333, 235000, 2312, 117917, 15054, 417, 552095],
            [47338, 76087, 18591, 14785, 9182, 705, 18602, 0, 181590, 2435, 162742, 17641, 464, 550162],
            [32271, 32596, 11196, 8004, 5507, 785, 8480, 0, 104780, 1376, 93069, 11349, 257, 309670],
        ]
        targets = [
            [24537, 49800, 9140, 5567, 1419, 200, 7744, 200, 141000, 1202, 43629, 7226, 250, 291914],
            [32660, 53589, 10021, 6430, 4664, 220, 8297, 220, 116740, 1250, 72977, 8869, 339, 316276],
            [21582, 24786, 6534, 3726, 2358, 198, 4680, 180, 70074, 774, 39474, 5436, 198, 180000],
        ]
        plans = SNAPSHOT['plans']
        caps.validate(plans)
        for i, plan in enumerate(plans):
            rows = plan['regions']
            self.assertEqual([rows[c]['spaces'] for c in CODES], spaces[min(i, 2)])
            self.assertEqual([rows[c]['target'] for c in CODES], targets[i] if i < 3 else [None] * 14)
        self.assertEqual([plans[1]['regions'][c]['graduate'] for c in CODES],
                         [5256, 28333, 1980, 3112, 2648, 0, 4191, 0, 32579, 391, 38786, 2791, 1, 120068])
        for row in plans[1]['regions'].values():
            self.assertEqual(row['graduate'] + row['other'], row['spaces'])

    def test_periods_and_geography(self):
        plans = SNAPSHOT['plans']
        self.assertEqual([p['maximum'] for p in plans], [606250, 550162, 309670, 309670])
        self.assertEqual([p['issuance'] for p in plans], [485000, 437000, 408000, 403000])
        self.assertEqual([p['start'] for p in plans], ['2024-01-22', '2025-01-22', '2026-01-01', '2027-01-01'])
        places = json.loads((caps.ROOT / 'public/data/places.json').read_text())
        places += json.loads((caps.ROOT / 'src/data/municipalities.json').read_text())
        self.assertEqual(len({p['id'] for p in places}), 143)
        self.assertEqual({p['province'] for p in places}, set(CODES) - {'CA'})
        for a, b in zip(plans, plans[1:]):
            self.assertEqual((date.fromisoformat(b['start']) - date.fromisoformat(a['end'])).days, 1)

    def test_actuals_are_distinct(self):
        self.assertEqual(SNAPSHOT['approximateIssued2025'], 403600)
        self.assertEqual([(r['period'], r['processed'], r['arrivals'], r['holders']) for r in SNAPSHOT['observations']], [
            ('2023', 860410, None, 994660), ('2024', 578780, 292830, 928175),
            ('2025', 281745, 114900, 687645), ('Jan–Sep 2026', 164680, 83110, 562325),
        ])

    def test_publications(self):
        sources = {s['id']: s for s in SNAPSHOT['sources']}
        self.assertEqual(len(sources), 13)
        for year, (release, link) in caps.NOTICES_BY_YEAR.items():
            record = sources[f'ircc-allocations-{year}']
            self.assertEqual((record['releaseDate'], record['url']), (release, link))
        for source in sources.values():
            self.assertRegex(source['sha256'], '^[a-f0-9]{64}$')
            self.assertTrue(source['geographyLabel'])
            retrieved = datetime.fromisoformat(source['retrievedAt']).date()
            if source.get('releaseDate'):
                self.assertLessEqual(date.fromisoformat(source['releaseDate']), retrieved)
            else:
                self.assertEqual(source['id'], 'mb-study-attestation')

    def test_reject_missing_suppressed_or_malformed_data(self):
        for value in (None, '–', '--', 2.5, '12,34', '', 'N/A', -5):
            with self.assertRaises(ValueError):
                caps.count(value)
        self.assertEqual(caps.count('0'), 0)
        malformed = deepcopy(SNAPSHOT['plans'])
        malformed[-1]['regions']['NU']['target'] = 0
        with self.assertRaisesRegex(ValueError, 'unpublished'):
            caps.validate(malformed)
        rows = [['Place', 'Limit']] + [[name, '0'] for name in caps.NAMES]
        rows[-2][0] = 'Ontario'
        with self.assertRaisesRegex(ValueError, 'duplicate'):
            caps.column(rows, -1, 'Limit')

    def test_read_only_comparison_rejects_changed_values_without_replacing_data(self):
        altered = deepcopy(SNAPSHOT)
        altered['sources'][0]['retrievedAt'] = '2027-01-01T00:00:00Z'
        self.assertEqual(caps.comparable(SNAPSHOT), caps.comparable(altered))
        altered['plans'][1]['regions']['QC']['spaces'] += 1
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / 'test.json'
            original = json.dumps(SNAPSHOT)
            path.write_text(original)
            with patch.object(caps, 'OUTPUT', path), patch.object(caps, 'build', return_value=altered), \
                    patch.object(sys, 'argv', ['allocations.py', '--check']), patch.dict('os.environ', {}):
                with self.assertRaisesRegex(ValueError, 'Review changed'):
                    caps.main()
            self.assertEqual(path.read_text(), original)
