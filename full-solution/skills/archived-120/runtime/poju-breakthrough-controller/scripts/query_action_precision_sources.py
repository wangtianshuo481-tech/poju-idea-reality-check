"""Read-only bounded source cards; matches are not efficacy or licensing certification."""
import argparse,json
from pathlib import Path
p=argparse.ArgumentParser(description=__doc__);p.add_argument('--gap',required=True);p.add_argument('--limit',type=int,default=4)
a=p.parse_args()
if not 1<=a.limit<=12:p.error('limit must be 1..12')
d=json.loads((Path(__file__).resolve().parents[1]/'references/action-precision-evidence.json').read_text())
rows=[s for s in d['sources'] if a.gap in s.get('gap_ids',[])]
keys=['id','title','url','reading_scope','status','gap_ids','concrete_adaptation','adaptation','failure_limits','limits','limitations','rights_boundary']
print(json.dumps({'gap':a.gap,'matching_records':len(rows),'returned':[{k:s[k] for k in keys if k in s} for s in rows[:a.limit]],'evidence_of_poju_effect':False,'scope':'Source reading/design references only; original documents retain reading and rights limits.'},ensure_ascii=False,indent=2))
