"""Original explicit-state checks. No web, inference, writes or actions."""
from datetime import datetime, timezone
import json
import sys

KINDS={'market_signal','work','submission','external_reply','adoption','benefit'}
LABELS={'market_signal':'外部出现了新信息','work':'已完成这份准备','submission':'已递交材料',
        'external_reply':'收到了对方回应','adoption':'接收方的采用情况记录','benefit':'本人收益与代价的记录'}

def stamp(value):
    if not isinstance(value,str): raise ValueError('offset-aware timestamp required')
    parsed=datetime.fromisoformat(value.replace('Z','+00:00'))
    if parsed.tzinfo is None: raise ValueError('offset-aware timestamp required')
    return parsed.astimezone(timezone.utc)

def text(value):
    if not isinstance(value,str) or not value.strip(): raise ValueError('nonempty text required')
    return value

def boolean(value):
    if type(value) is not bool: raise ValueError('actual boolean required')
    return value

def review(request):
    case=text(request['case_id']); now=stamp(request['now'])
    if type(request['goal_version']) is not int or request['goal_version']<1:
        raise ValueError('positive goal version required')
    current=boolean(request['context_current']); obs=request['observations']
    if not isinstance(obs,list): raise ValueError('observation list required')
    usable=[]; unresolved=[]; seen=set()
    for row in obs:
        oid=text(row['id']); text(row['text']); text(row['evidence_ref'])
        if oid in seen: raise ValueError('duplicate observation identity')
        seen.add(oid)
        if row['case_id']!=case: raise ValueError('cross-case observation')
        kind=row['kind']; polarity=row['polarity']
        if kind not in KINDS or polarity not in {'positive','negative','neutral','unknown'}:
            raise ValueError('explicit kind/polarity required')
        verified=boolean(row['verified']); when=stamp(row['occurred_at'])
        if when>now: unresolved.append({'id':oid,'reason':'future_observation'}); continue
        if not verified: unresolved.append({'id':oid,'reason':'not_verified'}); continue
        if kind in {'external_reply','adoption'}: text(row.get('actor'))
        usable.append({'id':oid,'kind':kind,'polarity':polarity,'fact':row['text'],
                       'evidence_ref':row['evidence_ref'],'feedback_label':LABELS[kind]})
    reasons=[]; opp=request.get('opportunity')
    if not current: reasons.append('context_outdated')
    if opp is not None:
        for key in ('id','source_url','evidence_ref'): text(opp[key])
        checked=stamp(opp['checked_at']); until=stamp(opp['valid_until'])
        if until<checked: raise ValueError('invalid source validity interval')
        revoked=boolean(opp['revoked']); verified=boolean(opp['verified_current'])
        if opp['eligibility'] not in {'eligible','ineligible','unknown'}: raise ValueError('eligibility required')
        if opp['goal_fit'] not in {'linked','unlinked','unknown'}: raise ValueError('goal fit required')
        if revoked: reasons.append('source_revoked')
        if not verified: reasons.append('source_not_verified')
        if checked>now or now>=until: reasons.append('source_needs_recheck')
        if opp.get('deadline') is not None and now>=stamp(opp['deadline']): reasons.append('opportunity_closed')
        if opp['eligibility']!='eligible': reasons.append('eligibility_'+opp['eligibility'])
        if opp['goal_fit']!='linked': reasons.append('goal_fit_'+opp['goal_fit'])
    external=[o for o in usable if o['kind'] in {'external_reply','adoption','benefit'}]
    recognition=[o['id'] for o in external if o['kind'] in {'external_reply','adoption'} and o['polarity']=='positive']
    return {'schema_version':'poju.opportunity-feedback.v1','status':'proposal',
            'usable_observations':usable,'unresolved':unresolved,'opportunity_blocks':reasons,
            'opportunity_ready_for_action':opp is not None and not reasons,
            'positive_external_response_refs':recognition,
            'recognition_scope':'only the named response; never general social worth or guaranteed success',
            'next_skill':'poju-revalidate-dependent-results' if not current else
                         'poju-build-adoption-path' if opp is not None and not reasons else
                         'poju-review-outcomes' if external else 'poju-provide-emotional-support',
            'external_execution_performed':False,'causal_effect_certified':False}

if __name__=='__main__':
    try: print(json.dumps(review(json.load(sys.stdin)),ensure_ascii=False,indent=2))
    except (KeyError,ValueError,TypeError) as exc:
        print(json.dumps({'status':'invalid_request','error':str(exc)},ensure_ascii=False)); raise SystemExit(2)
