"""Read authored source-linked units; no semantic/efficacy ranking or external work."""
import argparse,json,sys
from pathlib import Path

def select(units,ids=None,owner=None,query='',limit=5,include_candidates=False):
    if type(limit) is not int or not 1<=limit<=200:raise ValueError('limit must be 1..200')
    if ids is not None and (not isinstance(ids,list) or any(not isinstance(x,str) for x in ids)):
        raise ValueError('IDs must be text identifiers')
    wanted=set(ids or [])
    known={u['id'] for u in units}
    if wanted-known:raise ValueError('unknown IDs: '+', '.join(sorted(wanted-known)))
    if not isinstance(query,str):raise ValueError('query must be text')
    if owner is not None and not isinstance(owner,str):raise ValueError('owner must be text')
    tokens=query.casefold().split()
    rows=[]
    for u in units:
        if not include_candidates and not u.get('enabled'):continue
        if wanted and u['id'] not in wanted:continue
        if owner and u.get('owner')!=owner:continue
        hay=' '.join(str(u.get(k,'')) for k in ['id','title','trigger','steps','owner']).casefold()
        if any(t not in hay for t in tokens):continue
        rows.append(u)
    return rows[:limit]

def main():
    p=argparse.ArgumentParser();p.add_argument('--ids',nargs='+');p.add_argument('--owner')
    p.add_argument('--query',default='');p.add_argument('--limit',type=int,default=5)
    p.add_argument('--include-candidates',action='store_true',help='for research only; never enables a candidate')
    a=p.parse_args();f=Path(__file__).resolve().parents[1]/'references/corpus-units.json'
    data=json.loads(f.read_text())
    try:rows=select(data['units'],a.ids,a.owner,a.query,a.limit,a.include_candidates)
    except ValueError as e:p.error(str(e))
    print(json.dumps({'units':rows,'matching':'explicit IDs/owner or lexical conjunction, not semantic proof',
      'scope':'read-only authored materials; no installation, external feedback or efficacy certified'},ensure_ascii=False,indent=2))
if __name__=='__main__':main()
