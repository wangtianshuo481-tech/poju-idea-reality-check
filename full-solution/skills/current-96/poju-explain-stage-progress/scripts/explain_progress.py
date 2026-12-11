"""Render a conservative explanation from an explicitly scoped stage report."""
import json
import math
import sys


def identity(value):
    if not isinstance(value,str) or not value.strip():
        raise ValueError('nonempty stage identity/title required')
    return value


def percentage(value):
    if value is not None and (isinstance(value,bool) or not isinstance(value,(int,float)) or not math.isfinite(value) or not 0<=value<=100):
        raise ValueError('percentage must be finite in 0..100 or null')
    return value


def boolean_or_unknown(value):
    if value is not None and type(value) is not bool:
        raise ValueError('achievement state must be bool or null')
    return value


def display_progress(value):
    shown=format(value,'.10g')
    return '接近100（未满）' if value<100 and float(shown)==100 else shown


def result(data):
    data.update(skill_name='poju-explain-stage-progress',schema_version='1.0',
                issues=[] if data.get('ready_to_explain_score') else [data['dispatch_return']['mode']],
                unresolved=['report_facts_not_independently_verified'],proposed_updates=[],
                next_actions=[data['dispatch_return']])
    return data


def explain(report):
    if not isinstance(report,dict):
        raise ValueError('report object required')
    identity(report.get('stage_id'));title=identity(report.get('stage_title'))
    for key in ('report_context_revision','current_context_revision','stage_version'):
        if type(report.get(key)) is not int or report[key]<1:
            raise ValueError('positive integer revisions required')
    if report['report_context_revision']!=report['current_context_revision']:
        return result({'stage_id':report['stage_id'],'ready_to_explain_score':False,
                'user_message':'情况已经有更新，我先核对这一步的结果，再说明当前进展。',
                'dispatch_return':{'to':'coordinator','mode':'revalidate_stage_report'},
                'score_displayed':False})
    if report.get('contract_confirmed') is not True:
        return result({'stage_id':report['stage_id'],'ready_to_explain_score':False,
                'user_message':'先把这一步做到什么算完成说清楚，再给出阶段进展。',
                'dispatch_return':{'to':'stage_contract','mode':'clarify_stage_standard'},
                'score_displayed':False})
    achieved=boolean_or_unknown(report.get('stage_target_achieved'))
    full=boolean_or_unknown(report.get('all_budgeted_work_complete'))
    work=percentage(report.get('work_progress_percent'))
    plan=percentage(report.get('parent_plan_progress_percent'))
    gate=report.get('hard_gates_status');required=report.get('required_items_status')
    if gate not in {'passed','failed','unknown'} or required not in {'passed','failed','unknown'}:
        raise ValueError('explicit gate and required-item states required')
    unknown=report.get('critical_unknown_count')
    if type(unknown) is not int or unknown<0:
        raise ValueError('critical unknown count must be nonnegative integer')
    if achieved is True and (gate!='passed' or required!='passed' or unknown>0):
        return result({'stage_id':report['stage_id'],'ready_to_explain_score':False,
                'user_message':'已完成的工作会保留，但必要条件还没有全部核对，当前不能确认这一步已完成。',
                'dispatch_return':{'to':'coordinator','mode':'reconcile_achievement_and_gates'},
                'score_displayed':False})
    if full is True and work!=100:
        raise ValueError('full-budget flag conflicts with work percentage')
    if work==100 and full is not True:
        return result({'stage_id':report['stage_id'],'ready_to_explain_score':False,
                'user_message':'事项进度显示100，但底层完成记录尚未一致。我先核对剩余项，已确认的成果继续保留。',
                'dispatch_return':{'to':'coordinator','mode':'reconcile_work_progress'},
                'score_displayed':False})
    lines=['这一步：'+title+'。']
    if achieved is True:
        lines.append('本阶段约定目标已达到，目标达成度为100%；这个100%只对应这一步的约定。')
    elif achieved is False:
        lines.append('这一步还没有达到约定目标，已经完成的部分继续保留。')
    else:
        lines.append('这一步是否达到约定目标还需要核对，暂不把未知当作0分。')
    if work is not None:
        if work==100 and achieved is not True:
            lines.append('已列出的工作项显示做完了，但必要条件或结果仍需核对，不能据此宣布阶段达成。')
        elif work<100:
            lines.append('按这一版固定工作清单，事项进度为'+display_progress(work)+'%；它和目标是否够用分别记录。')
    metric=report.get('raw_metric')
    if metric is not None:
        if not isinstance(metric,dict) or not isinstance(metric.get('unit'),str):
            raise ValueError('raw metric needs a unit')
        for key in ('baseline','current','target'):
            value=metric.get(key)
            if value is not None and (isinstance(value,bool) or not isinstance(value,(int,float)) or not math.isfinite(value)):
                raise ValueError('raw metric numeric fields must be finite or null')
        if metric.get('current') is not None:
            target_text='当前所需水平仍待明确' if metric.get('target') is None else '当前需要达到'+str(metric['target'])+metric['unit']
            lines.append('原始状态仍记为'+str(metric['current'])+metric['unit']+'，'+target_text+'；不把原始状态改写成100。')
    share=report.get('parent_stage_share')
    if share is not None:
        if isinstance(share,bool) or not isinstance(share,(int,float)) or not math.isfinite(share) or not 0<=share<=1:
            raise ValueError('stage share must be finite in 0..1')
        if report.get('parent_budget_frozen') is not True:
            raise ValueError('parent contribution needs explicit frozen budget')
        if achieved is True:
            lines.append('这一步对应父计划已约定份额的'+display_progress(100*share)+'个百分点，不等于成功概率或人生潜能。')
    if plan is not None:
        if report.get('parent_budget_frozen') is not True:
            raise ValueError('plan percentage needs explicit frozen budget')
        lines.append('父计划在自己的固定分母下进度为'+display_progress(plan)+'%，外部最终结果另行核对。')
    previous=report.get('previous_stage')
    if previous is not None:
        if not isinstance(previous,dict):
            raise ValueError('previous stage must be explicit object')
        boolean_or_unknown(previous.get('target_achieved'))
        if previous.get('target_achieved') is True:
            lines.append('上一阶段已经取得的成果继续保留；开始新阶段不代表原有能力归零。')
    if report.get('next_step'):
        identity(report['next_step'])
        lines.append('下一步：'+str(report['next_step'])+'。')
    return result({'stage_id':report['stage_id'],'stage_version':report['stage_version'],
            'ready_to_explain_score':True,'user_message':'\n'.join(lines),
            'stage_target_achievement_percent':100 if achieved is True else None,
            'raw_work_progress_percent':work,'parent_plan_progress_percent':plan,
            'dispatch_return':{'to':'coordinator','mode':'explanation_draft'},
            'source_truth_or_measurement_validity_certified':False,
            'validation_layer':'rendering_from_declared_report_only'})


if __name__=='__main__':
    try:
        print(json.dumps(explain(json.load(sys.stdin)),ensure_ascii=False,indent=2))
    except (ValueError,KeyError,TypeError) as error:
        print(json.dumps({'error':str(error),'score_displayed':False},ensure_ascii=False))
        raise SystemExit(2)
