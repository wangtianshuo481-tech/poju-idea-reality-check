import copy
import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location('budget', Path(__file__).with_name('check_commitment_budget.py'))
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)


def sample():
    return {'resources':[{'id':'cash','unit':'JPY','window':'this-month','available':'100','protected':'60'}],
            'commitments':[{'id':'A','state':'committed','exposures':[{'resource_id':'cash','maximum':'20'}]},
                           {'id':'B','state':'proposed','exposures':[{'resource_id':'cash','maximum':'25'}]}]}


class BudgetCases(unittest.TestCase):
    def test_separately_small_combined_too_large(self):
        self.assertEqual(mod.check(sample())['status'], 'over_limit')

    def test_essential_reserve_is_not_available_for_trial(self):
        d=sample();d['commitments']=[];d['resources'][0]['protected']='101'
        self.assertEqual(mod.check(d)['status'], 'over_limit')

    def test_unknown_future_income_not_zero(self):
        d=sample();d['resources'][0]['available']=None
        self.assertEqual(mod.check(d)['status'], 'unresolved')

    def test_unknown_tail_payment_not_free(self):
        d=sample();d['commitments'][1]['exposures'][0]['maximum']=None
        self.assertEqual(mod.check(d)['status'], 'unresolved')

    def test_known_excess_not_hidden_by_unknown(self):
        d=sample();d['commitments'][0]['exposures'][0]['maximum']='45';d['commitments'][1]['exposures'][0]['maximum']=None
        self.assertEqual(mod.check(d)['status'], 'over_limit')

    def test_no_rounding_away_tiny_excess(self):
        d=sample();d['resources'][0].update(available='0.3', protected='0');d['commitments'][0]['exposures'][0]['maximum']='0.1';d['commitments'][1]['exposures'][0]['maximum']='0.20000000000000000000000000000000001'
        self.assertEqual(mod.check(d)['status'], 'over_limit')

    def test_exact_boundary_not_rejected(self):
        d=sample();d['commitments'][1]['exposures'][0]['maximum']='20'
        r=mod.check(d);self.assertEqual(r['status'], 'arithmetic_within_limit');self.assertFalse(r['authorization_verified'])

    def test_released_trial_not_double_spent(self):
        d=sample();d['commitments'][1]['state']='released'
        self.assertEqual(mod.check(d)['resources'][0]['total_known'], '20')

    def test_completed_cost_already_in_current_balance(self):
        d=sample();d['commitments'][1]['state']='completed'
        self.assertEqual(mod.check(d)['resources'][0]['remaining_after_known'], '20')

    def test_separate_currencies_not_netting(self):
        d=sample();d['resources'].append({'id':'usd','unit':'USD','window':'this-month','available':'1000','protected':'0'})
        self.assertEqual(mod.check(d)['status'], 'over_limit')

    def test_unavailable_time_detected_alongside_cash(self):
        d=sample();d['resources'][0]['available']='200';d['resources'].append({'id':'hours','unit':'h','window':'this-week','available':'5','protected':'2'});d['commitments'][1]['exposures'].append({'resource_id':'hours','maximum':'4'})
        r=mod.check(d);self.assertEqual(r['status'],'over_limit');self.assertEqual(r['resources'][1]['status'],'over_limit')

    def test_duplicate_commitment_rejected(self):
        d=sample();d['commitments'].append(copy.deepcopy(d['commitments'][0]))
        with self.assertRaises(ValueError):mod.check(d)

    def test_true_is_not_one_yen(self):
        d=sample();d['resources'][0]['available']=True
        with self.assertRaises(ValueError):mod.check(d)

    def test_missing_protected_field_not_zero(self):
        d=sample();del d['resources'][0]['protected']
        with self.assertRaises(ValueError):mod.check(d)

    def test_nonfinite_negative_and_unknown_bucket_rejected(self):
        for bad in ('NaN','Infinity','-1'):
            d=sample();d['commitments'][0]['exposures'][0]['maximum']=bad
            with self.assertRaises(ValueError):mod.check(d)
        d=sample();d['commitments'][0]['exposures'][0]['resource_id']='unlisted'
        with self.assertRaises(ValueError):mod.check(d)


if __name__ == '__main__':unittest.main()
