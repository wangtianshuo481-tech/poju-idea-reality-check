"""Validate explicit method contracts; never certify factual truth or outcome efficacy."""
import argparse,json,sys

REQUIRED=['id','name','trigger','inputs','preconditions','intervention_steps','artifact','observations','branches','stop_conditions','source_refs','causal_status','universal_guarantee']
KINDS={'primary','self_report','secondary','empirical_study','archive_metadata','original_design'}
STATES={'confirmed','unconfirmed','unmet','not_applicable'}

def validate(items):
    errors=[];seen=set()
    if not isinstance(items,list) or not items:return ['catalog must be a nonempty list']
    for i,x in enumerate(items):
        p=f'formula[{i}]'
        if not isinstance(x,dict):errors.append(p+': expected object');continue
        for k in REQUIRED:
            if k not in x:errors.append(p+': missing '+k)
        ident=x.get('id')
        if not isinstance(ident,str) or not ident.strip():errors.append(p+': invalid id')
        elif ident in seen:errors.append(p+': duplicate id')
        else:seen.add(ident)
        for k in ['name','trigger','artifact']:
            if not isinstance(x.get(k),str) or not x[k].strip():errors.append(p+': nonempty text required: '+k)
        if x.get('universal_guarantee') is not False:errors.append(p+': universal guarantee must be false')
        if not isinstance(x.get('causal_status'),str) or x['causal_status'] not in {'hypothesis','mechanism_only','comparative_evidence'}:errors.append(p+': invalid causal status')
        for k in ['inputs','preconditions','intervention_steps','observations','stop_conditions','source_refs']:
            if not isinstance(x.get(k),list) or not x[k]:errors.append(p+': nonempty list required: '+k)
        for c in x.get('preconditions',[]) if isinstance(x.get('preconditions'),list) else []:
            if not isinstance(c,dict) or not c.get('condition') or not isinstance(c.get('required_state'),str) or c['required_state'] not in STATES:errors.append(p+': invalid explicit condition')
        b=x.get('branches',{})
        if not isinstance(b,dict) or not all(b.get(k) for k in ['supportive','adverse','unknown']):errors.append(p+': feedback branches incomplete')
        for s in x.get('source_refs',[]) if isinstance(x.get('source_refs'),list) else []:
            if not isinstance(s,dict) or not isinstance(s.get('kind'),str) or s['kind'] not in KINDS or not isinstance(s.get('read_scope'),str) or not s['read_scope'].strip() or not isinstance(s.get('url'),str) or not s['url'].startswith(('https://','http://')):errors.append(p+': incomplete source reference')
        if x.get('action_status') in {'sent','approved','invested','achieved'} and not x.get('actual_receipt'):errors.append(p+': external state claimed without receipt')
    return errors

def main():
    p=argparse.ArgumentParser();p.add_argument('catalog',help='authored JSON catalog path');a=p.parse_args()
    with open(a.catalog,encoding='utf-8') as f:obj=json.load(f)
    errors=validate(obj.get('formulas') if isinstance(obj,dict) else obj)
    print(json.dumps({'contract_valid':not errors,'errors':errors,'scope':'explicit fields and limited rules only; not semantic/source/causal/outcome verification'},ensure_ascii=False))
    return 1 if errors else 0
if __name__=='__main__':sys.exit(main())
