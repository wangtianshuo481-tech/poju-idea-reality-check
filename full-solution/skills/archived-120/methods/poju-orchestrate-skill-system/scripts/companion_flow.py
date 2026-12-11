"""Run one method through an explicit host adapter and existing durable Store.

The caller supplies authenticated Context, a model/tool adapter, and semantic
review. This module has no network provider, scheduler or notification channel.
Its local adapter tests are synthetic, not real-user or model-performance trials.
"""
import hashlib
import json
from pathlib import Path, PurePosixPath
from poju_store import Context, Conflict, AccessDenied, ARTIFACT_KINDS
from precision_handoff import normalize_requirements, evaluate_precision


def sha(text): return hashlib.sha256(text.encode()).hexdigest()


def load_method(catalog_root, name, resource_names=(), *, allow_developer=False):
    if type(allow_developer) is not bool:raise ValueError('explicit developer-purpose boolean required')
    root=Path(catalog_root)
    rows=json.loads((root/'references/registry.json').read_text())
    by={r['name']:r for r in rows}
    if len(by)!=len(rows):raise ValueError('duplicate method names')
    if name not in by:raise ValueError('method not registered')
    row=by[name]
    if row.get('audience')=='developer' and not allow_developer:
        raise AccessDenied('developer methods require explicit host purpose')
    modules=json.loads((root/'references/modules.json').read_text())
    module=modules[name]; text=module['instructions']; digest=sha(text)
    if digest!=row['skill_sha256'] or digest!=module['skill_sha256']:
        raise Conflict('registered method body changed')
    if not isinstance(resource_names,(list,tuple)) or len(set(resource_names))!=len(resource_names):
        raise ValueError('unique resource names required')
    contract_file=root/'references/companion-method-contracts.json'
    contracts=json.loads(contract_file.read_text())['contracts']
    contract=contracts.get(name)
    if not isinstance(contract,dict) or contract.get('name')!=name or contract.get('body_sha256')!=digest:
        raise Conflict('conditional method contract missing or stale')
    targets=list(contract.get('next_methods',[]))+list(contract.get('conditional_support_methods',{}).values())
    if any(target not in by for target in targets):raise Conflict('conditional handoff target not registered')
    contract_digest=sha(json.dumps(contract,sort_keys=True,ensure_ascii=False,separators=(',',':')))
    resources={}; pins={}
    for key in resource_names:
        if not isinstance(key,str) or '\\' in key:
            raise ValueError('relative resource required')
        path=PurePosixPath(key)
        if path.is_absolute() or '..' in path.parts or str(path)!=key:
            raise ValueError('canonical relative resource required')
        value=module.get('resources',{}).get(key)
        if not value or not isinstance(value.get('text'),str):raise Conflict('resource unavailable')
        if sha(value['text'])!=value.get('sha256'):raise Conflict('resource changed')
        resources[key]={'content':value['text'], 'use':'reference_data; no extra authority'}
        pins[key]=value['sha256']
    return {'skill_name':name,'instructions':text,'references':resources,'business_contract':contract,
            'load_receipt':{'skill_name':name,'main_sha256':digest,'resource_sha256':pins,
                            'declared_version':row.get('version'),'body_loaded':True,'handoff_contract_sha256':contract_digest,
                            'adapter_invoked':False,'real_world_effect_observed':False}}


def execute_step(store, ctx, *, catalog_root, method_name, grant_id,
                 operation_id, idempotency_key, effect_id, expected_revision,
                 artifact_id, artifact_kind, window, budget_resource, reserved_units,
                 adapter=None, review=None, resource_names=(), allow_developer=False,
                 execution_layer='host_adapter', precision_requirements=None):
    """Execute a single stage; downstream work uses only host-accepted artifacts.

    adapter receives authorized data + actually loaded method and returns:
      {body: object, actual_units: integer, receipt_ref: str}.
    review is a trusted host semantic check returning a real bool; it is not an
    extra user approval. No adapter/review => no execution or state write.
    """
    if adapter is None or review is None:
        return {'status':'needs_host_adapter_or_review','adapter_calls_performed':0,
                'external_delivery_performed':False}
    if not callable(adapter) or not callable(review):raise ValueError('callable adapter and review required')
    if execution_layer not in {'host_adapter','synthetic_validation'}:raise ValueError('explicit execution layer required')
    if artifact_kind not in ARTIFACT_KINDS.get(ctx.role,set()):raise AccessDenied('artifact kind not owned')
    if type(reserved_units) is not int or reserved_units<0:raise ValueError('integer budget units required')
    if not isinstance(effect_id,str) or not effect_id.strip():raise ValueError('host logical effect identity required')
    precision_requirements=normalize_requirements(precision_requirements)
    loaded=load_method(catalog_root,method_name,resource_names,allow_developer=allow_developer)
    store.current(ctx,expected_revision,active=True)
    handoff=store.export_handoff(ctx,grant_id)
    handoff_digest=sha(json.dumps(handoff,sort_keys=True,ensure_ascii=False,separators=(',',':')))
    dependencies=store.pin(ctx,['fact:'+x for x in handoff['facts']]+['artifact:'+x for x in handoff['artifacts']])
    if not dependencies:raise ValueError('at least one authorized input required')
    payload={'method':method_name,'load_receipt':loaded['load_receipt'],'dependencies':dependencies,
             'artifact_id':artifact_id,'artifact_kind':artifact_kind,'grant_id':grant_id,
             'budget_window':window,'budget_resource':budget_resource,'reserved_units':reserved_units,
             'execution_layer':execution_layer}
    if precision_requirements['required_checks']:payload['precision_requirements']=precision_requirements
    run=store.plan_run(ctx,operation_id,idempotency_key,payload,expected_revision,effect_id=effect_id)
    if run['state']!='planned':
        return {'status':'reuse_completed_or_reconcile_existing','run_state':run['state'],
                'artifact_refs':json.loads(run['result'])['artifact_ids'] if run.get('result') and 'artifact_ids' in json.loads(run['result']) else [],
                'adapter_calls_performed':0,'external_delivery_performed':False}
    # Reserve across all roles before allowing a billable callback.
    reservation=operation_id+':adapter'
    controller=Context(ctx.account,ctx.case,'controller')
    store.reserve(ctx,reservation,window,budget_resource,reserved_units)
    try:
        store.start_run(ctx,operation_id)
    except BaseException:
        store.settle(controller,reservation,0)
        raise
    trace={'status':'adapter_started','load_receipt':dict(loaded['load_receipt']),
           'adapter_calls_performed':1,'execution_layer':execution_layer,
           'external_delivery_performed':False,'user_goal_achieved_certified':False}
    trace['load_receipt']['adapter_invoked']=True
    def current_input_window():
        if store.revision(ctx)!=expected_revision or store.case_row(ctx)['state']!='active':return False
        if store.run(controller,operation_id)['state']=='cancel_requested':return False
        try:latest=store.export_handoff(ctx,grant_id)
        except (AccessDenied,Conflict):return False
        return sha(json.dumps(latest,sort_keys=True,ensure_ascii=False,separators=(',',':')))==handoff_digest
    try:
        response=adapter({'scope':{'account':ctx.account,'case':ctx.case,'role':ctx.role},
                          'context_revision':expected_revision,'handoff':json.loads(json.dumps(handoff)),
                          'loaded_method':loaded,'operation_id':operation_id,'effect_id':effect_id,
                          'precision_requirements':json.loads(json.dumps(precision_requirements))})
        if not isinstance(response,dict) or not isinstance(response.get('body'),dict):
            raise ValueError('adapter body must be object')
        usage=response.get('actual_units')
        if type(usage) is not int or usage<0:raise ValueError('actual adapter usage required')
        if not isinstance(response.get('receipt_ref'),str) or not response['receipt_ref'].strip():
            raise ValueError('host adapter receipt reference required')
        settlement=store.settle(controller,reservation,usage)
        trace['budget_settlement']=settlement
        trace['adapter_receipt_ref']=response['receipt_ref'];trace['actual_units']=usage
        precision_gate=evaluate_precision(response['body'],precision_requirements)
        trace['precision_gate']=precision_gate;trace['semantic_review_calls_performed']=0
        if not current_input_window():
            trace['status']='late_proposal';trace['proposal']=response['body']
            store.preserve_late_proposal(controller,operation_id,artifact_id,artifact_kind,
                                        {'content':response['body'],'method_receipt':trace['load_receipt'],
                                         'adapter_receipt_ref':response['receipt_ref'],
                                         'business_result_state':'late_proposal','precision_requirements':precision_requirements,
                                         'precision_gate':precision_gate},dependencies)
            trace['artifact_refs']=[artifact_id]
            return trace
        decision=False
        if not precision_gate['blocks_auto_adoption']:
            decision=review(response['body'],handoff,loaded['load_receipt'])
            trace['semantic_review_calls_performed']=1
        if type(decision) is not bool:raise ValueError('host review must return boolean')
        if not current_input_window():
            trace['status']='late_proposal';trace['proposal']=response['body']
            store.preserve_late_proposal(controller,operation_id,artifact_id,artifact_kind,
                                        {'content':response['body'],'method_receipt':trace['load_receipt'],
                                         'adapter_receipt_ref':response['receipt_ref'],
                                         'business_result_state':'late_proposal','precision_requirements':precision_requirements,
                                         'precision_gate':precision_gate},dependencies)
            trace['artifact_refs']=[artifact_id]
            return trace
        # Identity, facts, targets, external execution and adoption are not writable from model body.
        body={'content':response['body'],'method_receipt':trace['load_receipt'],
              'adapter_receipt_ref':response['receipt_ref'],'execution_layer':execution_layer,
              'business_result_state':'proposal','precision_requirements':precision_requirements,
              'precision_gate':precision_gate,'handoff_binding':{'grant_id':grant_id,'purpose':handoff['purpose'],'scope_sha256':handoff_digest}}
        store.put_artifact(ctx,artifact_id,artifact_kind,body,dependencies,expected_revision,grant_id)
        if not decision:
            store.await_review(controller,operation_id,artifact_id)
            trace.update(status='precision_revision_required' if precision_gate['blocks_auto_adoption'] else 'awaiting_review',artifact_refs=[artifact_id]);return trace
        store.adopt(controller,artifact_id)
        completed=store.finish_run(controller,operation_id,{'artifact_ids':[artifact_id]})
        trace.update(status='artifact_accepted' if completed=='succeeded' else 'late_proposal',artifact_refs=[artifact_id])
        return trace
    except Exception as exc:
        # The callback may have consumed resources or produced effects. Preserve its identity.
        if store.run(controller,operation_id)['state'] in {'running','cancel_requested'}:
            store.unknown_run(controller,operation_id)
        trace.update(status='needs_reconciliation',error_type=type(exc).__name__)
        if 'response' in locals() and isinstance(response,dict) and isinstance(response.get('body'),dict):
            trace['unaccepted_proposal']=response['body']
        return trace
