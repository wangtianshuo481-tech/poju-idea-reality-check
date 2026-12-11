"""Retrieve authored method records by ID or lexical query; no relevance/efficacy score."""
import argparse, json, sys
from pathlib import Path

def select(items, ids=None, query='', limit=5):
    wanted=set(ids or [])
    if wanted:
        result=[x for x in items if x['id'] in wanted]
        missing=wanted-{x['id'] for x in result}
        if missing:raise ValueError('unknown formula IDs: '+', '.join(sorted(missing)))
    else:
        tokens=query.lower().split()
        result=[x for x in items if all(t in ' '.join(str(x.get(k,'')) for k in ['id','name','trigger','inputs','case_ids','existing_or_new_skill']).lower() for t in tokens)]
    return result[:limit]

def main():
    p=argparse.ArgumentParser();p.add_argument('--ids',nargs='*');p.add_argument('--query',default='');p.add_argument('--limit',type=int,default=5)
    a=p.parse_args()
    if a.limit<1 or a.limit>40:p.error('--limit must be between 1 and 40')
    src=Path(__file__).resolve().parents[1]/'references/formulas.json'
    catalog=json.loads(src.read_text(encoding='utf-8'))
    try:r=select(catalog['formulas'],a.ids,a.query,a.limit)
    except ValueError as e:p.error(str(e))
    print(json.dumps({'formulas':r,'matching':'explicit IDs or simple lexical conjunction; no match is not proof of missing mechanism'},ensure_ascii=False,indent=2))
    return 0
if __name__=='__main__':sys.exit(main())
