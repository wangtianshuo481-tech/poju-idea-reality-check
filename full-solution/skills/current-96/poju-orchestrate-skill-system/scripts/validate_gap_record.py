"""Read-only proposal checks, not authentication or outcome proof.

Canonical resolution values: unknown/pending/got_help/no_capacity/not_eligible/
could_not_contact/referred_elsewhere/could_not_get_help/no_longer_interested.
Only real_work/real_observation/real_small_delivery/job_shadowing/
practitioner_conversation can support a real-experience claim, with observations.
Known Chinese labels are normalized; unrecognized states are not inferred.
"""
import argparse,json,sys

GAPS={'C01','C02',*[f'B{i:02d}' for i in range(1,9)],*[f'D{i:02d}' for i in range(1,5)]}
def check(payload):
    issues=[]
    if not isinstance(payload,dict):
        return {'valid':False,'issues':['payload_must_be_object'],'layer':'structural_proposal_check'}
    gap=payload.get('gap_id');r=payload.get('record')
    if not isinstance(gap,str) or gap not in GAPS:issues.append('unknown_gap')
    if not isinstance(r,dict):issues.append('record_must_be_object');r={}
    r=dict(r)
    aliases={'resolution':{'无容量':'no_capacity','没有名额':'no_capacity','不合资格':'not_eligible','联系不上':'could_not_contact','转往别处':'referred_elsewhere','得到帮助':'got_help','无法得到帮助':'could_not_get_help','不再需要':'no_longer_interested','未知':'unknown'},
             'execution_state':{'已成功':'confirmed_success','成功':'confirmed_success','结果未知':'unknown_external_result','未开始':'not_started','进行中':'in_flight','已失败':'confirmed_failure'},
             'evidence_layer':{'历史回放':'historical_replay','模型模拟':'model_simulation','合成轨迹':'synthetic_trace','任务质量':'task_quality'}}
    for field,known in aliases.items():
        if isinstance(r.get(field),str):r[field]=known.get(r[field],r[field])
    for k in ['real_experience_claim','closed_loop','got_help','need_met','independent_improvement','claims_causal_life_gain','availability','delivered']:
        if k in r and r[k] is not None and type(r[k]) is not bool:issues.append('explicit_boolean_required:'+k)
    for k in ['resolution','submission_state','execution_state','next_action','reservation_state','evidence_layer','design','study_state']:
        if k in r and r[k] is not None and not isinstance(r[k],str):issues.append('string_state_required:'+k)
    if gap=='C02':
        trial=r.get('trial') or {}
        if not isinstance(trial,dict):issues.append('trial_must_be_object');trial={}
        trial=dict(trial)
        kinds={'模拟':'simulation','视频':'video','AI扮演':'ai_roleplay','真实工作':'real_work','真实观察':'real_observation','observation':'real_observation'}
        if isinstance(trial.get('kind'),str):trial['kind']=kinds.get(trial['kind'],trial['kind'])
        if trial.get('kind') is not None and not isinstance(trial['kind'],str):issues.append('trial_kind_must_be_string')
        if trial.get('status') is not None and not isinstance(trial['status'],str):issues.append('trial_status_must_be_string')
        if r.get('real_experience_claim') is True and trial.get('status') in ('not_started','未开始'):
            issues.append('unstarted_trial_is_not_observed_experience')
        if r.get('real_experience_claim') is True and trial.get('kind') not in ('real_work','real_observation','real_small_delivery','job_shadowing','practitioner_conversation'):
            issues.append('simulation_is_not_real_experience')
        if r.get('real_experience_claim') is True and not r.get('actual_observations') and not r.get('external_feedback'):
            issues.append('real_experience_claim_needs_observation')
    if gap=='B02':
        no_help=('no_capacity','not_eligible','could_not_contact','could_not_get_help','referred_elsewhere','no_longer_interested')
        if r.get('resolution') is not None and r['resolution'] not in ('unknown','pending','got_help',*no_help):issues.append('unrecognized_resolution_state')
        if r.get('got_help') is True and r.get('resolution') in no_help:
            issues.append('closed_referral_does_not_establish_help_received')
        if r.get('submission_state')=='confirmed_success' and not r.get('receipt_ref'):
            issues.append('confirmed_submission_needs_receipt_reference')
        if r.get('need_met') is True and not r.get('outcome_evidence'):
            issues.append('need_met_claim_needs_separate_observation')
    if gap=='B08' and r.get('independent_improvement') is True and not r.get('independent_observations'):
        issues.append('assisted_output_does_not_establish_independent_improvement')
    if gap=='D02':
        if r.get('execution_state') is not None and r['execution_state'] not in ('unknown','not_started','in_flight','confirmed_success','confirmed_failure','unknown_external_result'):
            issues.append('unrecognized_execution_state')
        if r.get('execution_state')=='confirmed_success' and not r.get('receipt_ref'):
            issues.append('confirmed_execution_needs_original_receipt_reference')
        if r.get('execution_state')=='unknown_external_result' and r.get('next_action') in ('retry','resubmit','send_again','pay_again'):
            issues.append('unknown_external_result_requires_lookup_not_blind_repeat')
        if r.get('reservation_state')=='confirmed' and not r.get('reservation_ref'):
            issues.append('resource_reservation_needs_host_reference')
    if gap=='D03' and r.get('claims_causal_life_gain') is True:
        if r.get('evidence_layer') in ('historical_replay','model_simulation','synthetic_trace','task_quality'):
            issues.append('replay_or_model_outputs_are_not_real_causal_life_gain')
        if not r.get('observed_data_refs'):issues.append('causal_claim_without_observed_data')
        arms=r.get('arms')
        if not isinstance(arms,dict) or any(not arms.get(k) for k in ['usual_support','gpt_support','full_system']):
            issues.append('three_arm_comparison_must_define_support_conditions')
    if gap=='D04':
        p=r.get('probability')
        if p is not None and (type(p) not in (int,float) or not 0<=p<=1):issues.append('probability_must_be_number_in_unit_interval')
        n=r.get('n_independent');u=r.get('unique_participants')
        if type(n) is int and type(u) is int and n>u:
            issues.append('repeated_decision_points_are_not_independent_people')
        if r.get('study_state')=='running' and r.get('design')=='MRT' and (p is None or r.get('availability') is None):
            issues.append('running_mrt_requires_assignment_and_availability_records')
    return {'valid':not issues,'issues':issues,'layer':'structural_proposal_check',
            'limits':'Does not authenticate identities, grants, receipts, sources or outcomes; host verification remains necessary.'}

def main():
    p=argparse.ArgumentParser();p.add_argument('--input');a=p.parse_args()
    try:
        if a.input:
            with open(a.input) as f:payload=json.load(f)
        else:payload=json.load(sys.stdin)
        result=check(payload)
    except (ValueError,OSError) as e:result={'valid':False,'issues':['unreadable_input'],'detail':str(e)}
    print(json.dumps(result,ensure_ascii=False));return 0 if result['valid'] else 1
if __name__=='__main__':raise SystemExit(main())
