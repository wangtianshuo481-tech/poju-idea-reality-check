"""Bind observations to the original Poju host. Never dispatch or issue authority."""
import hashlib
import json

def canonical(value):
    return json.dumps(value,ensure_ascii=False,sort_keys=True,separators=(',', ':'),allow_nan=False).encode()

def revision_tag(number):
    if type(number) is not int or number<1:
        raise ValueError('Use original positive host revision')
    return f'poju-case-revision:{number}'

def action_envelope(revision, channel, recipient, artifact, workflow='email'):
    if not isinstance(channel,str) or not channel.strip() or not isinstance(recipient,str) or not recipient.strip():
        raise ValueError('Actual semantic channel and recipient required')
    if workflow not in {'email','calendar','application','support'} or not isinstance(artifact,dict) or not artifact:
        raise ValueError('Explicit workflow and current artifact versions required')
    value={'revision':revision_tag(revision),'channel':channel,'recipient':recipient,'artifact':artifact,'workflow':workflow}
    canonical(value)
    return value

def check_binding(legacy_store, controller_context, operation_id, envelope):
    """Use action_envelope as exact Store.plan_run payload. Read consistent snapshot only."""
    legacy_store.controller(controller_context)
    with legacy_store.transaction():
        case=legacy_store.current(controller_context,active=True)
        run=legacy_store.run(controller_context,operation_id)
        if run['state']!='planned' or run['revision']!=case['revision']:
            raise ValueError('No redispatch of stale, running, unknown, cancelled or terminal work')
        if envelope.get('revision')!=revision_tag(run['revision']):
            raise ValueError('Original action revision required')
        digest=hashlib.sha256(canonical(envelope)).hexdigest()
        if digest!=run['payload_hash'] or not run.get('effect_id'):
            raise ValueError('Current target/content/attachment pin and business effect ID required')
        return {'context':{'tenant':controller_context.account,'case_id':controller_context.case},
                'action_id':run['id'],'revision':envelope['revision'],'business_effect_id':run['effect_id'],
                'original_idempotency_key':run['idem'],'channel':envelope['channel'],
                'recipient':envelope['recipient'],'artifact':envelope['artifact'],'workflow':envelope['workflow'],
                'payload_hash':digest,'dispatch_status':'snapshot_checked_not_dispatched',
                'authorization_status':'use_existing_host_authorization','budget_status':'use_existing_host_reservation'}

def register_projection(receipt_store,binding):
    """Host-owned binding only; not model JSON. No cross-database atomicity implied."""
    receipt_store.register(binding['context'],binding['action_id'],binding['revision'],binding['channel'],
                           binding['recipient'],binding['artifact'],binding['workflow'])
    return receipt_store.view(binding['context'],binding['action_id'])
