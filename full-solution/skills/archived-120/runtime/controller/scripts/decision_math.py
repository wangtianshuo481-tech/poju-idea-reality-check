"""Decision arithmetic. Supplied numbers only; no outcome prediction."""
import argparse,json,math,sys

def number(x,label):
 if isinstance(x,bool) or not isinstance(x,(int,float)) or not math.isfinite(x):raise ValueError(label+' must be a finite supplied number')
 return float(x)
def decision_table(d,need_prob=False):
 actions=d.get('actions');states=d.get('states');values=d.get('values')
 if not isinstance(actions,list) or not actions or len(set(actions))!=len(actions) or not all(isinstance(x,str) and x for x in actions):raise ValueError('Distinct named actions required')
 if not isinstance(states,list) or not states or len(set(states))!=len(states) or not all(isinstance(x,str) and x for x in states):raise ValueError('Distinct named states required')
 if d.get('unit') is None or not isinstance(d['unit'],str) or not d['unit'].strip():raise ValueError('A common declared utility or cost unit is required')
 if d.get('direction') not in ['maximize','minimize']:raise ValueError('direction required')
 if not isinstance(values,list) or len(values)!=len(actions) or any(not isinstance(r,list) or len(r)!=len(states) for r in values):raise ValueError('values must be action by state')
 sign=1 if d['direction']=='maximize' else -1
 u=[[sign*number(x,'value') for x in row] for row in values]
 p=d.get('probabilities')
 if p is not None:
  if not isinstance(p,list) or len(p)!=len(states):raise ValueError('probabilities shape')
  p=[number(x,'probability') for x in p]
  if any(x<0 or x>1 for x in p) or not math.isclose(sum(p),1,abs_tol=1e-9):raise ValueError('Probabilities must sum to one')
 elif need_prob:raise ValueError('No probabilities supplied; do not invent equal probabilities')
 return actions,states,u,p,sign
def expected_value(d):
 a,s,u,p,sign=decision_table(d,True)
 means=[sum(x*y for x,y in zip(row,p)) for row in u];best=max(means)
 return {'unit':d['unit'],'expected_values':dict(zip(a,[sign*x for x in means])),'best_actions':[a[i] for i,x in enumerate(means) if math.isclose(x,best)],'assumption':'conditional_on_supplied_values_and_probabilities'}
def evpi(d):
 a,s,u,p,sign=decision_table(d,True)
 base=max(sum(x*y for x,y in zip(row,p)) for row in u)
 oracle=sum(p[j]*max(row[j] for row in u) for j in range(len(s)))
 return {**expected_value(d),'evpi':max(0,oracle-base),'meaning':'upper bound on value of perfect information, not value of any particular study'}
def evsi(d):
 a,s,u,p,sign=decision_table(d,True)
 outcomes=d.get('observation_outcomes');lik=d.get('likelihoods')
 if not isinstance(outcomes,list) or not outcomes or len(set(outcomes))!=len(outcomes):raise ValueError('Distinct observation outcomes required')
 if not isinstance(lik,list) or len(lik)!=len(s) or any(not isinstance(r,list) or len(r)!=len(outcomes) for r in lik):raise ValueError('likelihoods must be state by observation outcome')
 l=[[number(x,'likelihood') for x in row] for row in lik]
 if any(any(x<0 or x>1 for x in row) or not math.isclose(sum(row),1,abs_tol=1e-9) for row in l):raise ValueError('Likelihoods must sum to one for each state')
 rows=[];after=0
 for k,o in enumerate(outcomes):
  masses=[p[j]*l[j][k] for j in range(len(s))];pr=sum(masses)
  if pr==0:rows.append({'outcome':o,'probability':0,'posterior':None,'best_actions':[]});continue
  post=[x/pr for x in masses];means=[sum(x*y for x,y in zip(row,post)) for row in u];best=max(means);after+=pr*best
  rows.append({'outcome':o,'probability':pr,'posterior':post,'best_actions':[a[i] for i,x in enumerate(means) if math.isclose(x,best)]})
 base=max(sum(x*y for x,y in zip(row,p)) for row in u);value=max(0,after-base)
 cost=number(d.get('information_cost',0),'information_cost')
 if cost<0:raise ValueError('information_cost must be nonnegative')
 return {'unit':d['unit'],'evsi':value,'net_value_of_information':value-cost,'outcomes':rows,'assumption':'likelihoods and utilities supplied, no causal or personal success validation'}
def robust(d):
 a,s,u,p,sign=decision_table(d)
 regrets=[[max(row[j] for row in u)-u[i][j] for j in range(len(s))] for i in range(len(a))]
 worst_regret=[max(r) for r in regrets];worst=[min(r) for r in u]
 ans={'unit':d['unit'],'regrets':dict(zip(a,regrets)),'maximum_regret':dict(zip(a,worst_regret)),
 'minimax_regret_actions':[a[i] for i,x in enumerate(worst_regret) if math.isclose(x,min(worst_regret))],
 'best_worst_case_actions':[a[i] for i,x in enumerate(worst) if math.isclose(x,max(worst))],
 'probabilities_supplied':p is not None,'limitation':'robustness only across the supplied scenarios; not a probability of success'}
 if p is not None:ans['expected_value']=expected_value(d)
 return ans
def main():
 p=argparse.ArgumentParser();p.add_argument('command',choices=['expected','evpi','evsi','robust']);a=p.parse_args()
 try:r={'expected':expected_value,'evpi':evpi,'evsi':evsi,'robust':robust}[a.command](json.load(sys.stdin))
 except (ValueError,TypeError,KeyError) as e:print(json.dumps({'error':str(e)}));sys.exit(2)
 print(json.dumps(r,ensure_ascii=False,indent=2))
if __name__=='__main__':main()
