#!/usr/bin/env python3
"""Original transparent comparison and retrospective scoring, not a life predictor."""
import argparse
import json
import math
from datetime import datetime, timezone
from pathlib import Path


def finite_number(x):
    return type(x) in (int,float) and math.isfinite(x)


def compare(data):
    criteria=data.get('criteria',[])
    if not criteria or len({c['id'] for c in criteria})!=len(criteria):
        raise ValueError('Comparison needs unique criterion IDs')
    options=data['options']
    if len({x['id'] for x in options})!=len(options):raise ValueError('Option IDs must be unique')
    weighted=all('weight' in c and c['weight'] is not None for c in criteria)
    weights={}
    if weighted:
        basis=data.get('preference_basis',{})
        if basis.get('kind') not in {'user_supplied','explicit_illustrative_scenario'} or not basis.get('source') or not data.get('utility_scale'):
            raise ValueError('Record whose preferences/scale these are; do not invent user weights or utilities')
        for c in criteria:
            if not finite_number(c['weight']) or c['weight']<0:raise ValueError('Weights must be finite and nonnegative')
            weights[c['id']]=c['weight']
        total=sum(weights.values())
        if total<=0:raise ValueError('At least one preference weight must be positive')
        weights={k:v/total for k,v in weights.items()}
    rows=[]
    for option in options:
        hard=option.get('hard_constraints',[])
        if any(type(c.get('satisfied')) not in (bool,type(None)) for c in hard):
            raise ValueError('Hard conditions use true, false or null')
        if not hard:
            feasibility='feasible_on_recorded_constraints' if option.get('constraints_reviewed') is True else 'unknown'
        elif any(c.get('satisfied') is False for c in hard):
            feasibility='blocked'
        elif any(c.get('satisfied') is None or not c.get('source') for c in hard):
            feasibility='unknown'
        else:
            feasibility='feasible_on_recorded_constraints'
        utilities=option.get('utilities',{})
        for k,u in utilities.items():
            if k not in {c['id'] for c in criteria}:raise ValueError('Unexpected utility criterion')
            if u is not None and (not finite_number(u) or not 0<=u<=1):
                raise ValueError('Utilities need explicitly elicited values on the stated 0–1 scale')
        known=all(k in utilities and utilities[k] is not None for k in weights) if weighted else False
        score=sum(weights[k]*utilities[k] for k in weights) if weighted and known and feasibility.startswith('feasible') else None
        rows.append({'id':option['id'],'label':option.get('label',option['id']),
                     'feasibility':feasibility,'hard_constraints':hard,'utilities':utilities,
                     'comparison_score':score,'score_meaning':'preference_comparison_not_probability'})
    ranked=sorted([r for r in rows if r['comparison_score'] is not None],key=lambda r:-r['comparison_score'])
    return {'status':'comparison_available' if weighted else 'qualitative_comparison_no_invented_weights',
            'normalized_user_weights':weights if weighted else None,'rows':rows,
            'ranked_ids':[r['id'] for r in ranked],
            'choice':'user_decision_not_made_by_this_program','input_snapshot':data.get('input_snapshot')}


def sensitivity(data,criterion):
    result=compare(data)
    weights=result['normalized_user_weights']
    if not weights or criterion not in weights:raise ValueError('Sensitivity needs explicit user weights and an existing criterion')
    others={k:v for k,v in weights.items() if k!=criterion}
    denominator=sum(others.values())
    if denominator<=0:raise ValueError('Cannot infer relative weights for the other criteria')
    feasible=[r for r in result['rows'] if r['comparison_score'] is not None]
    lines=[]
    for row in feasible:
        background=sum(v/denominator*row['utilities'][k] for k,v in others.items())
        lines.append({'id':row['id'],'intercept':background,'slope':row['utilities'][criterion]-background})
    thresholds=[]
    for i,a in enumerate(lines):
        for b in lines[i+1:]:
            divisor=a['slope']-b['slope']
            if abs(divisor)>1e-12:
                switch=(b['intercept']-a['intercept'])/divisor
                if 0<=switch<=1:thresholds.append({'between':[a['id'],b['id']],'criterion_weight':switch})
    return {'criterion':criterion,'varied_weight_range':[0,1],
            'other_weights':'relative ratios of explicit original weights held fixed',
            'candidate_pairwise_thresholds':thresholds,'lines':lines,
            'scope':'not_all_pairwise_crossings_are_overall_best_option_switches',
            'meaning':'conditional_preference_sensitivity_not_real_world_prediction'}


def instant(value):
    dt=datetime.fromisoformat(value.replace('Z','+00:00'))
    if dt.tzinfo is None:raise ValueError('Prediction/observation times need explicit UTC offsets')
    return dt.astimezone(timezone.utc)


def score_forecasts(records,now):
    current=instant(now);eligible=[];excluded=[];seen=set()
    for row in records:
        if row.get('event_id') in seen:
            raise ValueError('Select one preregistered prediction snapshot per event before aggregating')
        if row.get('event_id'):seen.add(row['event_id'])
        reason=None
        p=row.get('probability')
        if not row.get('event_id') or not row.get('resolution_rule') or not row.get('prediction_source'):
            reason='missing_event_rule_or_prediction_record'
        elif not finite_number(p) or not 0<=p<=1:
            reason='invalid_probability'
        elif row.get('resolution_status') not in ('occurred','not_occurred'):
            reason='unresolved_ambiguous_or_cancelled'
        elif not row.get('outcome_source'):
            reason='missing_outcome_source'
        elif not all(row.get(k) for k in ['predicted_at','deadline','resolved_at']):
            reason='missing_recorded_times'
        else:
            predicted=instant(row['predicted_at']);deadline=instant(row['deadline']);observed=instant(row['resolved_at'])
            if predicted>deadline or predicted>=observed:reason='not_a_recorded_pre_outcome_prediction'
            elif current<deadline or current<observed:reason='not_due_or_future_outcome'
        if reason:
            excluded.append({'event_id':row.get('event_id'),'reason':reason})
        else:
            y=1 if row['resolution_status']=='occurred' else 0
            eligible.append({'event_id':row['event_id'],'brier':(p-y)**2})
    return {'eligible':eligible,'excluded':excluded,'n':len(eligible),
            'mean_brier':sum(x['brier'] for x in eligible)/len(eligible) if eligible else None,
            'meaning':'score_of_recorded_binary_forecasts_not_personal_growth_or_causal_effect'}


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('operation',choices=['compare','sensitivity','score-forecasts'])
    p.add_argument('--input',required=True);p.add_argument('--criterion');p.add_argument('--now')
    a=p.parse_args();d=json.loads(Path(a.input).read_text())
    if a.operation=='compare':r=compare(d)
    elif a.operation=='sensitivity':r=sensitivity(d,a.criterion)
    else:
        if not a.now:p.error('score-forecasts requires --now')
        r=score_forecasts(d,a.now)
    print(json.dumps(r,ensure_ascii=False,indent=2))
