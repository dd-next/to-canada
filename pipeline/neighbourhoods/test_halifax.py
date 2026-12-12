"""Exact 2021 tract joins and duplicated Census Profile symbol columns."""
import csv
import io
import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from neighbourhoods import halifax
from shapely.geometry import box

FIXTURE = Path(__file__).parent / 'fixtures' / 'halifax' / 'profile_excerpt.csv'


class HalifaxTests(unittest.TestCase):
    def rows(self):
        return list(csv.reader(io.StringIO(FIXTURE.read_text())))

    def test_source_tract_values_and_correct_denominators(self):
        profiles = halifax.parse_profile_rows(iter(self.rows()), {'2050001.00', '2050002.00'})
        m = halifax.census_metrics(profiles['2050001.00'])
        self.assertEqual(m['population']['value'], 4123)
        self.assertEqual(m['households']['value'], 1635)
        self.assertEqual(m['renters']['value'], 42.3)
        self.assertEqual(m['tenantShelter']['value'], 760)
        self.assertEqual(m['transit']['value'], 12.5)
        self.assertEqual(m['walkCycle']['value'], 3.9)

    def test_total_count_symbol_is_used_instead_of_the_last_symbol_column(self):
        rows = self.rows()
        value_index = rows[0].index('C1_COUNT_TOTAL')
        target = next(r for r in rows[1:] if r[2] == '2050001.00' and r[8] == '1416')
        target[value_index + 1] = 'x'
        target[-1] = ''
        data = halifax.parse_profile_rows(iter(rows), {'2050001.00', '2050002.00'})
        self.assertIsNone(halifax.census_metrics(data['2050001.00'])['renters']['value'])

    def test_duplicate_missing_and_changed_characteristics_fail(self):
        rows = self.rows()
        with self.assertRaises(ValueError):
            halifax.parse_profile_rows(iter(rows + [rows[1]]), {'2050001.00', '2050002.00'})
        with self.assertRaises(ValueError):
            halifax.parse_profile_rows(iter(rows[:-1]), {'2050001.00', '2050002.00'})
        rows[1][9] = 'A different measurement'
        with self.assertRaises(ValueError):
            halifax.parse_profile_rows(iter(rows), {'2050001.00', '2050002.00'})

    def test_cma_rows_cannot_be_joined_to_a_tract(self):
        rows = self.rows()
        for r in rows[1:]:
            if r[2] == '2050001.00':
                r[1] = '2021S0503205'
                r[3] = 'Census metropolitan area'
        with self.assertRaises(ValueError):
            halifax.parse_profile_rows(iter(rows), {'2050001.00', '2050002.00'})

    def test_whole_tract_municipality_filter_does_not_clip_census_counts(self):
        municipality = box(0, 0, 100, 100)
        self.assertTrue(halifax.within_municipality(box(10, 10, 20, 20), municipality))
        self.assertFalse(halifax.within_municipality(box(110, 10, 120, 20), municipality))
        with self.assertRaises(ValueError):
            halifax.within_municipality(box(90, 10, 110, 20), municipality)

    def test_inventory_refresh_requires_the_same_tracts_census_and_populations(self):
        root = Path(__file__).resolve().parents[2]
        snapshot = json.loads((root / 'data/processed/neighbourhoods/halifax.json').read_text())
        sources = {s['id']: s for s in snapshot['sources']}
        boundary = sources['halifax-census-tracts-2021']
        municipality = sources['halifax-municipal-boundary-2021']
        oracle = json.loads((FIXTURE.parents[1] / 'validation/stage2-oracle.json').read_text())['cities']['halifax']
        tracts = [{'properties': {'CTUID': code, 'CTPOP2021': row['cells'][0]}}
                  for code, row in oracle['rows'].items()]
        tracts.append({'properties': {'CTUID': '2050155.00', 'CTPOP2021': 0}})
        profiles, census = halifax.retained_profiles(snapshot, tracts, boundary, municipality)
        self.assertEqual(census, sources['halifax-census-2021-profile'])
        self.assertEqual(set(profiles), set(oracle['rows']))
        self.assertEqual(profiles['2050001.00']['metrics']['tenantShelter']['value'], 760)
        self.assertNotIn('parks', profiles['2050001.00']['metrics'])
        self.assertNotIn('busStops', profiles['2050001.00']['metrics'])
        for invalid in (tracts[1:], tracts[:-1], tracts + tracts[:1]):
            with self.assertRaises(ValueError):
                halifax.retained_profiles(snapshot, invalid, boundary, municipality)
        with self.assertRaises(ValueError):
            halifax.retained_profiles(snapshot, tracts, dict(boundary, releaseDate='2022-06-25'), municipality)
        with self.assertRaises(ValueError):
            halifax.retained_profiles(dict(snapshot, boundaryVintage='2016'), tracts, boundary, municipality)
        tracts[0]['properties']['CTPOP2021'] += 1
        with self.assertRaises(ValueError):
            halifax.retained_profiles(snapshot, tracts, boundary, municipality)


if __name__ == '__main__':
    unittest.main()
