"""Check a declared application; never manufacture missing conditions or effects."""
import json,sys
from pathlib import Path

def check(data):
    required=['formula_id','source_claim_refs','source_read_level','trigger','required_conditions',
              'actions','artifact_template','observations','branches','stop_conditions']
    issues=[{'code':'missing_field','field':k} for k in required if k not in data]
    if issues:return dict(status='invalid_contract',issues=issues,semantic_validation=False)
    conditions=data['required_conditions'];branches=data['branches'];operation=data.get('operation','compile_new')
    if operation not in ['compile_new','apply_existing']:
        issues.append(dict(code='unknown_operation'))
    for c in conditions:
        if not c.get('id'):
            issues.append(dict(code='condition_id_missing'))
        if c.get('state') not in ['met','not_met','unknown','not_applicable']:
            issues.append(dict(code='invalid_condition_state',condition=c.get('id')))
    if not all(branches.get(k) for k in ['supportive','adverse','unknown']):
        issues.append(dict(code='missing_feedback_branch'))
    source_limitations=[]
    if not data['source_claim_refs'] or data['source_read_level'] not in ['passage','full_document','cross_checked']:
        source_limitations.append(dict(code='historical_source_not_newly_verified'))
    if operation=='apply_existing':
        catalogue=json.loads((Path(__file__).resolve().parents[1]/'references/formulas.json').read_text())
        if data['formula_id'] not in {f['id'] for f in catalogue['formulas']}:
            issues.append(dict(code='existing_formula_not_found'))
        if not data.get('current_task_evidence_refs'):
            issues.append(dict(code='current_task_evidence_missing'))
    for k in ['actions','artifact_template','observations','stop_conditions']:
        if not data[k]:issues.append(dict(code='empty_required_content',field=k))
    if data.get('guaranteed_effect') or data.get('success_probability') is not None:
        issues.append(dict(code='unsupported_guarantee_or_probability'))
    unknown=[c.get('id') for c in conditions if c.get('state')=='unknown']
    unmet=[c.get('id') for c in conditions if c.get('state')=='not_met']
    status='invalid_contract' if issues else ('needs_source_reading_for_new_formula' if operation=='compile_new' and source_limitations else
           'blocked_by_unmet_conditions' if unmet else
           'prepare_discriminating_questions' if unknown else 'ready_for_authorized_small_test')
    return dict(formula_id=data['formula_id'],status=status,issues=issues,
       operation=operation,source_limitations=source_limitations,
       unknown_conditions=unknown,unmet_conditions=unmet,artifact_template=data['artifact_template'],
       next_branch=branches.get('adverse') if unmet else branches.get('unknown') if unknown else branches.get('supportive'),
       independent_preparation_branch=branches.get('unknown') if unknown and unmet else None,
       execution_status='not_executed_by_this_check',effect_status='not_measured',semantic_validation=False)

if __name__=='__main__':
    print(json.dumps(check(json.load(sys.stdin)),ensure_ascii=False,indent=2))
