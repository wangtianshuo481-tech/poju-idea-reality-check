"""Pure handoff proposal. No device connection or speech recognition."""
import json
import sys

def plan(data):
    for k in ('connected','context_current','transcript_confirmed','phone_handoff_available'):
        if type(data[k]) is not bool: raise ValueError('actual boolean required: '+k)
    caps=data['capabilities']
    for k in ('durable_host','notification_adapter','voice_capture'):
        if type(caps[k]) is not bool: raise ValueError('actual capability boolean required: '+k)
    surface=data['surface']; intent=data['intent']
    mode=data.get('input_mode','text')
    turn=data.get('voice_turn','complete')
    if mode not in {'text','voice'}: raise ValueError('input_mode required')
    if turn not in {'listening','thinking','interrupted','complete'}: raise ValueError('voice_turn required')
    if surface not in {'watch','phone','web'}: raise ValueError('surface required')
    if intent not in {'capture','prepare','progress','details','external_action','pause','resume'}: raise ValueError('intent required')
    out={'schema_version':'poju.device-handoff.v1','status':'proposal','external_execution_performed':False,
         'background_service_started':False,'native_app_verified':False,'same_case_required':True,'delivery_confirmed':False,
         'watch_required':False,'input_mode':mode,'surface':surface,'playback_stopped':False}
    if intent=='pause':
        return {**out,'decision':'cancel_future_work' if data['connected'] else 'queue_cancel_local',
                'message':'已接住暂停请求。' if data['connected'] else '暂停请求待同步，后台状态尚未确认。',
                'primary_skill':'poju-orchestrate-skill-system'}
    if mode=='voice' and turn=='interrupted':
        return {**out,'decision':'stop_playback_proposal','message':'先停下来，接着听你说。',
                'primary_skill':'poju-handoff-across-devices'}
    if mode=='voice' and not caps['voice_capture']:
        return {**out,'decision':'offer_text_input','message':'这里可以直接打字，当前事项照常继续。',
                'primary_skill':'poju-deliver-next-step'}
    if mode=='voice' and turn in {'listening','thinking'}:
        return {**out,'decision':'continue_listening_proposal','message':'',
                'primary_skill':'poju-handoff-across-devices'}
    if not data['connected']:
        return {**out,'decision':'capture_pending_sync','message':'先保留，联网后核对并继续。','primary_skill':'poju-handoff-across-devices'}
    if not data['context_current']:
        return {**out,'decision':'recheck_current_context','message':'先接上当前进度，再继续这件事。','primary_skill':'poju-revalidate-dependent-results'}
    if not data['transcript_confirmed'] and intent=='external_action':
        return {**out,'decision':'clarify_action_fragment','message':'先核对会改变执行对象或内容的那一小段。','primary_skill':'poju-question-next'}
    if surface=='watch' and intent=='details':
        return {**out,'decision':'planned_handoff' if data['phone_handoff_available'] else 'retain_and_offer_short_version',
                'message':'保留这份稿，可在手机继续。' if data['phone_handoff_available'] else '先保留完整稿，这里给你简短版本。',
                'primary_skill':'poju-deliver-next-step'}
    if intent=='external_action':
        return {**out,'decision':'host_authorized_action_required','message':'按当前授权和可用工具继续，完成状态以回执为准。','primary_skill':'poju-verify-tool-capabilities'}
    return {**out,'decision':'respond_in_current_surface','message':'接着当前这件事继续。',
            'primary_skill':{'progress':'poju-explain-stage-progress','resume':'poju-reconnect-after-interruption'}.get(intent,'poju-deliver-next-step'),
            'future_followup_supported':caps['durable_host'] and caps['notification_adapter']}

if __name__=='__main__':
    try: print(json.dumps(plan(json.load(sys.stdin)),ensure_ascii=False,indent=2))
    except (KeyError,ValueError,TypeError) as exc:
        print(json.dumps({'status':'invalid_request','error':str(exc)},ensure_ascii=False)); raise SystemExit(2)
