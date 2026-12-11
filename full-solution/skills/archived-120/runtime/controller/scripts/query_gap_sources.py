"""Select annotated source records; never fetch, execute or upgrade their evidence."""
from pathlib import Path
import argparse,json
def select(data,gap=None,ids=None,limit=5):
    if type(limit) is not int or limit<1:raise ValueError('positive limit required')
    rows=data['sources'];ids=set(ids or [])
    missing=ids-{r['id'] for r in rows}
    if missing:raise ValueError('unknown source IDs: '+','.join(sorted(missing)))
    rows=[r for r in rows if (gap is None or gap in r['gaps']) and (not ids or r['id'] in ids)]
    return dict(count=len(rows),returned=min(len(rows),limit),sources=rows[:limit],
                scope='Annotated records at the stated reading scope; not downloaded full texts or proof of product effect.')
def main():
    p=argparse.ArgumentParser();p.add_argument('--gap',choices=['C01','C02',*[f'B{i:02}' for i in range(1,9)],*[f'D{i:02}' for i in range(1,5)]])
    p.add_argument('--ids',nargs='+');p.add_argument('--limit',type=int,default=5);a=p.parse_args()
    data=json.loads((Path(__file__).resolve().parents[1]/'references/gap-evidence-index.json').read_text())
    try:out=select(data,a.gap,a.ids,a.limit)
    except ValueError as e:p.error(str(e))
    print(json.dumps(out,ensure_ascii=False,indent=2))
if __name__=='__main__':main()
