"""Read authored formulas and linked refinements. No efficacy score."""
import argparse,json
from pathlib import Path
def select(items,ids=None,query='',limit=5):
    if type(limit) is not int or not 1<=limit<=40:raise ValueError('limit must be 1..40')
    wanted=set(ids or [])
    if wanted-{x['id'] for x in items}:raise ValueError('unknown formula IDs')
    tokens=query.casefold().split()
    return [x for x in items if (not wanted or x['id'] in wanted) and all(t in ' '.join(str(x.get(k,'')) for k in ['id','name','trigger','inputs','case_ids','existing_or_new_skill']).casefold() for t in tokens)][:limit]
def main():
    p=argparse.ArgumentParser();p.add_argument('--ids',nargs='*');p.add_argument('--query',default='');p.add_argument('--limit',type=int)
    a=p.parse_args();folder=Path(__file__).resolve().parents[1]/'references'
    raw=json.loads((folder/'formulas.json').read_text());rows=raw if isinstance(raw,list) else raw['formulas']
    missing=sorted(set(a.ids or [])-{x['id'] for x in rows});known=[i for i in (a.ids or []) if i not in missing]
    limit=a.limit if a.limit is not None else (40 if a.ids else 5)
    try:chosen=[] if a.ids and not known else select(rows,known,a.query,limit)
    except ValueError as e:p.error(str(e))
    ids={x['id'] for x in chosen};cards=[]
    for name in ['global-case-cards.json','order-agency-risk-cards.json']:
        f=folder/name
        if not f.exists():continue
        data=json.loads(f.read_text());items=data if isinstance(data,list) else data.get('cards',[])
        cards.extend(x for x in items if set(x.get('formula_ids',x.get('existing_formula_ids',[]))) & ids)
    print(json.dumps({'formulas':chosen,'case_refinements':cards,'not_found':missing,'matching':'explicit IDs or lexical conjunction','lookup_only_not_efficacy_validation':True},ensure_ascii=False,indent=2))
if __name__=='__main__':main()
