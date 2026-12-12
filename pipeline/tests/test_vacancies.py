"""JVWS parsing, quality flags to null, occupation level fallback labelling and latest-period selection. No network or raw cache needed."""
import sys
import unittest
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'pipeline'))
sys.path.insert(0, str(ROOT / 'pipeline' / 'work'))
import freshness
import vacancies as v

VAN = '5920'
PLACES = [
    {'id': 'vancouver', 'name': 'Vancouver', 'province': 'BC', 'geo': {'economicRegions': [{'id': VAN, 'name': 'Lower Mainland--Southwest'}]}},
    {'id': 'charlottetown', 'name': 'Charlottetown', 'province': 'PE', 'geo': {'economicRegions': [{'id': '1110', 'name': 'Prince Edward Island'}]}},
]


def frame(rows):
    return pd.DataFrame(rows, columns=['REF_DATE', 'DGUID', 'GEO', 'Statistics', 'VALUE_NUM', 'STATUS'])


def region_rows(dguid, name, quarters, values):
    out = []
    for i, q in enumerate(quarters):
        for stat, val, st in values(i):
            out.append((q, dguid, name, stat, val, st))
    return out


class Parsing(unittest.TestCase):
    def test_quarter_label_uses_the_first_month_of_the_quarter(self):
        self.assertEqual([v.quarter_label(x) for x in ('2026-01', '2026-04', '2026-07', '2026-10')], ['2026-Q1', '2026-Q2', '2026-Q3', '2026-Q4'])
        with self.assertRaisesRegex(ValueError, 'manual review'):
            v.quarter_label('2026-05')

    def test_quality_letters_keep_numbers_and_f_x_and_gaps_become_null_never_zero(self):
        self.assertEqual(v.parse_cell(3.2, 'A'), (3.2, 'A'))
        self.assertEqual(v.parse_cell(3.2, 'E'), (3.2, 'E'))
        self.assertEqual(v.parse_cell(0.0, 'D'), (0.0, 'D'))  # a published 0 stays 0
        self.assertEqual(v.parse_cell(float('nan'), 'F'), (None, 'F'))
        self.assertEqual(v.parse_cell(float('nan'), 'x'), (None, 'x'))
        self.assertEqual(v.parse_cell(float('nan'), '..'), (None, '..'))
        self.assertEqual(v.parse_cell(5.0, 'F'), (None, 'F'))  # too unreliable to publish: withheld even if a number is present
        self.assertEqual(v.parse_cell(None, ''), (None, '..'))
        self.assertEqual(v.parse_cell(4.0, ''), (4.0, '-'))  # no quality letter given is not assumed to be A

    def test_flags_follow_the_contract(self):
        self.assertEqual(v.flags_for('E'), ['use_with_caution'])
        self.assertEqual(v.flags_for('F'), ['too_unreliable'])
        self.assertEqual(v.flags_for('x'), ['suppressed'])
        self.assertEqual(v.flags_for('..'), ['not_available'])
        self.assertEqual(v.flags_for('B'), [])

    def test_classification_label_and_level_names(self):
        self.assertEqual(v.class_of('Early childhood educators and assistants [42202]'), ('42202', 'Early childhood educators and assistants'))
        self.assertIsNone(v.class_of('Total, all occupations'))
        self.assertIsNone(v.class_of('Unclassified occupations'))
        self.assertEqual([v.level_name('42202'[:n]) for n in (5, 4, 3, 2, 1)],
                         ['unit group', 'minor group', 'sub-major group', 'major group', 'broad occupational category'])

    def test_dguids(self):
        self.assertEqual(v.dguid_of('3530'), '2021S05003530')
        self.assertEqual(v.dguid_of('BC'), '2021A000259')


class OccupationLevels(unittest.TestCase):
    ER, PR = v.dguid_of(VAN), v.dguid_of('BC')

    def test_exact_unit_group_wins(self):
        cells = {(self.ER, '42202'): {'vac': (790.0, 'E'), 'wage': (23.85, 'A')}, (self.ER, '4220'): {'vac': (900.0, 'D')}}
        self.assertEqual(v.resolve_measure('42202', VAN, 'BC', cells, 'vac'), ['42202', 790.0, 'E', 0])

    def test_falls_back_to_the_parent_group_and_labels_the_level(self):
        cells = {(self.ER, '42202'): {'vac': (None, 'F')}, (self.ER, '4220'): {'vac': (None, 'x')}, (self.ER, '422'): {'vac': (1200.0, 'C')}}
        part = v.resolve_measure('42202', VAN, 'BC', cells, 'vac')
        self.assertEqual(part, ['422', 1200.0, 'C', 0])
        self.assertEqual(v.level_name(part[0]), 'sub-major group')

    def test_economic_region_before_province_at_the_same_level_and_province_before_a_less_detailed_region(self):
        both = {(self.ER, '4220'): {'vac': (300.0, 'C')}, (self.PR, '4220'): {'vac': (5000.0, 'B')}}
        self.assertEqual(v.resolve_measure('42202', VAN, 'BC', both, 'vac'), ['4220', 300.0, 'C', 0])
        province_detail = {(self.PR, '42202'): {'vac': (2000.0, 'B')}, (self.ER, '4220'): {'vac': (300.0, 'C')}}
        part = v.resolve_measure('42202', VAN, 'BC', province_detail, 'vac')
        self.assertEqual(part, ['42202', 2000.0, 'B', 1])  # scope 1 = province, shown as province-wide

    def test_whole_province_regions_skip_the_province_lookup(self):
        cells = {(self.PR, '42202'): {'vac': (50.0, 'B')}}
        self.assertIsNone(v.resolve_measure('42202', VAN, None, cells, 'vac'))

    def test_vacancies_and_wage_are_resolved_independently(self):
        cells = {(self.ER, '13110'): {'vac': (None, 'F'), 'wage': (22.6, 'C')}, (self.ER, '1311'): {'vac': (575.0, 'D'), 'wage': (27.5, 'A')}}
        vac, wage = v.resolve_cell('13110', VAN, 'BC', cells)
        self.assertEqual(vac, ['1311', 575.0, 'D', 0])
        self.assertEqual(wage, ['13110', 22.6, 'C', 0])

    def test_missing_status_is_kept_so_the_page_can_say_why(self):
        cells = {(self.ER, '42202'): {'vac': (None, 'F'), 'wage': (None, 'x')}}
        self.assertEqual(v.resolve_cell('42202', VAN, 'BC', cells), ['F', 'x'])

    def test_nothing_published_is_none_not_zero(self):
        cells = {(self.ER, '42202'): {'vac': (None, '..'), 'wage': (None, '..')}}
        self.assertIsNone(v.resolve_cell('42202', VAN, 'BC', cells))

    def test_published_zero_count_is_kept_and_counts_as_a_value(self):
        cells = {(self.ER, '00011'): {'vac': (0.0, 'D'), 'wage': (None, 'F')}}
        vac, wage = v.resolve_cell('00011', VAN, 'BC', cells)
        self.assertEqual(vac, ['00011', 0.0, 'D', 0])
        self.assertEqual(wage, 'F')

    def test_latest_period_only_and_titles_of_parent_groups(self):
        df = pd.DataFrame([
            ('2026-01', self.ER, 'Early childhood educators and assistants [42202]', 'Job vacancies', 100.0, 'B'),
            ('2026-04', self.ER, 'Early childhood educators and assistants [42202]', 'Job vacancies', 790.0, 'E'),
            ('2026-04', self.ER, 'Early childhood educators and assistants [42202]', 'Average offered hourly wage', 23.85, 'A'),
            ('2026-04', self.ER, 'Paraprofessional occupations [4220]', 'Job vacancies', 900.0, 'C'),
            ('2026-04', self.ER, 'Total, all occupations', 'Job vacancies', 5.0, 'A'),
        ], columns=['REF_DATE', 'DGUID', 'NOC', 'Statistics', 'VALUE_NUM', 'STATUS'])
        latest = max(df.REF_DATE)
        cells, titles = v.cells_by_geo(df, latest)
        self.assertEqual(cells[(self.ER, '42202')]['vac'], (790.0, 'E'))
        self.assertEqual(cells[(self.ER, '42202')]['wage'], (23.85, 'A'))
        self.assertEqual(titles['4220'], 'Paraprofessional occupations')
        self.assertNotIn((self.ER, ''), cells)

    def test_build_occupations_records_levels_and_titles(self):
        cells = {(self.ER, '4220'): {'vac': (900.0, 'C'), 'wage': (30.0, 'B')}, (self.ER, '42202'): {'vac': (None, 'F'), 'wage': (23.85, 'A')}}
        by_noc, classes, stats = v.build_occupations(cells, {'4220': 'Paraprofessional occupations'}, {VAN: {'name': 'Lower Mainland--Southwest / Lower Mainland--Sud-ouest', 'province': 'BC'}}, ['42202', '99999'], set())
        self.assertEqual(by_noc['42202'][VAN], [['4220', 900.0, 'C', 0], ['42202', 23.85, 'A', 0]])
        self.assertNotIn('99999', by_noc)
        self.assertEqual(classes, {'4220': 'Paraprofessional occupations'})
        self.assertEqual((stats['vac'], stats['wage'], stats['none']), ({'minor group': 1}, {'unit group': 1}, 1))


class RegionSeries(unittest.TestCase):
    QUARTERS = ['2022-%02d' % m for m in (1, 4, 7, 10)] + ['2023-%02d' % m for m in (1, 4, 7, 10)] + ['2024-%02d' % m for m in (1, 4, 7, 10)] + \
               ['2025-%02d' % m for m in (1, 4, 7, 10)] + ['2026-%02d' % m for m in (1, 4)]

    def values(self, i):
        wage_status, wage = ('F', None) if i == len(self.QUARTERS) - 1 else ('A', 30.0 + i)
        return [('Job vacancies', 1000.0 + i, 'A'), ('Payroll employees', 50000.0, 'A'), ('Job vacancy rate', 2.0, 'E'), ('Average offered hourly wage', wage, wage_status)]

    def table(self):
        rows = region_rows(v.dguid_of(VAN), 'Lower Mainland-Southwest, British Columbia', self.QUARTERS, self.values)
        rows += region_rows(v.dguid_of('BC'), 'British Columbia', self.QUARTERS, self.values)
        return frame(rows)

    def test_history_window_is_the_last_sixteen_quarters_and_latest_is_selected(self):
        labels, raw, region, geos = v.build_region(self.table(), {VAN: {'name': 'Lower Mainland--Southwest / Lower Mainland--Sud-ouest', 'province': 'BC'}})
        self.assertEqual(len(labels), v.HISTORY_QUARTERS)
        self.assertEqual((labels[0], labels[-1], raw[-1]), ('2022-Q3', '2026-Q2', '2026-04'))
        self.assertEqual(geos[VAN]['level'], 'economic_region')
        self.assertEqual(geos[VAN]['name'], 'Lower Mainland\u2013Southwest')  # one canonical English name, en dash
        self.assertEqual(geos['BC']['name'], 'British Columbia')
        self.assertEqual(geos['BC']['level'], 'province')
        self.assertEqual(region[VAN]['rateQ'], 'E' * 16)

    def test_f_quality_is_null_with_its_letter_and_never_zero(self):
        _, _, region, _ = v.build_region(self.table(), {VAN: {'name': 'Lower Mainland--Southwest / Lower Mainland--Sud-ouest', 'province': 'BC'}})
        self.assertIsNone(region[VAN]['wage'][-1])
        self.assertEqual(region[VAN]['wageQ'][-1], 'F')
        self.assertEqual(region[VAN]['wageQ'][:3], 'AAA')

    def test_missing_geography_stops_the_build(self):
        with self.assertRaisesRegex(ValueError, 'manual review'):
            v.build_region(self.table(), {'9999': {'name': 'x', 'province': 'BC'}})

    def test_observations_are_regional_flagged_and_keep_caution_and_missing(self):
        labels, _, region, geos = v.build_region(self.table(), {VAN: {'name': 'Lower Mainland--Southwest / Lower Mainland--Sud-ouest', 'province': 'BC'}})
        obs, series = v.build_observations([PLACES[0]], region, geos, labels, set())
        by = {o['metricId']: o for o in obs}
        self.assertEqual(by['jvws_vacancy_rate']['value'], 2.0)
        self.assertEqual(by['jvws_vacancy_rate']['period'], '2026-Q2')
        self.assertEqual(by['jvws_vacancy_rate']['flags'], ['regional_value', 'use_with_caution'])
        self.assertIsNone(by['jvws_offered_wage']['value'])
        self.assertEqual(by['jvws_offered_wage']['flags'], ['regional_value', 'too_unreliable'])
        self.assertEqual(by['jvws_vacancy_rate']['geo']['level'], 'economic_region')
        wage_series = next(s for s in series if s['metricId'] == 'jvws_offered_wage')
        self.assertEqual(wage_series['points'][-1], {'t': '2026-Q2', 'v': None, 'f': ['too_unreliable']})
        self.assertEqual(wage_series['seasonalAdjustment'], 'unadjusted')

    def test_metric_layers(self):
        layers = {m['id']: m for m in v.metrics()}
        self.assertTrue(layers['jvws_vacancy_rate']['mapLayer'] and layers['jvws_offered_wage']['mapLayer'])
        self.assertFalse(layers['jvws_job_vacancies']['mapLayer'])
        self.assertTrue(all(m['geoLevel'] == 'economic_region' and m['periodType'] == 'quarter' and m['seasonalAdjustment'] == 'unadjusted' for m in layers.values()))


class FreshnessIntegration(unittest.TestCase):
    def test_both_tables_are_checked_against_statcan_release_metadata(self):
        for sid, table in ((v.SRC_ER, v.T_ER), (v.SRC_OCC, v.T_OCC)):
            src = {'id': sid, 'tableId': table, 'releaseDate': '2026-09-15', 'referencePeriod': '2022-Q3 to 2026-Q2'}
            from unittest.mock import patch
            meta = [{'status': 'SUCCESS', 'object': {'productId': int(freshness.pid_of(table)), 'releaseTime': '2026-12-01T08:30', 'cubeEndDate': '2026-07-01'}}]
            with patch.object(freshness, 'fetch_json', return_value=meta):
                row = freshness.check(src)
            self.assertEqual(row['status'], 'newer_available')
            self.assertEqual(row['sourceId'], sid)


if __name__ == '__main__':
    unittest.main()
