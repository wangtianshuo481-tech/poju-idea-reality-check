"""Check an explicit proposal graph. Does not execute or establish facts."""
import argparse,json,sys

def assess(request):
    if not isinstance(request,dict):return {'errors':['request must be an object'],'warnings':[],'operations':[]}
    facts=request.get('facts',{});ops=request.get('operations',[]);receipts=request.get('operation_receipts',{});errors=[];warnings=[]
    if not isinstance(facts,dict) or not isinstance(receipts,dict):return {'errors':['facts and operation_receipts must be objects'],'warnings':warnings,'operations':[]}
    if not isinstance(ops,list) or not ops:return {'errors':['nonempty operations required'],'warnings':warnings,'operations':[]}
    if any(not isinstance(x,dict) for x in ops):return {'errors':['operations must contain objects'],'warnings':warnings,'operations':[]}
    ids=[x.get('id') for x in ops]
    if any(not isinstance(x,str) or not x for x in ids) or len(set(ids))!=len(ids):return {'errors':['missing or duplicate operation id'],'warnings':warnings,'operations':[]}
    byid={x['id']:x for x in ops};ordered=[];active=set();done=set()
    for op in ops:
        for field in ['depends_on','requires','any_of']:
            v=op.get(field,[])
            if not isinstance(v,list) or any(not isinstance(y,str) or not y for y in v):errors.append(op['id']+': '+field+' must be a list of names')
        if not isinstance(op.get('mode','prepare'),str) or op.get('mode','prepare') not in {'prepare','execute'}:errors.append(op['id']+': invalid mode')
        if 'external_action' in op and not isinstance(op['external_action'],bool):errors.append(op['id']+': external_action must be boolean')
    if errors:return {'errors':errors,'warnings':warnings,'operations':[]}
    def visit(key):
        if key in active:errors.append('dependency cycle at '+key);return
        if key in done:return
        active.add(key)
        for dep in byid[key].get('depends_on',[]):
            if dep not in byid:errors.append('unknown dependency '+str(dep))
            else:visit(dep)
        active.remove(key);done.add(key);ordered.append(key)
    for key in ids:visit(key)
    if errors:return {'errors':errors,'warnings':warnings,'operations':[]}
    def fact(k):
        x=facts.get(k,{'state':'unknown','kind':'personal'})
        if not isinstance(x,dict):warnings.append('invalid fact '+k);return 'unknown'
        if not isinstance(x.get('kind'),str) or x['kind'] not in {'personal','external'}:warnings.append('invalid or unspecified kind '+k);return 'unknown'
        s=x.get('state','unknown')
        if not isinstance(s,str) or s not in {'confirmed','unmet','unknown'}:warnings.append('invalid state '+k);return 'unknown'
        if s=='confirmed' and x.get('kind')=='external' and (not isinstance(x.get('evidence_ref'),str) or not x['evidence_ref'].strip()):warnings.append('external fact lacks evidence reference: '+k);return 'unknown'
        return s
    out=[]
    for key in ordered:
        op=byid[key];states=[fact(k) for k in op.get('requires',[])]
        anykeys=op.get('any_of',[])
        if anykeys:
            opts=[fact(k) for k in anykeys]
            states.append('confirmed' if 'confirmed' in opts else 'unknown' if 'unknown' in opts else 'unmet')
        depstates=[]
        for dep in op.get('depends_on',[]):
            receipt=receipts.get(dep,{})
            ds=receipt.get('state','unknown') if isinstance(receipt,dict) else 'unknown'
            if not isinstance(ds,str) or ds not in {'confirmed','unmet','unknown'}:ds='unknown'
            if ds=='confirmed' and (not isinstance(receipt.get('evidence_ref'),str) or not receipt['evidence_ref'].strip()):
                ds='unknown';warnings.append('dependency receipt lacks evidence reference: '+dep)
            depstates.append(ds)
        state='unmet' if 'unmet' in states+depstates else 'unknown' if 'unknown' in states+depstates else 'confirmed'
        external=bool(op.get('external_action'))
        execution='not_requested' if op.get('mode','prepare')!='execute' else 'eligible_for_host_check' if state=='confirmed' and op.get('tool_available') is True and (not external or op.get('authorization_confirmed') is True) else 'blocked_or_unknown'
        out.append({'id':key,'precondition_state':state,'dependency_state':'unmet' if 'unmet' in depstates else 'unknown' if 'unknown' in depstates else 'confirmed','preparation_state':'ready_for_draft' if state=='confirmed' else 'conditional_draft_only' if state=='unknown' else 'revise_path','execution_contract_state':execution,'proposed_outputs_state':'planned_only','depends_on':op.get('depends_on',[])})
    return {'errors':errors,'warnings':warnings,'operations':out,'scope':'proposal graph only; no external execution, factual verification or efficacy certification'}

def main():
    p=argparse.ArgumentParser();p.add_argument('request');a=p.parse_args()
    with open(a.request,encoding='utf-8') as f:r=assess(json.load(f))
    print(json.dumps(r,ensure_ascii=False));return 1 if r['errors'] else 0
if __name__=='__main__':sys.exit(main())
