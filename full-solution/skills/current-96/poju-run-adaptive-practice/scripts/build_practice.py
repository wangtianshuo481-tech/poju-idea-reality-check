#!/usr/bin/env python3
"""Make an actual bounded practice packet. This is not a FSRS implementation."""
import argparse
import hashlib
import json
import math
from datetime import datetime, timezone
from pathlib import Path


def instant(value):
    dt=datetime.fromisoformat(value.replace('Z','+00:00'))
    if dt.tzinfo is None:raise ValueError('Review times need explicit UTC offsets')
    return dt.astimezone(timezone.utc)


def write_versioned(path, text):
    data=text.encode();candidate=path;attempt=0
    suffix=hashlib.sha256(data).hexdigest()[:10]
    while True:
        try:
            with candidate.open('xb') as handle:handle.write(data)
            return candidate
        except FileExistsError:
            if candidate.read_bytes()==data:return candidate
            attempt+=1
            candidate=path.with_name(f'{path.stem}-{suffix}'+(f'-{attempt}' if attempt>1 else '')+path.suffix)


def prepare(data, output_dir):
    budget=data['minutes']
    if type(budget) not in (int,float) or not math.isfinite(budget) or budget<0:
        raise ValueError('Use a finite, nonnegative minute budget')
    now=instant(data['now'])
    ids={};pool=[];holdout=[]
    for item in data['items']:
        if not item.get('id') or not item.get('prompt') or not item.get('family_id'):
            raise ValueError('Each item needs its stable item ID, prompt, and family ID')
        encoded=json.dumps(item,ensure_ascii=False,sort_keys=True)
        if item['id'] in ids:
            if ids[item['id']]!=encoded:raise ValueError('One item ID cannot represent two different items')
            continue
        ids[item['id']]=encoded
        duration=item['estimated_minutes']
        if type(duration) not in (int,float) or not math.isfinite(duration) or duration<=0:
            raise ValueError('Item estimates must be finite positive minutes')
        if item.get('phase','train')=='holdout':
            holdout.append(item)
            continue
        due=instant(item['due_at']) if item.get('due_at') else now
        if due<=now:pool.append((due,item))
    selected=[];spent=0
    for _,item in sorted(pool,key=lambda x:(x[0],x[1]['id'])):
        if spent+item['estimated_minutes']<=budget:
            selected.append(item);spent+=item['estimated_minutes']
    output=Path(output_dir);output.mkdir(parents=True,exist_ok=True)
    handout='# '+data['goal']+'\n\n本轮为准备好的练习；尚未观察作答。\n\n'
    for i,item in enumerate(selected,1):
        handout+=f"## {i}. {item['id']}\n\n{item['prompt']}\n\n预计 {item['estimated_minutes']} 分钟；可停止或缩小本轮。\n\n"
    handout_path=write_versioned(output/'practice.md',handout)
    feedback_path=write_versioned(output/'coach-reference.json',json.dumps({'goal':data['goal'],'selected_items':selected,
        'holdout_ids_not_training':[x['id'] for x in holdout],
        'holdout_leakage_check_required':True,'actual_attempts':data.get('actual_attempts',[]),
        'scheduling':'capacity_bound_due_queue; not_FSRS_model_optimization',
        'estimated_minutes':spent,'budget_minutes':budget,'status':'prepared_not_practised'},ensure_ascii=False,indent=2))
    return {'status':'prepared_not_practised','item_ids':[x['id'] for x in selected],
            'estimated_minutes':spent,'budget_minutes':budget,
            'files':[str(handout_path.resolve()),str(feedback_path.resolve())],
            'packet_sha256':hashlib.sha256(handout.encode()).hexdigest()}


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--input',required=True);p.add_argument('--output-dir',required=True)
    args=p.parse_args()
    print(json.dumps(prepare(json.loads(Path(args.input).read_text()),args.output_dir),ensure_ascii=False,indent=2))
