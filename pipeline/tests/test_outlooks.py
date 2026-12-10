"""Employment outlook parsing, rating mapping and missing handling. No network or raw cache needed."""
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import openpyxl

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'pipeline'))
sys.path.insert(0, str(ROOT / 'pipeline' / 'work'))
import freshness
import outlooks

HEADER = outlooks.EXPECTED_COLUMNS
ERS = {'5920': ('Lower Mainland--Southwest', 'BC'), '1110': ('Prince Edward Island', 'PE')}
META = {'sourceId': 'jobbank-outlooks-2025-2027', 'edition': '2025-2027'}


def row(noc, rating, code, name='Region', province='BC', released='2025-12-05 00:00:00'):
    return dict(zip(HEADER, [noc, 'Title', rating, '<P>narrative</P>', released, province, code, name, 'EN']))


def clean(r):
    return {k: v for k, v in r.items() if k != 'Employment Trends'}


class RatingMapping(unittest.TestCase):
    def test_published_labels_map_to_a_five_step_scale_worst_to_best(self):
        self.assertEqual([s['label'] for s in outlooks.SCALE], ['Very limited', 'Limited', 'Moderate', 'Good', 'Very good'])
        self.assertEqual([outlooks.parse_rating(s['label']) for s in outlooks.SCALE], [0, 1, 2, 3, 4])
        self.assertEqual(outlooks.parse_rating(' very GOOD '), 4)

    def test_undetermined_is_missing_not_a_score(self):
        self.assertIsNone(outlooks.parse_rating('Undetermined'))
        self.assertIsNone(outlooks.parse_rating(''))

    def test_unknown_label_stops_the_build(self):
        with self.assertRaisesRegex(ValueError, 'manual review'):
            outlooks.parse_rating('Excellent')

    def test_noc_codes(self):
        self.assertEqual(outlooks.parse_noc('NOC_42202'), '42202')
        self.assertIsNone(outlooks.parse_noc('NOC_4220'))
        self.assertIsNone(outlooks.parse_noc(''))


class TableBuild(unittest.TestCase):
    def build(self, rows, occ=None):
        return outlooks.build_table([clean(r) for r in rows], ERS, META, occ)

    def test_er_province_and_pei_cells_with_missing_left_out(self):
        table, stats = self.build([
            row('NOC_42202', 'Moderate', '5920', 'Lower Mainland - Southwest'),
            row('NOC_42202', 'Good', '5900', 'British Columbia'),
            row('NOC_42202', 'Undetermined', '1110', 'Prince Edward Island', 'PE'),
            row('NOC_21300', 'Very good', '1110', 'Prince Edward Island', 'PE'),
            row('NOC_21300', 'Limited', '9999', 'Not one of our places'),
        ])
        self.assertEqual(table['byNoc']['42202'], {'5920': 2, 'BC': 3})
        self.assertNotIn('1110', table['byNoc']['42202'])  # Undetermined is missing, not 0
        self.assertEqual(table['byNoc']['21300'], {'1110': 4})
        self.assertEqual(table['geos']['BC']['level'], 'province')
        self.assertEqual(table['geos']['5920']['name'], 'Lower Mainland - Southwest')
        self.assertEqual((stats['kept'], stats['rated'], stats['undetermined']), (4, 3, 1))

    def test_edition_release_and_scale_are_carried(self):
        table, _ = self.build([row('NOC_42202', 'Good', '5920', released='2025-11-18 00:00:00'),
                               row('NOC_21300', 'Good', '5920', released='2025-12-08 00:00:00')])
        self.assertEqual((table['edition'], table['released'], table['releasedFrom']), ('2025-2027', '2025-12-08', '2025-11-18'))
        self.assertEqual(len(table['scale']), 5)

    def test_unknown_occupations_and_duplicates(self):
        table, _ = self.build([row('NOC_42202', 'Good', '5920'), row('NOC_99999', 'Good', '5920')], occ={'42202'})
        self.assertEqual(list(table['byNoc']), ['42202'])
        with self.assertRaisesRegex(ValueError, 'Duplicate'):
            self.build([row('NOC_42202', 'Good', '5920'), row('NOC_42202', 'Limited', '5920')])

    def test_workbook_round_trip_skips_the_narrative(self):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / 'o.xlsx'
            book = openpyxl.Workbook()
            sheet = book.active
            sheet.append(HEADER)
            sheet.append(['NOC_42202', 'Early childhood educators', 'Moderate', '<P>' + 'x' * 5000 + '</P>', '2025-12-05 00:00:00', 'BC', '5920', 'Lower Mainland - Southwest', 'EN'])
            book.save(path)
            rows = list(outlooks.read_rows(path))
            self.assertEqual(len(rows), 1)
            self.assertNotIn('Employment Trends', rows[0])
            table, _ = outlooks.build_table(rows, ERS, META)
            self.assertEqual(table['byNoc']['42202']['5920'], 2)
            book = openpyxl.Workbook()
            book.active.append(['NOC_Code', 'Outlook'])
            book.save(path)
            with self.assertRaisesRegex(ValueError, 'schema changed'):
                list(outlooks.read_rows(path))

    def test_workbook_that_is_not_english_is_rejected(self):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / 'o.xlsx'
            book = openpyxl.Workbook()
            book.active.append(HEADER)
            book.active.append(['NOC_42202', 'Titre', 'Modéré', 'x', '2025-12-05 00:00:00', 'BC', '5920', 'Lower Mainland', 'FR'])
            book.save(path)
            with self.assertRaisesRegex(ValueError, 'not the English file'):
                list(outlooks.read_rows(path))

    def test_er_name_comparison_ignores_dash_style_accents_and_bilingual_names(self):
        self.assertEqual(outlooks.fold_name('Lower Mainland--Southwest / Lower Mainland--Sud-ouest'), outlooks.fold_name('Lower Mainland - Southwest'))
        self.assertEqual(outlooks.fold_name('Montréal'), outlooks.fold_name('Montreal'))


def package(*names, language=('en',)):
    return {'resources': [{'name': n, 'url': f'https://open.canada.ca/{i}/{n.replace(" ", "_")}.xlsx', 'language': list(language),
                           'last_modified': f'2025-12-1{i}T00:00:00'} for i, n in enumerate(names)]}


class EditionDiscovery(unittest.TestCase):
    def test_newest_noc_2021_english_edition_wins(self):
        resource = outlooks.discover_resource(package(
            '2024-2026 Employment Outlooks - NOC 2021', '2026-2028 Employment Outlooks - NOC 2021',
            '2026-2028 Employment Outlooks - NOC 2016', '2025-2027 Employment Outlooks - NOC 2021'))
        self.assertEqual(resource['edition'], '2026-2028')
        self.assertIn('NOC_2021', resource['url'])

    def test_french_file_is_skipped_even_when_labelled_english_and_listed_first(self):
        pkg = {'resources': [
            {'name': '2025-2027 Employment Outlooks - NOC 2021', 'url': 'https://x.ca/r/2/download/20252027_outlook_n21_fr_251208.xlsx', 'language': ['en'], 'last_modified': '2025-12-15T00:00:00'},
            {'name': '2025-2027 Employment Outlooks - NOC 2021', 'url': 'https://x.ca/r/1/download/20252027_outlook_n21_en_251208.xlsx', 'language': ['en'], 'last_modified': '2025-12-15T00:00:00'}]}
        self.assertIn('_en_', outlooks.discover_resource(pkg)['url'])
        pkg['resources'].reverse()
        self.assertIn('_en_', outlooks.discover_resource(pkg)['url'])

    def test_html_catalog_fallback_does_not_label_french_files_english(self):
        import wages
        html = ('<span property="distribution"><span property="name">2025-2027 Employment Outlooks - NOC 2021</span>'
                '<span property="url">https://x.ca/a_fr_251208.xlsx</span><span property="fileFormat">XLSX</span></span></span>')
        self.assertEqual(wages.catalog_from_html(html)['resources'][0]['language'], ['fr'])

    def test_french_and_older_noc_editions_are_ignored(self):
        with self.assertRaisesRegex(ValueError, 'Manual update required'):
            outlooks.discover_resource(package('2025-2027 Employment Outlooks - NOC 2021', language=('fr',)))
        with self.assertRaisesRegex(ValueError, 'Manual update required'):
            outlooks.discover_resource(package('2022-2024 Employment Outlooks - NOC 2016', '2020 Special Employment Outlook Report'))


class FreshnessCheck(unittest.TestCase):
    SOURCE = {'id': 'jobbank-outlooks-2025-2027', 'title': 't', 'tableId': f'dataset {outlooks.DATASET}', 'url': outlooks.DATASET_URL,
              'referencePeriod': '2025-2027', 'releaseDate': '2025-12-08', 'publisherModified': '2025-12-10'}

    def check(self, *names):
        pkg = package(*names)
        pkg['metadata_modified'] = '2025-12-15T00:00:00'
        with patch.object(freshness, 'ckan', return_value=pkg):
            return freshness.check_outlooks(self.SOURCE)

    def test_new_period_is_reported_as_newer(self):
        self.assertEqual(self.check('2025-2027 Employment Outlooks - NOC 2021', '2026-2028 Employment Outlooks - NOC 2021')['status'], 'newer_available')

    def test_same_period_is_current(self):
        self.assertEqual(self.check('2025-2027 Employment Outlooks - NOC 2021')['status'], 'current')

    def test_reupload_of_the_same_edition_is_reported_as_newer(self):
        pkg = package('2025-2027 Employment Outlooks - NOC 2021')
        pkg['resources'][0]['last_modified'] = '2026-01-20T00:00:00'
        pkg['metadata_modified'] = '2026-01-20T00:00:00'
        with patch.object(freshness, 'ckan', return_value=pkg):
            self.assertEqual(freshness.check_outlooks(self.SOURCE)['status'], 'newer_available')
        with patch.object(freshness, 'ckan', return_value=pkg):
            self.assertEqual(freshness.check_outlooks({**self.SOURCE, 'publisherModified': None})['status'], 'unknown')

    def test_french_file_is_never_the_comparison_target(self):
        pkg = package('2025-2027 Employment Outlooks - NOC 2021')
        pkg['resources'].append({'name': '2026-2028 Employment Outlooks - NOC 2021', 'url': 'https://x.ca/20262028_outlook_n21_fr_261208.xlsx', 'language': ['en'], 'last_modified': '2026-12-10T00:00:00'})
        with patch.object(freshness, 'ckan', return_value=pkg):
            self.assertEqual(freshness.check_outlooks(self.SOURCE)['status'], 'current')

    def test_unrecognizable_catalog_requires_manual_review(self):
        self.assertEqual(self.check('Something else')['status'], 'manual_update_required')


if __name__ == '__main__':
    unittest.main()
