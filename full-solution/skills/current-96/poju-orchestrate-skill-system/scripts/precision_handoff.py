"""Project-authored checks before reference-host adoption; no network or permission grants.

Model content supplies action_precision checks. Only the authenticated host supplies
required_checks and fixed input fields; model self-certification is never consumed.
"""
import hashlib
import json
from action_precision import OPERATIONS

SCHEMA = 'poju.action-precision.v1'

def canonical(value):
    return json.dumps(value,ensure_ascii=False,sort_keys=True,separators=(',',':'),allow_nan=False)

def normalize_requirements(value):
    if value is None:return {'required_checks':{}}
    if not isinstance(value,dict) or set(value)-{'required_checks'}:raise ValueError('host precision requirements must contain only required_checks')
    required=value.get('required_checks')
    if not isinstance(required,dict) or len(required)>len(OPERATIONS):raise ValueError('bounded required_checks object required')
    for operation,pins in required.items():
        if operation not in OPERATIONS or not isinstance(pins,dict):raise ValueError('known operation and fixed input fields required')
    return json.loads(canonical({'required_checks':required}))

def evaluate_precision(content,requirements=None):
    requirements=normalize_requirements(requirements)
    required=requirements['required_checks'];issues=[];checked={}
    out={'requirements_sha256':hashlib.sha256(canonical(requirements).encode()).hexdigest(),
         'semantic_review_required':True,'external_action_authorized':False,
         'real_world_effect_certified':False,'checks':checked,'issues':issues}
    payload=content.get('action_precision') if isinstance(content,dict) else None
    if payload is None:
        if required:issues.extend({'type':'required_check_missing','operation':op} for op in required)
        out.update(status='required_checks_missing' if required else 'not_provided',
                   blocks_auto_adoption=bool(required),checked_operation_count=0)
        return out
    if not isinstance(payload,dict) or set(payload)!={'schema_version','checks'} or payload.get('schema_version')!=SCHEMA or not isinstance(payload.get('checks'),dict):
        issues.append({'type':'invalid_precision_payload'})
        out.update(status='invalid',blocks_auto_adoption=True,checked_operation_count=0);return out
    checks=payload['checks']
    if len(checks)>len(OPERATIONS):
        issues.append({'type':'check_budget_exceeded'})
        out.update(status='invalid',blocks_auto_adoption=True,checked_operation_count=0);return out
    if not checks and not required:
        out.update(status='not_provided',blocks_auto_adoption=False,checked_operation_count=0)
        return out
    for operation in required:
        if operation not in checks:issues.append({'type':'required_check_missing','operation':operation})
    for operation,data in checks.items():
        if operation not in OPERATIONS or not isinstance(data,dict):
            issues.append({'type':'unknown_operation_or_invalid_input','operation':operation});continue
        try:
            mismatches=[key for key,value in required.get(operation,{}).items()
                        if key not in data or canonical(data[key])!=canonical(value)]
            if mismatches:
                issues.append({'type':'host_input_binding_mismatch','operation':operation,'fields':mismatches});continue
            result=OPERATIONS[operation](data)
            if operation=='followup':
                proposed=data.get('proposed_new_contacts')
                if proposed is None and operation in required:
                    issues.append({'type':'proposed_contact_count_missing','operation':operation})
                elif proposed is not None:
                    if type(proposed) is not int or proposed<0:raise ValueError('explicit proposed contact count required')
                    attempts=data.get('contact_attempts');cap=data.get('max_contact_attempts')
                    if proposed and (attempts is None or cap is None):
                        issues.append({'type':'proposed_contact_budget_unknown','operation':operation})
                    elif proposed and attempts+proposed>cap:
                        issues.append({'type':'proposed_contacts_exceed_cap','operation':operation})
            checked[operation]=result
            issues.extend({'type':'check_issue','operation':operation,'detail':entry} for entry in result['issues'])
        except (ValueError,TypeError,KeyError,AttributeError):
            issues.append({'type':'invalid_check_input','operation':operation})
    out.update(status='checked_with_issues' if issues else 'checked_consistent',
               blocks_auto_adoption=bool(issues),checked_operation_count=len(checked))
    return out
