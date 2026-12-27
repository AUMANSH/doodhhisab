import json
import unittest
from pathlib import Path
from decimal import Decimal
from app import build
from evaluate import correct, reconcile_flag, summary, target
from patram import FIELDS, parse, normalize

ROOT = Path(__file__).resolve().parent


class PipelineTests(unittest.TestCase):
    def test_target_is_disjoint(self):
        pages = target()
        self.assertEqual(len(pages), 36)
        demo = {p.read_bytes() for p in (ROOT/'samples/demo').glob('*.jpg')}
        self.assertEqual(len(demo), 8)
        self.assertFalse(demo.intersection(p[1] for p in pages))
        self.assertEqual({len(p[2]) for p in pages}, {9})
        self.assertEqual(sum(v is None for p in pages for v in p[2].values()), 3)
        self.assertEqual([p[0] for p in pages if reconcile_flag(p[2])], ['T008','T019','T030'])
        for p in pages:
            self.assertEqual(tuple(p[2]), FIELDS)
            self.assertEqual(p[1][:2], bytes([255,216]))

    def test_missing_is_not_explicit_abstention(self):
        self.assertFalse(correct('snf', {}, {'snf': None}))
        self.assertTrue(correct('snf', parse('{"snf":null}'), {'snf': None}))
        self.assertFalse(correct('snf', parse('{"snf":[]}'), {'snf': None}))

    def test_member_zero_and_normalization(self):
        obj = parse('{"member":"0012","kg":"2.500 kg","rate":"₹44.50/kg","date":"06/01/2026"}')
        self.assertEqual(obj, {'member':'0012', 'kg':'2.5','rate':'44.5','date':'2026-01-06'})
        self.assertFalse(correct('member', {'member':12}, obj))
        self.assertNotEqual(normalize('kg','2 l'),'2')
        self.assertEqual(normalize('fat', '4.5%'), '4.5')

    def test_malformed_or_duplicate_keys(self):
        self.assertEqual(parse('{"amount":"20","Amount":33}'), {})
        self.assertEqual(parse('total 20'), {})
        self.assertEqual(parse('[{"member":1}]'), {})
        self.assertEqual(parse(chr(96)*3+'json\n{"kg":1.05}\n'+chr(96)*3), {'kg':'1.05'})

    def test_half_up(self):
        self.assertFalse(reconcile_flag(dict(kg='6.45',rate='55.5',amount='357.98')))
        self.assertTrue(reconcile_flag(dict(kg='6.45',rate='55.5',amount='357.97')))
        self.assertIsNone(reconcile_flag(dict(kg='???',rate=1,amount=1)))

    def test_cord_strict_digits(self):
        self.assertTrue(correct('total_price', {'total_price':'Rp. 10.000'}, {'total_price':'10.000'}))
        self.assertFalse(correct('total_price', {'total_price':'10.00'}, {'total_price':'10.000'}))

    def test_invalid_response_counts_and_cost(self):
        rows = [{'hits':{'total_price':i==1}, 'prediction':{'total_price':'40'} if i==1 else {},
                 'seconds':i,'condition':'test','layout':'a'} for i in [1,3]]
        stats = summary(rows, 90)
        self.assertEqual(stats['micro']['pct'],50)
        self.assertEqual(stats['invalid_responses'],1)
        self.assertEqual(stats['p95_seconds'],3)
        self.assertEqual(stats['pages_per_minute'],30)
        self.assertEqual(stats['scenario_inr_per_1000'],50)

    def test_offline_desk_has_no_target_labels(self):
        page = build()
        self.assertEqual(page.count('data:image/jpeg;base64,'), 8)
        self.assertNotIn('"T001"',page)
        self.assertIn('const LIVE = null;',page)


if __name__ == '__main__':
    unittest.main()
