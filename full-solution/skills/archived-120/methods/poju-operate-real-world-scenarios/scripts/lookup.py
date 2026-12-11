#!/usr/bin/env python3
"""Read scoped scenario/evidence records; never perform external actions."""
import argparse,json
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]/'references'
def read(name):return json.loads((ROOT/name).read_text())
def lookup(method=None,query=None,limit=5):
    data=read('method-scenarios.json');extra=read('research-expansion-scenarios.json')
    limit=max(1,min(int(limit),20))
    if method:
        found=[x for x in data if x['skill_name']==method or x['title']==method]
        name=found[0]['skill_name'] if found else method
        cards=[x for x in extra if name in x['owner_methods']]
        if not found and not cards:return {'status':'method_not_found','method':method,'matches':[]}
        return {'status':'designed_playbooks_not_live_execution','method':found[0] if found else {'skill_name':name,'scenarios':[]},
                'extensions':cards,'read_scope':'Original main texts and selected references; current case rules and outcomes not certified'}
    if not (query or '').strip():
        return {'methods':[{'name':x['skill_name'],'title':x['title'],'baseline_cards':len(x['scenarios']),
                            'extension_cards':sum(x['skill_name'] in c['owner_methods'] for c in extra)} for x in data],
                'extension_designs':len(extra),'scope':'method-task combinations may overlap; not exhaustive coverage'}
    terms=query.casefold().split();hits=[]
    for m in data:
        for s in m['scenarios']:
            score=sum(json.dumps(s,ensure_ascii=False).casefold().count(t) for t in terms)
            if score:hits.append((score,s['scenario_id'],{'skill_name':m['skill_name'],'scenario':s,'pass':1}))
    for s in extra:
        score=sum(json.dumps(s,ensure_ascii=False).casefold().count(t) for t in terms)
        if score:hits.append((score,s['scenario_id'],{'owner_methods':s['owner_methods'],'scenario':s,'pass':2}))
    hits.sort(key=lambda x:(-x[0],x[1]))
    return {'status':'candidate_matches_require_situation_judgment','matches':[x[2] for x in hits[:limit]],'total_matching_cards':len(hits)}
def reference(source_ids=None,operation=None):
    if source_ids:
        ids=list(dict.fromkeys(source_ids))[:20];records=[x for x in read('products.json') if x['id'] in ids]
        return {'sources':records,'not_found':[x for x in ids if x not in {s['id'] for s in records}],
                'scope':'scoped references, not account authority or user outcome evidence'}
    data=read('adapter-contracts.json')
    return {'operations':[x for x in data['operations'] if x['operation']==operation],'live_integration_status':data['live_integration_status']}
def gap(method):
    return {'method_gaps':[x for x in read('method-gap-matrix.json') if x['skill_name']==method or x['title']==method],
            'scope':'specific mapping probes; not a new effectiveness score'}
def platform(name):
    return {'platforms':[x for x in read('platform-coverage.json') if name.casefold() in x['platform'].casefold()],
            'scope':'actual public retrieval scope, not complete platform access'}
if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);g=p.add_mutually_exclusive_group()
    g.add_argument('--method');g.add_argument('--query');g.add_argument('--source',nargs='+');g.add_argument('--operation');g.add_argument('--gap');g.add_argument('--platform')
    p.add_argument('--limit',type=int,default=5);a=p.parse_args()
    out=gap(a.gap) if a.gap else platform(a.platform) if a.platform else reference(a.source,a.operation) if a.source or a.operation else lookup(a.method,a.query,a.limit)
    print(json.dumps(out,ensure_ascii=False,indent=2))
