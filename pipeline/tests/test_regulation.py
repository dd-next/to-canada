"""Schema and integrity checks for the regulated-professions dataset (offline)."""
import json
import re
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'pipeline'))
sys.path.insert(0, str(ROOT / 'pipeline' / 'regulation'))
import run as regulation_run  # noqa: E402

JURISDICTIONS = {'BC', 'AB', 'SK', 'MB', 'ON', 'QC', 'NB', 'NS', 'PE', 'NL', 'YT', 'NT', 'NU'}
DATE = re.compile(r'^\d{4}-\d{2}-\d{2}$')
OUT = ROOT / 'data' / 'processed' / 'regulation'


class RegulationData(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.doc, cls.sources = regulation_run.build(verify=False)
        cls.nocs = {o['noc'] for o in json.loads((ROOT / 'data' / 'processed' / 'work' / 'occupations.json').read_text())}
        cls.source_ids = {s['id'] for s in cls.sources}

    def test_statuses_and_requirements(self):
        for r in self.doc['records']:
            self.assertIn(r['status'], regulation_run.STATUSES, r)
            if r['requirement'] is not None:
                self.assertIn(r['requirement'], regulation_run.REQUIREMENTS, r)
            if r['status'] == 'not_regulated':
                self.assertTrue(r.get('notes'), 'not_regulated must say which official source/list shows it')

    def test_citation_and_date(self):
        for r in self.doc['records']:
            self.assertTrue(r['sourceUrl'].startswith('http'), r)
            self.assertRegex(r['lastChecked'], DATE)
            self.assertIn(r['sourceId'], self.source_ids)

    def test_regulated_have_regulator(self):
        for r in self.doc['records']:
            if r['status'] == 'regulated':
                self.assertTrue(r.get('regulator', {}).get('name'), r)
                self.assertTrue(r['regulator'].get('url', '').startswith('http'), r)
                self.assertTrue(r.get('requirement'), r)

    def test_no_duplicate_keys(self):
        keys = [(r['noc'], r['jurisdiction'], r.get('variant', '')) for r in self.doc['records']]
        self.assertEqual(len(keys), len(set(keys)))

    def test_nocs_and_jurisdictions_valid(self):
        for r in self.doc['records']:
            self.assertIn(r['noc'], self.nocs)
            self.assertIn(r['jurisdiction'], JURISDICTIONS)
        for o in self.doc['occupations']:
            self.assertIn(o['noc'], self.nocs)
            self.assertTrue(o['group'])
            self.assertTrue(set(o['jurisdictionsCovered']) | set(o['jurisdictionsNotResearched']) == JURISDICTIONS)

    def test_sources_are_source_records(self):
        for s in self.sources:
            for k in ('id', 'title', 'publisher', 'url', 'retrievedAt', 'licence'):
                self.assertTrue(s.get(k), (k, s))
            self.assertIn(s['status'], ('ok', 'stale_snapshot', 'partial', 'failed'))
        self.assertEqual(len(self.source_ids), len(self.sources))

    def test_engineering_coverage(self):
        eng = {r['noc'] for r in self.doc['records'] if r['groupId'] == 'engineers'}
        self.assertEqual(len(eng), 12)
        for noc in eng:
            self.assertEqual({r['jurisdiction'] for r in self.doc['records'] if r['noc'] == noc and r['groupId'] == 'engineers'}, JURISDICTIONS)

    def test_trade_routes_and_evidence(self):
        sources = {s["id"]: s for s in self.sources}
        routes = {(r["noc"], r["jurisdiction"]): r for r in self.doc["records"] if "tradeRoute" in r}
        self.assertEqual(len({noc for noc, _ in routes}), 16)
        self.assertEqual(sum(code == "BC" for _, code in routes), 7)
        self.assertEqual(sum(code == "AB" for _, code in routes), 14)
        self.assertNotIn(("72300", "BC"), routes)
        self.assertNotIn(("72201", "AB"), routes)
        for (noc, code), r in routes.items():
            self.assertTrue(r["variant"])
            self.assertEqual(r["requirement"], "compulsory_trade")
            self.assertEqual(r["lastChecked"], sources[r["sourceId"]]["retrievedAt"])
            route = r["tradeRoute"]
            for field in ("rule", "recognition", "exams", "fees", "timing", "sources"):
                self.assertTrue(route[field])
            for link in route["sources"]:
                source = sources[link["id"]]
                self.assertTrue(link["id"].startswith("reg-" + code.lower() + "-"))
                self.assertEqual(source["status"], "ok")
                self.assertEqual(link["lastChecked"], source["retrievedAt"])
                self.assertEqual(link["url"], source["url"])
        sheet_ab = routes["72102", "AB"]["tradeRoute"]
        sheet_bc = routes["72102", "BC"]["tradeRoute"]
        self.assertIn("CAD 110 each", sheet_ab["fees"])
        self.assertIn("CAD 450", sheet_ab["fees"])
        self.assertNotIn("CAD 110", sheet_bc["fees"])
        self.assertIn("CAD 120", sheet_bc["fees"])
        self.assertNotIn("CAD 110", routes["72300", "AB"]["tradeRoute"]["fees"])
        self.assertIn("10–12 weeks", sheet_ab["timing"])
        self.assertIn("6–8 weeks", sheet_bc["timing"])

    def test_requirement_and_status_types_documented(self):
        self.assertEqual({d['id'] for d in self.doc['requirementTypes']}, set(regulation_run.REQUIREMENTS))
        self.assertEqual({d['id'] for d in self.doc['statusTypes']}, set(regulation_run.STATUSES))
        for d in self.doc['requirementTypes'] + self.doc['statusTypes']:
            self.assertTrue(d['meaning'])

    def test_regulated_records_rest_on_pages_that_were_read(self):
        refused = {s['id'] for s in self.sources if 'refused automated access' in (s.get('referencePeriod') or '')}
        for r in self.doc['records']:
            self.assertEqual(r['sourceRead'], r['sourceId'] not in refused, r)
            if r['status'] in ('regulated', 'varies'):
                self.assertTrue(r['sourceRead'], f"{r['noc']}/{r['jurisdiction']} cites a page that refused automated access")
        for s in self.sources:
            if s['id'] in refused:
                self.assertEqual(s['status'], 'partial')
                self.assertNotIn('Page read on', s['referencePeriod'])

    def test_unknown_records_explain_why(self):
        for r in self.doc['records']:
            if r['status'] == 'unknown':
                self.assertTrue(r.get('notes'), r)

    def test_committed_output_matches_builder(self):
        if not (OUT / 'regulation.json').exists():
            self.skipTest('output not built')
        self.assertEqual(json.loads((OUT / 'regulation.json').read_text()), json.loads(json.dumps(self.doc)))
        self.assertEqual(json.loads((OUT / 'sources.json').read_text()), json.loads(json.dumps(self.sources)))


if __name__ == '__main__':
    unittest.main()
