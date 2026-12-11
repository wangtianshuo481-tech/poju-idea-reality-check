"""Audit a declared corpus batch. No acquisition, model call or factual certification."""
import json
import sys

STAGES=('discovered','material_acquired','events_extracted','episode_reconstructed','claims_checked','coded','reviewed')
STATES={'queued','running','blocked','failed','paused','completed','cancelled'}
EXTRA={'material_acquired':('read_scope',),'episode_reconstructed':('episode_id','boundary'),
       'claims_checked':('checked_claim_ids',),'coded':('metric_version','unit'),
       'reviewed':('review_run_id',)}


def positive_int(value):
    return type(value) is int and value>0


def audit(batch):
    if not isinstance(batch,dict):
        raise ValueError('batch object required')
    issues=[]
    unresolved=[]
    if not isinstance(batch.get('batch_id'),str) or not batch['batch_id'].strip():
        issues.append('batch_identity_required')
    if not positive_int(batch.get('scope_version')):
        issues.append('positive_scope_version_required')
    target=batch.get('target_milestone')
    if target not in STAGES:
        issues.append('target_milestone_required')
    jobs=batch.get('jobs')
    if not isinstance(jobs,list):
        raise ValueError('jobs must be a list')
    ids=set()
    work_keys=set()
    people={s:set() for s in STAGES}
    work_counts={s:0 for s in STAGES}
    artifacts={s:set() for s in STAGES}
    source_refs={s:set() for s in STAGES}
    valid_receipts=[]
    next_actions=[]
    states={s:0 for s in STATES}
    for j in jobs:
        if not isinstance(j,dict):
            issues.append('job_object_required')
            continue
        jid=j.get('job_id')
        if not isinstance(jid,str) or not jid.strip():
            issues.append('job_identity_required')
            continue
        if jid in ids:
            issues.append('duplicate_job_id:'+jid)
            continue
        ids.add(jid)
        person,process=j.get('person_id'),j.get('process_id')
        if not isinstance(person,str) or not person.strip() or not isinstance(process,str) or not process.strip():
            issues.append('person_and_process_required:'+jid)
            continue
        if j.get('scope_version')!=batch.get('scope_version') or not positive_int(j.get('scope_version')):
            issues.append('stale_or_invalid_scope:'+jid)
            continue
        key=(person,process,j.get('scope_version'))
        if key in work_keys:
            issues.append('duplicate_person_process_work:'+jid)
            continue
        work_keys.add(key)
        state=j.get('state')
        if not isinstance(state,str) or state not in STATES:
            issues.append('invalid_job_state:'+jid)
            continue
        states[state]+=1
        milestones=j.get('milestones',{})
        if not isinstance(milestones,dict):
            issues.append('milestone_object_required:'+jid)
            continue
        if set(milestones)-set(STAGES):
            issues.append('unknown_milestone:'+jid)
        completed=[]
        receipt_ids=set()
        previous_complete=True
        for stage in STAGES:
            r=milestones.get(stage)
            if r is None:
                previous_complete=False
                continue
            if not isinstance(r,dict) or not isinstance(r.get('status'),str) or r.get('status') not in {'pending','partial','completed','blocked','failed'}:
                issues.append('invalid_milestone_record:'+jid+':'+stage)
                previous_complete=False
                continue
            if r['status']!='completed':
                previous_complete=False
                continue
            invalid=[]
            if not previous_complete:
                invalid.append('missing_predecessor_receipt')
            if not isinstance(r.get('receipt_id'),str) or not r['receipt_id'].strip():
                invalid.append('receipt_identity_required')
            elif r['receipt_id'] in receipt_ids:
                invalid.append('receipt_reused_for_different_milestone')
            else:
                receipt_ids.add(r['receipt_id'])
            for field in ('artifact_refs','source_refs'):
                if not isinstance(r.get(field),list) or not r[field] or any(not isinstance(x,str) or not x.strip() for x in r[field]):
                    invalid.append(field+'_required')
            for field in EXTRA.get(stage,()):
                if not r.get(field):
                    invalid.append(field+'_required')
            if stage=='material_acquired':
                if not isinstance(r.get('read_scope'),str) or not r['read_scope'].strip():
                    invalid.append('text_read_scope_required')
                elif r['read_scope'] in {'metadata','index','unread','inaccessible'}:
                    invalid.append('no_process_material_declared')
            if invalid:
                issues.extend(jid+':'+stage+':'+x for x in invalid)
                previous_complete=False
                continue
            completed.append(stage)
            work_counts[stage]+=1
            people[stage].add(person)
            artifacts[stage].update(r['artifact_refs'])
            source_refs[stage].update(r['source_refs'])
            valid_receipts.append({'job_id':jid,'milestone':stage,'receipt_id':r['receipt_id']})
        if state=='completed' and target not in completed:
            issues.append('job_complete_without_target_receipt:'+jid)
            required_stages=STAGES[:STAGES.index(target)+1] if target in STAGES else ()
            gaps=[stage for stage in required_stages if stage not in completed]
            next_actions.append({
                'job_id':jid,
                'mode':'review_completion_and_resolve_receipt_gap' if gaps else 'repair_batch_target',
                'requires_host_review':True,
                'declared_state':state,
                'target_milestone':target,
                'next_milestone':gaps[0] if gaps else None,
                'preserve_completed_milestones':list(completed),
                'missing_required_milestones':gaps,
                'completion_label_review':'verify existing artifacts first; only propose a versioned state correction if target work is not actually complete',
                'receipt_action':'verify_existing_or_obtain_missing_required_receipts',
            })
        if state in {'blocked','failed','paused'}:
            unresolved.append({'job_id':jid,'state':state,'reason':j.get('reason') or 'reason_not_recorded'})
        if state not in {'cancelled','paused','completed'}:
            next_stage=next((s for s in STAGES if s not in completed),None)
            if next_stage:
                next_actions.append({'job_id':jid,'next_milestone':next_stage,
                                     'mode':'resume_after_resolving_blocker' if state in {'failed','blocked'} else 'prepare_or_continue'})
    return {'schema_version':1,'skill_name':'poju-build-stage-corpus','batch_id':batch.get('batch_id'),
            'issues':issues,'unresolved':unresolved,'structural_checks_passed':not issues,
            'declared_unique_jobs':len(ids),'declared_job_states':states,
            'completed_work_counts':work_counts,'distinct_people_by_milestone':{s:len(v) for s,v in people.items()},
            'unique_artifact_refs_by_milestone':{s:len(v) for s,v in artifacts.items()},
            'unique_source_refs_by_milestone':{s:len(v) for s,v in source_refs.items()},
            'validated_receipt_shapes':valid_receipts,'next_actions':next_actions,
            'proposed_updates':[],'evidence_refs':[],
            'return_to_coordinator':bool(issues or unresolved),'factual_execution_certified':False,
            'scope':'declared ledger and receipt structure only; no source reading, life analysis or host authorization'}


if __name__=='__main__':
    if sys.argv[1:]==['--help']:
        print(json.dumps({'usage': 'python3 audit_batch.py < request.json', 'required_top_level_fields': ['batch_id', 'scope_version', 'target_milestone', 'jobs'], 'scope': 'explicit inputs only; no external access or authority'},ensure_ascii=False,indent=2))
        raise SystemExit(0)
    try:
        if sys.argv[1:]:
            raise ValueError('only --help or JSON on stdin is supported')
        print(json.dumps(audit(json.load(sys.stdin)),ensure_ascii=False,indent=2))
    except (TypeError,ValueError,KeyError) as exc:
        print(json.dumps({'error':str(exc),'factual_execution_certified':False},ensure_ascii=False))
        raise SystemExit(2)
