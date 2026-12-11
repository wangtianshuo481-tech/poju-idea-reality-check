"""Read-only checks of explicit proposal data, never semantic or permission certification.

Usage: python action_precision.py load|cash|followup|revision|disclosure|timeline|evaluation
JSON request on stdin; JSON result on stdout. No network, scheduling or state writes.
"""
from __future__ import annotations
import datetime as dt
import hashlib
import json
import math
import sys

def number(value, name, *, optional=False):
    if value is None and optional:return None
    if isinstance(value,bool) or not isinstance(value,(int,float)) or not math.isfinite(value) or value<0:
        raise ValueError(name+' must be finite nonnegative number'+(' or null' if optional else ''))
    return value

def integer(value,name):
    if type(value) is not int or value<0:raise ValueError(name+' must be nonnegative integer')
    return value

def timestamp(value,name,*,optional=False):
    if value is None and optional:return None
    if not isinstance(value,str):raise ValueError(name+' must be an aware ISO timestamp')
    try:parsed=dt.datetime.fromisoformat(value.replace('Z','+00:00'))
    except ValueError as e:raise ValueError(name+' must be an aware ISO timestamp') from e
    if parsed.tzinfo is None:raise ValueError(name+' requires timezone')
    return parsed

def result(issues,**extra):
    return dict(status='needs_revision' if issues else 'structurally_consistent',issues=issues,
                semantic_review_required=True,external_action_performed=False,**extra)

def audit_load(data):
    """Budget already means time free after existing fixed commitments; no double subtraction."""
    window=data.get('window')
    if not isinstance(window,str) or not window.strip():raise ValueError('explicit common time window required')
    budget=number(data.get('available_minutes'),'available_minutes',optional=True)
    admin=number(data.get('administration_minutes'),'administration_minutes',optional=True)
    actions=data.get('actions')
    if not isinstance(actions,list):raise ValueError('actions list required')
    issues=[];seen=set();minimum=0;maximum=0;unknown=[];selected=[]
    for action in actions:
        aid=action.get('id');kind=action.get('kind','chosen')
        if not isinstance(aid,str) or not aid.strip():raise ValueError('explicit action id required')
        if aid in seen:
            issues.append({'type':'duplicate_action','id':aid})
            continue
        seen.add(aid)
        if kind not in {'chosen','alternative'}:raise ValueError('kind must be chosen or alternative')
        if kind=='alternative':continue
        if action.get('window')!=window:raise ValueError('selected actions must share budget window')
        count=integer(action.get('occurrences',1),'occurrences')
        low=number(action.get('minutes_min'),'minutes_min',optional=True)
        high=number(action.get('minutes_max'),'minutes_max',optional=True)
        if low is not None and high is not None and high<low:raise ValueError('max below min')
        selected.append(aid)
        if count==0:continue
        if low is None or high is None:unknown.append(aid)
        minimum+=(low or 0)*count
        if high is not None:maximum+=high*count
    if admin is None:unknown.append('administration_minutes')
    else:minimum+=admin;maximum+=admin
    upper=None if unknown else maximum
    if budget is None:state='unknown_capacity'
    elif minimum>budget:state='exceeds_known_capacity';issues.append({'type':state,'minimum_minutes':minimum,'available_minutes':budget})
    elif upper is None:state='uncertain_effort'
    elif upper>budget:state='at_risk_of_overload';issues.append({'type':state,'maximum_minutes':upper,'available_minutes':budget})
    else:state='within_stated_capacity'
    return result(issues,capacity_state=state,minimum_minutes=minimum,maximum_minutes=upper,
                  available_minutes=budget,unknown_effort=unknown,selected_ids=selected,
                  interpretation='Unknown lower bounds contribute no known minimum, never proof of zero effort. Alternatives are not selected commitments.')

def audit_followup(data):
    now=timestamp(data.get('now'),'now');review=timestamp(data.get('review_at'),'review_at',optional=True)
    due=timestamp(data.get('hard_due_at'),'hard_due_at',optional=True)
    raw_attempts=data.get('contact_attempts')
    attempts=integer(raw_attempts,'contact_attempts') if raw_attempts is not None else None
    cap=data.get('max_contact_attempts');cap=integer(cap,'max_contact_attempts') if cap is not None else None
    observed=data.get('observation','unknown')
    if observed not in {'unknown','no_response','acknowledged','accepted','rejected','execution_unknown','completed'}:raise ValueError('unknown observation')
    paused=data.get('paused',False)
    if type(paused) is not bool:raise ValueError('paused requires boolean')
    issues=[]
    if attempts is None:issues.append({'type':'contact_attempts_unknown'})
    if due and review and review>due:issues.append({'type':'review_after_hard_deadline'})
    if paused:decision='stay_paused'
    elif observed=='execution_unknown':decision='reconcile_existing_effect_only'
    elif observed in {'rejected','completed'}:decision='review_known_result'
    elif due and now>=due:decision='deadline_reached_review_current_options'
    elif attempts is None and observed in {'no_response','unknown','acknowledged'}:decision='reconcile_contact_history_before_further_contact'
    elif observed=='no_response' and cap is not None and attempts>=cap:decision='contact_budget_exhausted_choose_alternative_or_pause'
    elif review is None:decision='propose_explicit_review_boundary'
    elif now<review:decision='wait_until_review_or_new_evidence'
    else:decision='review_now_without_assuming_contact_permission'
    if observed=='no_response' and cap is None:issues.append({'type':'unbounded_followup_budget'})
    return result(issues,decision=decision,observation=observed,contact_attempts=attempts,
                  silence_interpretation='unknown response, not rejection or failure',
                  schedule_created=False,contact_authorized=False)

def audit_cash(data):
    """Known obligations versus current declared cash only, never a financial forecast."""
    currency=data.get('currency');window=data.get('window')
    if not isinstance(currency,str) or not currency.strip() or not isinstance(window,str) or not window.strip():raise ValueError('currency and window required')
    available=number(data.get('available_cash'),'available_cash',optional=True)
    items=data.get('expenses')
    if not isinstance(items,list):raise ValueError('expenses required')
    essential=0;optional=0;unknown=[];seen=set()
    for item in items:
        if not isinstance(item.get('id'),str) or not item['id'].strip():raise ValueError('expense id required')
        if item['id'] in seen:raise ValueError('duplicate expense id')
        seen.add(item['id'])
        if item.get('currency')!=currency or item.get('window')!=window:raise ValueError('common currency/window required; no implicit conversion')
        if type(item.get('essential')) is not bool:raise ValueError('essential requires bool')
        amount=number(item.get('amount'),'amount',optional=True)
        if amount is None:unknown.append(item['id']);continue
        if item['essential']:essential+=amount
        else:optional+=amount
    gap=None if available is None else max(0,essential-available);issues=[]
    if gap:issues.append({'type':'known_essential_cash_gap','minimum_gap':gap})
    return result(issues,available_cash=available,known_essential_expenses=essential,
                  known_optional_expenses=optional,unknown_expenses=unknown,
                  minimum_known_essential_gap=gap,commitment_affordability_certified=False,
                  future_inflows_counted_as_current_cash=False,
                  notice='Expected invoices, contracts and promised transfers are not current disposable cash. Amounts are caller reports, not bank verification; this is a bounded planning check, not financial advice.')

def audit_revision(data):
    prior=data.get('prior');changes=data.get('changes')
    if not isinstance(prior,list) or not isinstance(changes,list):raise ValueError('prior and changes lists required')
    by={}
    for item in prior:
        if not isinstance(item.get('id'),str) or not isinstance(item.get('text'),str):raise ValueError('prior id/text required')
        if item['id'] in by:raise ValueError('duplicate prior id')
        by[item['id']]=item['text']
    issues=[]
    for change in changes:
        aid=change.get('prior_id');kind=change.get('kind')
        if kind not in {'retain','revise','withdraw'}:raise ValueError('known change kind required')
        if aid not in by:issues.append({'type':'unknown_prior_reference','prior_id':aid});continue
        text=by[aid];digest=hashlib.sha256(text.encode()).hexdigest()
        if change.get('prior_sha256')!=digest:issues.append({'type':'prior_bytes_not_bound','prior_id':aid})
        if kind!='retain':
            quote=change.get('quote')
            if not isinstance(quote,str) or not quote.strip() or quote not in text:issues.append({'type':'withdrawal_or_revision_has_no_exact_prior_quote','prior_id':aid})
            if not isinstance(change.get('reason'),str) or not change['reason'].strip():issues.append({'type':'change_reason_missing','prior_id':aid})
    return result(issues,history_mutated=False,notice='Exact quote matching does not prove the paraphrase preserves its conditions; host semantic review is still required.')

def audit_disclosure(data):
    fields=data.get('fields')
    if not isinstance(fields,list):raise ValueError('fields list required')
    issues=[];omit=[];candidate=[]
    for item in fields:
        if type(item.get('sensitive')) is not bool:raise ValueError('sensitive requires boolean')
        if not isinstance(item.get('name'),str) or not item['name'].strip():raise ValueError('field name required')
        basis=item.get('necessity')
        if basis not in {'explicit_user_choice','verified_recipient_requirement','optional','unknown'}:raise ValueError('explicit necessity class required')
        if item['sensitive'] and basis in {'optional','unknown'}:
            omit.append(item['name']);issues.append({'type':'sensitive_field_not_necessary','name':item['name']})
        else:candidate.append(item['name'])
    return result(issues,omit_from_initial_draft=omit,candidate_fields=candidate,
                  privacy_authorization_certified=False,notice='A requirement label is caller-supplied, not legal verification or permission to send.')

def audit_timeline(data):
    items=data.get('events')
    if not isinstance(items,list):raise ValueError('events required')
    issues=[]
    for item in items:
        if item.get('source_status') in {'retracted','conflicting_publication'}:
            issues.append({'type':'source_not_eligible_as_unqualified_support','id':item.get('id')})
        expected=item.get('expected_date_kind');provided=item.get('provided_date_kind')
        if not isinstance(expected,str) or not expected.strip() or not isinstance(provided,str) or not provided.strip():
            issues.append({'type':'event_date_semantics_unknown','id':item.get('id')})
        elif expected!=provided:
            issues.append({'type':'event_date_semantics_mismatch','id':item.get('id')})
        year=item.get('year');cutoff=item.get('cutoff_year')
        for value in [year,cutoff]:
            if value is not None and type(value) is not int:raise ValueError('year/cutoff must be int or null')
        if year is None:issues.append({'type':'event_year_unknown','id':item.get('id')})
        if cutoff is None:issues.append({'type':'cutoff_unknown','id':item.get('id')})
        if year is not None and cutoff is not None and year>cutoff:
            issues.append({'type':'after_cutoff','id':item.get('id')})
    return result(issues,notice='Semantic labels and dates are declared input; script cannot verify historical truth, primary publication or retrieval completeness.')

def audit_evaluation(data):
    scores=data.get('scores')
    if not isinstance(scores,list) or not scores:raise ValueError('nonempty scores required')
    maximum=number(data.get('maximum'),'maximum')
    if maximum==0:raise ValueError('positive maximum required')
    for score in scores:
        number(score,'score')
        if score>maximum:raise ValueError('score exceeds maximum')
    warning=number(data.get('ceiling_warning_fraction',0.8),'ceiling_warning_fraction')
    if warning>1:raise ValueError('fraction exceeds1')
    fraction=sum(x==maximum for x in scores)/len(scores);issues=[]
    if fraction>=warning:issues.append({'type':'ceiling_warning','fraction':fraction})
    return result(issues,maximum_fraction=fraction,threshold_use='configurable engineering warning, not a validated psychometric cutoff',
                  observed_counterfactual_outcomes=False,performance_advantage_certified=False)

OPERATIONS={'load':audit_load,'cash':audit_cash,'followup':audit_followup,'revision':audit_revision,
            'disclosure':audit_disclosure,'timeline':audit_timeline,'evaluation':audit_evaluation}
if __name__=='__main__':
    if len(sys.argv)!=2 or sys.argv[1] not in OPERATIONS:raise SystemExit('Choose '+','.join(OPERATIONS))
    print(json.dumps(OPERATIONS[sys.argv[1]](json.load(sys.stdin)),ensure_ascii=False,indent=2))
