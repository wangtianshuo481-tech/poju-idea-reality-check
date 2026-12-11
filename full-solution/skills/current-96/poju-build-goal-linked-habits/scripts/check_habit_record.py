"""Validate explicit goal-linked plans and summarize distinct opportunities, without writing user state."""
from datetime import datetime
import json
import sys

SCHEMA='poju.goal-habit.v1'
KINDS={'repeated_behavior','one_off_action','skill_practice','structural_change','uncertain'}
BOTTLENECKS={'follow_through','capability','capacity','external_condition','uncertain'}
STATUSES={'candidate','trial','maintain','paused','retired'}
EVENTS={'completed','partial','missed','no_opportunity','paused','unknown'}

def nonempty(v):return isinstance(v,str) and bool(v.strip())

def summarize(events):
    issues=[];seen={};opportunities={}
    counts={k:0 for k in sorted(EVENTS)}
    if not isinstance(events,list):return counts,['events_list_required']
    for event in events:
        if not isinstance(event,dict):issues.append('event_object_required');continue
        eid,oid=event.get('event_id'),event.get('opportunity_id')
        if not nonempty(eid) or not nonempty(oid):issues.append('event_and_opportunity_identity_required');continue
        if eid in seen:
            if seen[eid]!=event:issues.append('duplicate_event_conflict')
            continue
        seen[eid]=event
        if oid in opportunities:
            issues.append('opportunity_conflict_requires_host_reconciliation');continue
        opportunities[oid]=event
        status=event.get('status')
        if status not in EVENTS:issues.append('explicit_observation_status_required');continue
        occurred=event.get('opportunity_occurred')
        if occurred is not None and type(occurred) is not bool:
            issues.append('opportunity_flag_must_be_boolean_or_null');continue
        if status in {'completed','partial','missed'} and occurred is not True:
            issues.append('observed_action_requires_known_opportunity');continue
        if status=='no_opportunity' and occurred is not False:
            issues.append('no_opportunity_requires_false');continue
        if status=='unknown' and occurred is not None:
            issues.append('unknown_opportunity_requires_null');continue
        source=event.get('basis')
        if source not in {'user_report','verified_receipt','unknown'}:
            issues.append('observation_basis_required');continue
        if status!='unknown' and (source=='unknown' or not nonempty(event.get('source_ref'))):
            issues.append('known_observation_source_required');continue
        try:
            dt=datetime.fromisoformat(event.get('observed_at','').replace('Z','+00:00'))
            if dt.tzinfo is None:raise ValueError('timezone required')
        except (ValueError,TypeError,AttributeError):
            issues.append('observation_time_with_timezone_required');continue
        counts[status]+=1
    return counts,sorted(set(issues))

def check(record):
    issues=[]
    if not isinstance(record,dict):return {'status':'needs_revision','issues':['record_object_required']}
    if record.get('schema_version')!=SCHEMA:issues.append('unknown_habit_schema')
    for key in ['goal_ref','behavior_id']:
        if not nonempty(record.get(key)):issues.append('missing_'+key)
    if type(record.get('goal_version')) is not int or record['goal_version']<1:issues.append('positive_goal_version_required')
    if type(record.get('user_chosen')) is not bool:issues.append('user_choice_must_be_boolean')
    kind,bottleneck,state=record.get('behavior_kind'),record.get('bottleneck'),record.get('lifecycle')
    if kind not in KINDS:issues.append('behavior_kind_required')
    if bottleneck not in BOTTLENECKS:issues.append('bottleneck_required')
    if state not in STATUSES:issues.append('lifecycle_required')
    next_method={'one_off_action':'poju-deliver-next-step','skill_practice':'poju-build-learning-loop',
                 'structural_change':'poju-design-breakthrough-moves','uncertain':'poju-diagnose-bottleneck'}.get(kind)
    if kind=='repeated_behavior':
        next_method={'capability':'poju-build-learning-loop','capacity':'poju-restore-action-capacity',
                     'external_condition':'poju-design-breakthrough-moves','uncertain':'poju-diagnose-bottleneck',
                     'follow_through':'poju-set-action-triggers'}.get(bottleneck)
        if bottleneck=='follow_through' and state not in {'paused','retired'}:
            for key in ['behavior','useful_change','cue','small_version','normal_version','fallback','review_condition']:
                if not nonempty(record.get(key)):issues.append('missing_'+key)
    if state in {'paused','retired'} or record.get('user_chosen') is False:next_method=None
    counts,event_issues=summarize(record.get('events',[]));issues.extend(event_issues)
    known=sum(counts[k] for k in ['completed','partial','missed'])
    return {'schema_version':'poju.goal-habit-check.v1',
            'status':'needs_revision' if issues else 'paused_or_retired' if state in {'paused','retired'} else
                     'candidate_not_adopted' if record.get('user_chosen') is False else 'ready_for_host_review',
            'issues':sorted(set(issues)),'conditional_next_method':next_method,
            'opportunity_summary':None if event_issues else {'counts':counts,'known_action_opportunities':known,
              'completed_among_known':{'numerator':counts['completed'],'denominator':known}},
            'automaticity':'not_inferred_from_counts','goal_achieved':'not_inferred_from_counts',
            'state_committed':False,'real_occurrence_authenticated':False,
            'scope':'explicit record checks and summary only; host reconciles identity, revisions and observation truth'}

if __name__=='__main__':
    try:result=check(json.load(sys.stdin))
    except (ValueError,TypeError) as exc:result={'status':'needs_revision','issues':['invalid_json:'+str(exc)]}
    print(json.dumps(result,ensure_ascii=False,indent=2))
    raise SystemExit(1 if result['status']=='needs_revision' else 0)
