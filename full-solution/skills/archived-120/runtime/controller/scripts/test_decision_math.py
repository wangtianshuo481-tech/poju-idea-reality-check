import copy,unittest
from decision_math import evpi,evsi,robust,expected_value
class Arithmetic(unittest.TestCase):
 def base(self):return dict(actions=['build','wait'],states=['demand','no_demand'],values=[[100,-60],[0,0]],probabilities=[.5,.5],unit='example utility units',direction='maximize')
 def test_known_evpi(self):self.assertAlmostEqual(evpi(self.base())['evpi'],30)
 def test_perfect_observation(self):
  d={**self.base(),'observation_outcomes':['yes','no'],'likelihoods':[[1,0],[0,1]],'information_cost':5}
  self.assertAlmostEqual(evsi(d)['evsi'],30);self.assertAlmostEqual(evsi(d)['net_value_of_information'],25)
 def test_useless_observation(self):
  d={**self.base(),'observation_outcomes':['yes','no'],'likelihoods':[[.5,.5],[.5,.5]]}
  self.assertAlmostEqual(evsi(d)['evsi'],0)
 def test_cost_direction(self):
  d=self.base();d['direction']='minimize'
  self.assertEqual(expected_value(d)['best_actions'],['wait']);self.assertAlmostEqual(evpi(d)['evpi'],30)
 def test_unknown_probabilities_robust(self):
  d=self.base();del d['probabilities'];r=robust(d)
  self.assertFalse(r['probabilities_supplied']);self.assertNotIn('expected_value',r);self.assertEqual(r['minimax_regret_actions'],['build'])
 def test_unknown_probabilities_no_evpi(self):
  d=self.base();del d['probabilities']
  with self.assertRaises(ValueError):evpi(d)
 def test_bad_probability_sum(self):
  d=self.base();d['probabilities']=[.7,.7]
  with self.assertRaises(ValueError):evpi(d)
 def test_invalid_likelihood(self):
  d={**self.base(),'observation_outcomes':['y','n'],'likelihoods':[[.9,.9],[0,1]]}
  with self.assertRaises(ValueError):evsi(d)
 def test_nonfinite_value(self):
  d=self.base();d['values'][0][0]=float('nan')
  with self.assertRaises(ValueError):evpi(d)
 def test_boolean_value(self):
  d=self.base();d['values'][0][0]=True
  with self.assertRaises(ValueError):evpi(d)
 def test_no_universal_winner(self):
  d=dict(actions=['high','steady'],states=['good','bad'],values=[[100,-100],[10,10]],unit='u',direction='maximize')
  self.assertEqual(robust(d)['best_worst_case_actions'],['steady'])
 def test_zero_probability_outcome(self):
  d={**self.base(),'observation_outcomes':['yes','never'],'likelihoods':[[1,0],[1,0]]}
  self.assertEqual(evsi(d)['outcomes'][1]['posterior'],None)
if __name__=='__main__':unittest.main()
