"""Read selected research records without loading the whole source corpus into a conversation."""
import argparse,json
from pathlib import Path

def query(root,ids=(),owner=None,limit=5):
    if type(limit) is not int or not 1<=limit<=20:raise ValueError('limit must be 1..20')
    rows=json.loads((Path(root)/'references/emotion-habit-sources.json').read_text())['sources']
    wanted=set(ids)
    return [r for r in rows if (not wanted or r['id'] in wanted) and (not owner or owner in r['project_methods'])][:limit]

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--ids',nargs='*',default=[]);p.add_argument('--owner');p.add_argument('--limit',type=int,default=5)
    a=p.parse_args();print(json.dumps(query(Path(__file__).resolve().parents[1],a.ids,a.owner,a.limit),ensure_ascii=False,indent=2))
