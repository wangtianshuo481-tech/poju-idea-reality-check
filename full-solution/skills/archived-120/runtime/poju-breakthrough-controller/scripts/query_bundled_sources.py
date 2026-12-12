"""Read owned source units from the reviewed method bundle. No external action."""
import argparse,json,sys
from pathlib import Path
def read_units(bundle):
    modules=json.loads(Path(bundle).read_text())
    raw=modules['poju-compile-breakthrough-formulas']['resources']['references/corpus-units.json']['text']
    return json.loads(raw)['units']
def select(units,ids=None,owner=None,query='',limit=5,include_candidates=False):
    if type(limit) is not int or not 1<=limit<=200:raise ValueError('limit must be 1..200')
    wanted=set(ids or [])
    if wanted-{u['id'] for u in units}:raise ValueError('unknown source unit')
    tokens=query.casefold().split();rows=[]
    for u in units:
        if not include_candidates and not u.get('enabled'):continue
        if wanted and u['id'] not in wanted:continue
        if owner and u.get('owner')!=owner:continue
        hay=' '.join(str(u.get(k,'')) for k in ['id','title','trigger','steps','owner']).casefold()
        if any(t not in hay for t in tokens):continue
        rows.append(u)
    return rows[:limit]
def main():
    p=argparse.ArgumentParser();p.add_argument('--ids',nargs='+');p.add_argument('--owner');p.add_argument('--query',default='');p.add_argument('--limit',type=int,default=5);p.add_argument('--include-candidates',action='store_true')
    p.add_argument('--bundle',default=str(Path(__file__).resolve().parents[1]/'references/modules.json'))
    a=p.parse_args()
    try:units=select(read_units(a.bundle),a.ids,a.owner,a.query,a.limit,a.include_candidates)
    except ValueError as e:p.error(str(e))
    print(json.dumps({'id_namespace':'inherited_method_units_20261127','units':units,'scope':'inherited authored conditional records; read-only lookup, not source/effect verification'},ensure_ascii=False,indent=2))
if __name__=='__main__':main()
