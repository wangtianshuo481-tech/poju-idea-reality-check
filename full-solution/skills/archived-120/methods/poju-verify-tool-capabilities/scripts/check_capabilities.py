"""Audit explicit host declarations; no network, execution, permission issuance or certification."""
import json
import sys


def ident(value):
    if not isinstance(value, str) or not value.strip():
        raise ValueError('nonempty identity required')
    return value


def rev(value):
    if type(value) is not int or value < 1:
        raise ValueError('positive integer context revision required')
    return value


def scope(value):
    if not isinstance(value, dict):
        raise ValueError('explicit task scope required')
    out={k:value.get(k) for k in ('account_id','item_id','avatar_id')}
    ident(out['account_id']);ident(out['item_id'])
    if out['avatar_id'] is not None:
        ident(out['avatar_id'])
    return out


def assess(request):
    if not isinstance(request, dict):
        raise ValueError('JSON object required')
    current=rev(request['context_revision'])
    task_scope=scope(request['scope'])
    inventory=request.get('inventory',{})
    requirements=request.get('requirements')
    if not isinstance(requirements,list) or not requirements:
        raise ValueError('nonempty explicit capability requirements required')
    tools=inventory.get('tools',[])
    if not isinstance(tools,list) or any(not isinstance(x,dict) for x in tools):
        raise ValueError('declared tools must be objects')
    tool_ids=[ident(t.get('tool_id')) for t in tools]
    if len(set(tool_ids))!=len(tool_ids):
        raise ValueError('duplicate tool identities require reconciliation')
    tool_map=dict(zip(tool_ids,tools))
    for tool in tools:
        operations=tool.get('operations')
        if not isinstance(operations,list) or any(not isinstance(op,str) or not op.strip() for op in operations) or len(set(operations))!=len(operations):
            raise ValueError('tool operations must be a unique explicit list, not a string')
    methods=inventory.get('method_bindings',[])
    if not isinstance(methods,list) or any(not isinstance(m,dict) for m in methods):
        raise ValueError('method bindings must be a list of objects')
    req_ids=[];results=[]
    for requirement in requirements:
        if not isinstance(requirement,dict):
            raise ValueError('capability requirement must be object')
        rid=ident(requirement.get('requirement_id'))
        if rid in req_ids:
            raise ValueError('duplicate requirement identity')
        req_ids.append(rid)
        operation=ident(requirement.get('operation'))
        tool_id=ident(requirement.get('tool_id'))
        external=requirement.get('external_effect')
        if type(external) is not bool:
            raise ValueError('external_effect must be explicit bool')
        operation_id=ident(requirement.get('operation_id'))
        fingerprint=ident(requirement.get('input_fingerprint'))
        method_name=requirement.get('skill_name')
        method_version=requirement.get('skill_version')
        if method_name is not None:
            ident(method_name);ident(method_version)
        tool=tool_map.get(tool_id)
        status='ready_for_attempt';reasons=[]
        receipt=requirement.get('receipt')
        if receipt is not None:
            if not isinstance(receipt,dict) or receipt.get('operation_id')!=operation_id:
                raise ValueError('receipt must match exact operation identity')
            state=receipt.get('status')
            if receipt.get('input_fingerprint')!=fingerprint:
                status='needs_receipt_reconciliation';reasons.append('operation_identity_reused_for_different_or_unconfirmed_input')
            elif state=='unknown':
                status='unknown_receipt_do_not_retry';reasons.append('check_original_operation_before_replay')
            elif state=='confirmed_success':
                if not isinstance(receipt.get('receipt_ref'),str) or not receipt['receipt_ref'].strip() or receipt.get('scope')!=task_scope:
                    status='needs_receipt_reconciliation';reasons.append('success_claim_lacks_matching_host_receipt')
                else:
                    status='already_receipted';reasons.append('reuse_exact_operation_receipt_no_reexecution')
            elif state=='confirmed_failure':
                status='known_failure_retry_policy_needed';reasons.append('failure_does_not_authorize_unbounded_retry')
            else:
                raise ValueError('receipt status must be unknown/confirmed_success/confirmed_failure')
        if status=='ready_for_attempt':
            if type(inventory.get('context_revision')) is not int or inventory.get('context_revision')!=current or not isinstance(inventory.get('inventory_ref'),str) or not inventory['inventory_ref'].strip():
                status='needs_current_inventory';reasons.append('model_statement_is_not_host_inventory')
            elif method_name is not None and not any(m.get('skill_name')==method_name and m.get('skill_version')==method_version and m.get('active') is True and m.get('scope')==task_scope for m in methods):
                status='method_binding_unconfirmed';reasons.append('requested_method_version_and_scope_not_confirmed')
            elif tool is None:
                status='missing_tool';reasons.append('skill_text_does_not_create_tool')
            elif tool.get('available') is not True or tool.get('compatible') is not True:
                status='tool_not_ready';reasons.append('availability_and_compatibility_not_both_confirmed')
            elif operation not in tool.get('operations',[]):
                status='unsupported_operation';reasons.append('tool_present_but_operation_not_supported')
            elif tool.get('dependencies_ready') is not True:
                status='dependency_unconfirmed';reasons.append('dependencies_require_actual_confirmation')
            elif external:
                grant=requirement.get('authorization')
                if not isinstance(grant,dict) or grant.get('status')!='granted' or type(grant.get('context_revision')) is not int or grant.get('context_revision')!=current or grant.get('scope')!=task_scope or grant.get('operation')!=operation or grant.get('tool_id')!=tool_id or not isinstance(grant.get('grant_ref'),str) or not grant['grant_ref'].strip():
                    status='needs_current_authorization';reasons.append('existing_scope_and_current_grant_not_confirmed')
        results.append({'requirement_id':rid,'tool_id':tool_id,'operation':operation,
                        'operation_id':operation_id,'status':status,'reasons':reasons,
                        'run_receipt_observed':status=='already_receipted',
                        'real_world_effect_verified_by_this_checker':False})
    gaps=[r for r in results if r['status'] not in {'ready_for_attempt','already_receipted'}]
    return {'skill_name':'poju-verify-tool-capabilities','schema_version':'1.0',
            'issues':[{'requirement_id':r['requirement_id'],'code':r['status']} for r in gaps],
            'unresolved':[r['requirement_id'] for r in gaps], 'proposed_updates':[],
            'next_actions':[{'type':'resolve_capability_or_receipt','requirement_id':r['requirement_id']} for r in gaps],
            'scope':task_scope,'context_revision':current,'capabilities':results,
            'ready_for_attempt_count':sum(r['status']=='ready_for_attempt' for r in results),
            'dispatch_return':{'to':'coordinator','mode':'attempt_or_reuse' if all(r['status'] in {'ready_for_attempt','already_receipted'} for r in results) else 'resolve_capability_or_receipt_gap'},
            'execution_performed':False,'authorization_issued':False,
            'validation_layer':'deterministic_declaration_check_not_host_or_effect_certification'}


if __name__=='__main__':
    try:
        print(json.dumps(assess(json.load(sys.stdin)),ensure_ascii=False,indent=2))
    except (ValueError,KeyError,TypeError) as error:
        print(json.dumps({'error':str(error),'execution_performed':False,'authorization_issued':False},ensure_ascii=False))
        raise SystemExit(2)
