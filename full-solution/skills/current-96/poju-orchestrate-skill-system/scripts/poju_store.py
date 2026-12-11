"""SQLite reference host for Poju. The trusted application must authenticate Context.
No model/network executor is included. All amounts are integer units within a window.
"""
from contextlib import contextmanager, nullcontext
from dataclasses import dataclass
import hashlib
import json
import sqlite3

AGENTS = {'breakthrough', 'learning', 'skill_creator'}
ARTIFACT_KINDS = {
    'breakthrough': {'diagnosis', 'options', 'plan', 'delivery', 'review'},
    'learning': {'curriculum', 'practice', 'learning_review'},
    'skill_creator': {'method_draft', 'method_revision'},
}

class Conflict(ValueError): pass
class AccessDenied(ValueError): pass

def canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':'), allow_nan=False)

def digest(value): return hashlib.sha256(canonical(value).encode()).hexdigest()
def nonempty(value):
    if not isinstance(value, str) or not value.strip(): raise ValueError('nonempty text required')
    return value

def integer(value, minimum=0):
    if type(value) is not int or value < minimum: raise ValueError('integer units required')
    return value

@dataclass(frozen=True)
class Context:
    account: str
    case: str
    role: str
    def __post_init__(self):
        nonempty(self.account); nonempty(self.case)
        if self.role not in AGENTS | {'controller'}: raise AccessDenied('unknown role')

class Store:
    def __init__(self, path):
        self.db = sqlite3.connect(path, timeout=10, isolation_level=None)
        self.db.row_factory = sqlite3.Row
        self.db.execute('PRAGMA foreign_keys=ON')
        self.db.execute('PRAGMA journal_mode=WAL')
        self.db.executescript('''
        CREATE TABLE IF NOT EXISTS cases(
          account TEXT, id TEXT, revision INTEGER, state TEXT,
          PRIMARY KEY(account,id));
        CREATE TABLE IF NOT EXISTS facts(
          account TEXT, case_id TEXT, id TEXT, version INTEGER, body TEXT, state TEXT,
          PRIMARY KEY(account,case_id,id));
        CREATE TABLE IF NOT EXISTS artifacts(
          account TEXT, case_id TEXT, id TEXT, role TEXT, kind TEXT, body TEXT,
          content_hash TEXT, dependencies TEXT, state TEXT, created_revision INTEGER,
          PRIMARY KEY(account,case_id,id));
        CREATE TABLE IF NOT EXISTS events(
          seq INTEGER PRIMARY KEY AUTOINCREMENT, account TEXT, case_id TEXT,
          kind TEXT, metadata TEXT);
        CREATE TABLE IF NOT EXISTS grants(
          account TEXT, case_id TEXT, id TEXT, target_role TEXT, purpose TEXT,
          facts TEXT, revision INTEGER, active INTEGER,
          PRIMARY KEY(account,case_id,id));
        CREATE TABLE IF NOT EXISTS budgets(
          account TEXT, case_id TEXT, window TEXT, resource TEXT, capacity INTEGER,
          PRIMARY KEY(account,case_id,window,resource));
        CREATE TABLE IF NOT EXISTS allocations(
          account TEXT, case_id TEXT, id TEXT, role TEXT, window TEXT, resource TEXT,
          amount INTEGER, state TEXT, PRIMARY KEY(account,case_id,id));
        CREATE TABLE IF NOT EXISTS runs(
          account TEXT, case_id TEXT, id TEXT, role TEXT, idem TEXT, payload_hash TEXT,
          revision INTEGER, state TEXT, result TEXT, PRIMARY KEY(account,case_id,id),
          UNIQUE(account,case_id,idem));
        CREATE TABLE IF NOT EXISTS proofs(
          account TEXT, case_id TEXT, id TEXT, task_hash TEXT, actor TEXT, assistance TEXT,
          passed INTEGER, evidence_ref TEXT, assessment TEXT,
          PRIMARY KEY(account,case_id,id));
        ''')
        with self.transaction():
            columns={r[1] for r in self.db.execute('PRAGMA table_info(runs)')}
            if 'effect_id' not in columns:
                self.db.execute('ALTER TABLE runs ADD COLUMN effect_id TEXT')
            # Also repair an interrupted upgrade that already added the column.
            self.db.execute('UPDATE runs SET effect_id=payload_hash WHERE effect_id IS NULL')

    def close(self): self.db.close()
    @contextmanager
    def transaction(self):
        self.db.execute('BEGIN IMMEDIATE')
        try:
            yield
            self.db.execute('COMMIT')
        except BaseException:
            self.db.execute('ROLLBACK')
            raise
    def key(self, ctx): return (ctx.account, ctx.case)
    def case_row(self, ctx):
        r = self.db.execute('SELECT * FROM cases WHERE account=? AND id=?', self.key(ctx)).fetchone()
        if r is None: raise AccessDenied('case unavailable')
        return r
    def controller(self, ctx):
        if ctx.role != 'controller': raise AccessDenied('trusted controller required')
    def current(self, ctx, expected=None, active=False):
        r = self.case_row(ctx)
        if expected is not None:integer(expected,1)
        if expected is not None and r['revision'] != expected: raise Conflict('stale context revision')
        if active and r['state'] != 'active': raise Conflict('case paused')
        return r
    def event(self, ctx, kind, metadata):
        # Never record source/fact text, model prompts or artifact bodies in the event journal.
        self.db.execute('INSERT INTO events(account,case_id,kind,metadata) VALUES(?,?,?,?)',
                        (*self.key(ctx), kind, canonical(metadata)))
    def create_case(self, ctx):
        self.controller(ctx)
        with self.transaction():
            self.db.execute('INSERT INTO cases VALUES(?,?,1,?)', (*self.key(ctx), 'active'))
            self.event(ctx, 'case_created', {})
        return 1
    def revision(self, ctx): return self.case_row(ctx)['revision']

    def dependency(self, ctx, token):
        if not isinstance(token, str) or ':' not in token: raise ValueError('typed dependency required')
        kind, item = token.split(':', 1)
        if kind == 'fact':
            r = self.db.execute('SELECT * FROM facts WHERE account=? AND case_id=? AND id=?',
                                (*self.key(ctx), item)).fetchone()
            return r['version'] if r and r['state'] == 'active' else None
        if kind == 'artifact':
            r = self.db.execute('SELECT * FROM artifacts WHERE account=? AND case_id=? AND id=?',
                                (*self.key(ctx), item)).fetchone()
            return r['content_hash'] if r and r['state'] == 'current' else None
        raise ValueError('unsupported dependency')
    def pin(self, ctx, tokens):
        self.current(ctx)
        if not isinstance(tokens, list) or len(set(tokens)) != len(tokens): raise ValueError('unique dependencies required')
        out = {t: self.dependency(ctx, t) for t in tokens}
        if any(v is None for v in out.values()): raise Conflict('dependency unavailable')
        return out
    def invalidate(self, ctx, tokens, erase=False):
        self.controller(ctx)
        if not self.db.in_transaction:
            raise Conflict('invalidation must be part of the authorized fact transaction')
        pending = set(tokens); affected = set()
        while pending:
            token = pending.pop()
            rows = self.db.execute('SELECT * FROM artifacts WHERE account=? AND case_id=?', self.key(ctx)).fetchall()
            for r in rows:
                if r['id'] in affected or token not in json.loads(r['dependencies']): continue
                affected.add(r['id']); pending.add('artifact:' + r['id'])
                state = 'deleted' if erase else 'stale'
                self.db.execute('UPDATE artifacts SET state=?,body=? WHERE account=? AND case_id=? AND id=?',
                                (state, None if erase else r['body'], *self.key(ctx), r['id']))
        return sorted(affected)
    def put_fact(self, ctx, item, value, expected_revision, delete=False):
        self.controller(ctx); nonempty(item)
        if type(delete) is not bool: raise ValueError('delete must be boolean')
        body = None if delete else canonical(value)
        with self.transaction():
            r = self.current(ctx, expected_revision)
            old = self.db.execute('SELECT * FROM facts WHERE account=? AND case_id=? AND id=?',
                                  (*self.key(ctx), item)).fetchone()
            state = 'deleted' if delete else 'active'
            if old and old['body'] == body and old['state'] == state:
                return {'revision': r['revision'], 'affected': [], 'changed': False}
            version = old['version'] + 1 if old else 1
            self.db.execute('INSERT INTO facts VALUES(?,?,?,?,?,?) ON CONFLICT(account,case_id,id) DO UPDATE SET version=excluded.version,body=excluded.body,state=excluded.state',
                            (*self.key(ctx), item, version, body, state))
            affected = self.invalidate(ctx, ['fact:' + item], erase=delete)
            revision = r['revision'] + 1
            self.db.execute('UPDATE cases SET revision=? WHERE account=? AND id=?', (revision, *self.key(ctx)))
            self.db.execute('UPDATE grants SET active=0 WHERE account=? AND case_id=?', self.key(ctx))
            self.event(ctx, 'fact_deleted' if delete else 'fact_changed', {'id': item, 'version': version, 'affected': affected})
            return {'revision': revision, 'affected': affected, 'changed': True}

    def grant(self, ctx, grant_id, target_role, purpose, fact_ids, expected_revision, artifact_ids=None):
        self.controller(ctx); nonempty(grant_id); nonempty(purpose)
        if target_role not in AGENTS: raise ValueError('invalid handoff target')
        with self.transaction():
            self.current(ctx, expected_revision, active=True)
            versions = self.pin(ctx, ['fact:' + f for f in fact_ids] + ['artifact:' + a for a in (artifact_ids or [])])
            self.db.execute('INSERT INTO grants VALUES(?,?,?,?,?,?,?,1)',
                            (*self.key(ctx), grant_id, target_role, purpose, canonical(versions), expected_revision))
            self.event(ctx, 'handoff_granted', {'id': grant_id, 'target_role': target_role})
    def export_handoff(self, ctx, grant_id):
        # A consistent transaction prevents a new body being returned with an old revision.
        with (nullcontext() if self.db.in_transaction else self.transaction()):
            return self._export_handoff(ctx, grant_id)

    def _export_handoff(self, ctx, grant_id):
        self.current(ctx, active=True)
        r = self.db.execute('SELECT * FROM grants WHERE account=? AND case_id=? AND id=?',
                            (*self.key(ctx), grant_id)).fetchone()
        if not r or r['target_role'] != ctx.role or not r['active'] or r['revision'] != self.revision(ctx):
            raise AccessDenied('handoff not current or permitted')
        out = {}; artifacts = {}
        for token, version in json.loads(r['facts']).items():
            if self.dependency(ctx, token) != version: raise Conflict('handoff fact changed')
            kind, item = token.split(':', 1)
            table = 'facts' if kind == 'fact' else 'artifacts'
            value = self.db.execute('SELECT body FROM '+table+' WHERE account=? AND case_id=? AND id=?',
                                    (*self.key(ctx), item)).fetchone()[0]
            (out if kind == 'fact' else artifacts)[item] = json.loads(value)
        return {'purpose': r['purpose'], 'context_revision': r['revision'], 'facts': out, 'artifacts': artifacts}

    def put_artifact(self, ctx, item, kind, body, dependencies, expected_revision, grant_id):
        with self.transaction():
            return self._put_artifact(ctx,item,kind,body,dependencies,expected_revision,grant_id)

    def _put_artifact(self, ctx, item, kind, body, dependencies, expected_revision, grant_id):
        if kind not in ARTIFACT_KINDS.get(ctx.role, set()): raise AccessDenied('artifact kind not owned by role')
        nonempty(item)
        if not isinstance(dependencies, dict) or not dependencies: raise ValueError('explicit dependency pins required')
        # The producer creates a proposal; a trusted controller adopts it after verification.
        self.current(ctx, expected_revision, active=True)
        self.export_handoff(ctx, grant_id)
        granted = json.loads(self.db.execute('SELECT facts FROM grants WHERE account=? AND case_id=? AND id=?',
                                  (*self.key(ctx), grant_id)).fetchone()[0])
        if any(token not in granted for token in dependencies):
            raise AccessDenied('artifact depends on data outside granted scope')
        for token, version in dependencies.items():
            if self.dependency(ctx, token) != version: raise Conflict('artifact dependency changed')
        self.db.execute('INSERT INTO artifacts VALUES(?,?,?,?,?,?,?,?,?,?)',
                        (*self.key(ctx), item, ctx.role, kind, canonical(body), digest(body),
                         canonical(granted), 'proposed', expected_revision))
        self.event(ctx, 'artifact_proposed', {'id': item, 'kind': kind, 'role': ctx.role})
    def adopt(self, ctx, item):
        self.controller(ctx)
        with self.transaction():
            self.current(ctx, active=True)
            r = self.db.execute('SELECT * FROM artifacts WHERE account=? AND case_id=? AND id=?',
                                (*self.key(ctx), item)).fetchone()
            if not r or r['state'] != 'proposed': raise Conflict('only a valid proposal can be adopted')
            for token, version in json.loads(r['dependencies']).items():
                if self.dependency(ctx, token) != version: raise Conflict('artifact dependency stale')
            body=json.loads(r['body'])
            if isinstance(body,dict) and isinstance(body.get('content'),dict):
                from precision_handoff import evaluate_precision
                gate=evaluate_precision(body['content'],body.get('precision_requirements'))
                if gate['blocks_auto_adoption']:raise Conflict('proposal requires precision correction before adoption')
            self.db.execute('UPDATE artifacts SET state=? WHERE account=? AND case_id=? AND id=?',
                            ('current', *self.key(ctx), item))
            self.event(ctx, 'artifact_adopted', {'id': item})
    def replace_proposal(self, ctx, operation_id, prior_id, new_id, new_content,
                         expected_prior_hash, expected_revision, grant_id, evidence_ref):
        """Keep both drafts and the pending logical effect; never repeat its adapter.

        Only content is replaceable. Original host requirements, method receipt,
        role and dependencies remain pinned; the trusted controller reviews anew.
        """
        from precision_handoff import evaluate_precision
        nonempty(new_id);nonempty(evidence_ref)
        if new_id==prior_id or not isinstance(new_content,dict):raise ValueError('new ID and content object required')
        with self.transaction():
            self.current(ctx,expected_revision,active=True)
            run=self.run(ctx,operation_id)
            prior=self.db.execute('SELECT * FROM artifacts WHERE account=? AND case_id=? AND id=?',(*self.key(ctx),prior_id)).fetchone()
            if not prior or prior['role']!=ctx.role or run['role']!=ctx.role:raise AccessDenied('owned proposal required')
            if run['state']!='awaiting_review' or prior['state']!='proposed' or run['revision']!=expected_revision:
                raise Conflict('current pending proposal required')
            if json.loads(run['result'])!={'artifact_ids':[prior_id]}:raise Conflict('proposal is not the pending result')
            if prior['content_hash']!=expected_prior_hash:raise Conflict('prior proposal changed')
            body=json.loads(prior['body'])
            if not isinstance(body,dict) or not isinstance(body.get('content'),dict):raise Conflict('wrapped host proposal required')
            if self.db.execute('SELECT 1 FROM artifacts WHERE account=? AND case_id=? AND id=?',(*self.key(ctx),new_id)).fetchone():raise Conflict('new artifact ID already used')
            body['content']=json.loads(canonical(new_content))
            body['precision_gate']=evaluate_precision(body['content'],body.get('precision_requirements'))
            body['content_origin']='host_supplied_correction';body['correction_receipt_ref']=evidence_ref
            dependencies=json.loads(prior['dependencies'])
            binding=body.get('handoff_binding')
            if not isinstance(binding,dict) or binding.get('grant_id')!=grant_id:
                raise Conflict('original handoff grant required for same-version correction')
            handoff=self.export_handoff(ctx,grant_id)
            granted=json.loads(self.db.execute('SELECT facts FROM grants WHERE account=? AND case_id=? AND id=?',(*self.key(ctx),grant_id)).fetchone()[0])
            if granted!=dependencies or handoff['purpose']!=binding.get('purpose') or digest(handoff)!=binding.get('scope_sha256'):
                raise Conflict('original handoff scope or purpose changed')
            self._put_artifact(ctx,new_id,prior['kind'],body,dependencies,expected_revision,grant_id)
            self.db.execute('UPDATE artifacts SET state=? WHERE account=? AND case_id=? AND id=?',('stale',*self.key(ctx),prior_id))
            self.db.execute('UPDATE runs SET result=? WHERE account=? AND case_id=? AND id=?',(canonical({'artifact_ids':[new_id]}),*self.key(ctx),operation_id))
            self.event(ctx,'proposal_corrected',{'operation_id':operation_id,'prior_id':prior_id,'new_id':new_id,'prior_hash':expected_prior_hash,'evidence_ref':evidence_ref})
            return {'artifact_id':new_id,'status':'proposed','adapter_calls_performed':0,
                    'external_delivery_performed':False,'precision_gate':body['precision_gate']}

    def artifact(self, ctx, item):
        self.controller(ctx); self.current(ctx)
        r = self.db.execute('SELECT * FROM artifacts WHERE account=? AND case_id=? AND id=?',
                            (*self.key(ctx), item)).fetchone()
        if r is None: raise AccessDenied('artifact unavailable')
        return {**dict(r), 'body': json.loads(r['body']) if r['body'] is not None else None,
                'dependencies': json.loads(r['dependencies'])}

    def set_budget(self, ctx, window, resource, capacity):
        self.controller(ctx); nonempty(window); nonempty(resource); integer(capacity)
        with self.transaction():
            self.current(ctx)
            used = self.budget_used(ctx, window, resource)
            if capacity < used: raise Conflict('new capacity below existing commitments; reconcile first')
            self.db.execute('INSERT INTO budgets VALUES(?,?,?,?,?) ON CONFLICT(account,case_id,window,resource) DO UPDATE SET capacity=excluded.capacity',
                            (*self.key(ctx), window, resource, capacity))
    def budget_used(self, ctx, window, resource):
        return self.db.execute("SELECT COALESCE(SUM(amount),0) FROM allocations WHERE account=? AND case_id=? AND window=? AND resource=? AND state IN ('reserved','spent')",
                               (*self.key(ctx), window, resource)).fetchone()[0]
    def reserve(self, ctx, reservation, window, resource, amount):
        nonempty(reservation); integer(amount)
        if ctx.role not in AGENTS: raise AccessDenied('agent reservation role required')
        with self.transaction():
            self.current(ctx, active=True)
            b = self.db.execute('SELECT capacity FROM budgets WHERE account=? AND case_id=? AND window=? AND resource=?',
                                (*self.key(ctx), window, resource)).fetchone()
            if b is None or self.budget_used(ctx, window, resource) + amount > b[0]: raise Conflict('shared budget exceeded or undefined')
            self.db.execute('INSERT INTO allocations VALUES(?,?,?,?,?,?,?,?)',
                            (*self.key(ctx), reservation, ctx.role, window, resource, amount, 'reserved'))
    def settle(self, ctx, reservation, actual):
        self.controller(ctx); integer(actual)
        with self.transaction():
            self.current(ctx)
            r = self.db.execute('SELECT * FROM allocations WHERE account=? AND case_id=? AND id=?',
                                (*self.key(ctx), reservation)).fetchone()
            if not r or r['state'] != 'reserved': raise Conflict('reservation not open')
            overrun=actual>r['amount']
            self.db.execute('UPDATE allocations SET amount=?,state=? WHERE account=? AND case_id=? AND id=?',
                            (actual, 'spent', *self.key(ctx), reservation))
            self.event(ctx, 'budget_overrun' if overrun else 'budget_settled', {'id': reservation, 'actual': actual})
            return {'actual':actual,'overrun':overrun,'remaining':self.db.execute('SELECT capacity FROM budgets WHERE account=? AND case_id=? AND window=? AND resource=?',(*self.key(ctx),r['window'],r['resource'])).fetchone()[0]-self.budget_used(ctx,r['window'],r['resource'])}

    def plan_run(self, ctx, operation_id, idempotency_key, payload, expected_revision, effect_id=None):
        if ctx.role not in AGENTS: raise AccessDenied('agent role required')
        nonempty(operation_id); nonempty(idempotency_key); hashed = digest(payload)
        # The host may supply a stable business-effect identity, independent of attempt keys.
        effect_id=hashed if effect_id is None else nonempty(effect_id)
        with self.transaction():
            self.current(ctx, expected_revision, active=True)
            old = self.db.execute('SELECT * FROM runs WHERE account=? AND case_id=? AND idem=?',
                                  (*self.key(ctx), idempotency_key)).fetchone()
            if old:
                if old['payload_hash'] != hashed or old['role'] != ctx.role or old['effect_id'] != effect_id: raise Conflict('idempotency key reused for different request or effect')
                return dict(old)
            duplicate=self.db.execute("SELECT id FROM runs WHERE account=? AND case_id=? AND effect_id=? AND state IN ('planned','running','awaiting_review','unknown','cancel_requested','succeeded','late_result')",
                                      (*self.key(ctx),effect_id)).fetchone()
            if duplicate:raise Conflict('business effect already pending or possibly executed; reconcile before another attempt')
            self.db.execute('INSERT INTO runs(account,case_id,id,role,idem,payload_hash,revision,state,result,effect_id) VALUES(?,?,?,?,?,?,?,?,?,?)',
                            (*self.key(ctx), operation_id, ctx.role, idempotency_key, hashed, expected_revision, 'planned', None,effect_id))
            return self.run(ctx, operation_id)
    def run(self, ctx, operation_id):
        self.current(ctx)
        r = self.db.execute('SELECT * FROM runs WHERE account=? AND case_id=? AND id=?',
                            (*self.key(ctx), operation_id)).fetchone()
        if not r or (ctx.role != 'controller' and ctx.role != r['role']): raise AccessDenied('operation unavailable')
        return dict(r)
    def start_run(self, ctx, operation_id):
        with self.transaction():
            r = self.run(ctx, operation_id)
            self.current(ctx, r['revision'], active=True)
            if r['state'] != 'planned': raise Conflict('run cannot dispatch twice; reconcile unknown outcomes')
            self.db.execute('UPDATE runs SET state=? WHERE account=? AND case_id=? AND id=?',
                            ('running', *self.key(ctx), operation_id))
    def unknown_run(self, ctx, operation_id):
        self.controller(ctx)
        with self.transaction():
            r = self.run(ctx, operation_id)
            if r['state'] not in {'running', 'cancel_requested'}: raise Conflict('not an in-flight run')
            self.db.execute('UPDATE runs SET state=? WHERE account=? AND case_id=? AND id=?',
                            ('unknown', *self.key(ctx), operation_id))
    def reconcile_run(self, ctx, operation_id, outcome, evidence_ref):
        self.controller(ctx); nonempty(evidence_ref)
        if outcome not in {'succeeded', 'failed', 'not_executed'}: raise ValueError('explicit external outcome required')
        with self.transaction():
            r = self.run(ctx, operation_id)
            if r['state'] != 'unknown': raise Conflict('only unknown operation needs reconciliation')
            self.db.execute('UPDATE runs SET state=?,result=? WHERE account=? AND case_id=? AND id=?',
                            (outcome, canonical({'evidence_ref': evidence_ref}), *self.key(ctx), operation_id))
            self.event(ctx, 'run_reconciled', {'id': operation_id, 'outcome': outcome})
    def finish_run(self, ctx, operation_id, result):
        self.controller(ctx)
        if not isinstance(result, dict) or set(result) != {'artifact_ids'} or not isinstance(result['artifact_ids'], list):
            raise ValueError('store result as artifact references, not untracked private bodies')
        with self.transaction():
            r = self.run(ctx, operation_id)
            if r['state'] not in {'running', 'awaiting_review', 'cancel_requested'}: raise Conflict('cannot overwrite terminal or unknown outcome')
            current = self.current(ctx)
            for item in result['artifact_ids']:
                artifact=self.artifact(ctx,item)
                if artifact['state']!='current':raise Conflict('result artifact not accepted and current')
            state = 'succeeded' if r['revision'] == current['revision'] and current['state'] == 'active' and r['state'] in {'running', 'awaiting_review'} else 'late_result'
            self.db.execute('UPDATE runs SET state=?,result=? WHERE account=? AND case_id=? AND id=?',
                            (state, canonical(result), *self.key(ctx), operation_id))
            self.event(ctx, state, {'id': operation_id})
            return state

    def await_review(self, ctx, operation_id, artifact_id):
        """Persist a known completed proposal without claiming its adoption or effect."""
        self.controller(ctx); nonempty(artifact_id)
        with self.transaction():
            r = self.run(ctx, operation_id)
            self.current(ctx, r['revision'], active=True)
            artifact = self.artifact(ctx, artifact_id)
            if r['state'] != 'running' or artifact['state'] != 'proposed' or artifact['role'] != r['role']:
                raise Conflict('current owned proposal and running operation required')
            self.db.execute('UPDATE runs SET state=?,result=? WHERE account=? AND case_id=? AND id=?',
                            ('awaiting_review', canonical({'artifact_ids': [artifact_id]}), *self.key(ctx), operation_id))
            self.event(ctx, 'proposal_ready_for_review', {'id': operation_id, 'artifact_id': artifact_id})
            return 'awaiting_review'

    def preserve_late_proposal(self, ctx, operation_id, artifact_id, kind, body, dependencies):
        """Keep completed old-version work without making it current or reopening a case."""
        self.controller(ctx); nonempty(artifact_id)
        if not isinstance(dependencies, dict) or not dependencies:
            raise ValueError('explicit original dependency pins required')
        encoded = canonical(body)
        with self.transaction():
            run = self.run(ctx, operation_id)
            if run['state'] not in {'running', 'cancel_requested'}:
                raise Conflict('late proposal requires its original in-flight run')
            if kind not in ARTIFACT_KINDS.get(run['role'], set()):
                raise AccessDenied('late artifact kind not owned by producer')
            self.db.execute('INSERT INTO artifacts VALUES(?,?,?,?,?,?,?,?,?,?)',
                            (*self.key(ctx), artifact_id, run['role'], kind, encoded,
                             digest(body), canonical(dependencies), 'stale', run['revision']))
            self.db.execute('UPDATE runs SET state=?,result=? WHERE account=? AND case_id=? AND id=?',
                            ('late_result', canonical({'artifact_ids': [artifact_id]}),
                             *self.key(ctx), operation_id))
            self.event(ctx, 'late_proposal_preserved', {'id': operation_id, 'artifact_id': artifact_id})
            return 'late_result'
    def pause(self, ctx):
        self.controller(ctx)
        with self.transaction():
            self.current(ctx)
            self.db.execute('UPDATE cases SET state=? WHERE account=? AND id=?', ('paused', *self.key(ctx)))
            self.db.execute("UPDATE runs SET state=CASE WHEN state='planned' THEN 'cancelled' ELSE 'cancel_requested' END WHERE account=? AND case_id=? AND state IN ('planned','running')", self.key(ctx))
            self.db.execute('UPDATE grants SET active=0 WHERE account=? AND case_id=?', self.key(ctx))
            self.event(ctx, 'paused', {})
    def resume(self, ctx):
        self.controller(ctx)
        with self.transaction():
            self.current(ctx)
            self.db.execute('UPDATE cases SET state=? WHERE account=? AND id=?', ('active', *self.key(ctx)))
            self.event(ctx, 'resumed', {})

    def record_proof(self, ctx, proof_id, task, actor, assistance, passed, evidence_ref):
        self.controller(ctx); nonempty(proof_id); nonempty(evidence_ref)
        if actor not in {'user', 'ai'} or assistance not in {'none', 'hint', 'draft', 'full'} or type(passed) is not bool:
            raise ValueError('explicit actor, assistance and boolean result required')
        if not isinstance(task,dict) or not isinstance(task.get('prompt'),str) or not task['prompt'].strip():
            raise ValueError('task must contain its actual prompt and conditions')
        hashed = digest({k:v for k,v in task.items() if k not in {'id','task_id','title','name'}})
        with self.transaction():
            self.current(ctx)
            duplicate = self.db.execute('SELECT 1 FROM proofs WHERE account=? AND case_id=? AND task_hash=?',
                                        (*self.key(ctx), hashed)).fetchone()
            independent = actor == 'user' and assistance == 'none' and passed and not duplicate
            assessment = 'candidate_independent_performance' if independent else 'assisted_or_repeated_or_not_passed'
            self.db.execute('INSERT INTO proofs VALUES(?,?,?,?,?,?,?,?,?)',
                            (*self.key(ctx), proof_id, hashed, actor, assistance, int(passed), evidence_ref, assessment))
            return {'assessment': assessment, 'semantic_novelty_verified': False,
                    'human_capability_gain_certified': False}
    def learning_route(self, bottleneck, independent_gap_confirmed):
        if type(independent_gap_confirmed) is not bool: raise ValueError('explicit gap flag required')
        if bottleneck not in {'capability', 'permission', 'opportunity', 'resource', 'unknown'}: raise ValueError('invalid bottleneck')
        return 'learning' if bottleneck == 'capability' and independent_gap_confirmed else 'breakthrough'

    def user_view(self, ctx):
        self.controller(ctx); r = self.current(ctx)
        facts = {f['id']: json.loads(f['body']) for f in self.db.execute("SELECT * FROM facts WHERE account=? AND case_id=? AND state='active'", self.key(ctx))}
        artifacts = self.db.execute("SELECT id,kind FROM artifacts WHERE account=? AND case_id=? AND state='current'", self.key(ctx)).fetchall()
        if r['state'] == 'paused':
            return {'目标': facts.get('goal'), '状态': '已暂停', '已保留成果': [a['id'] for a in artifacts], '下一步': None}
        return {'目标': facts.get('goal'), '状态': '进行中', '已保留成果': [a['id'] for a in artifacts],
                '下一步': facts.get('next_action'), '待核对': facts.get('critical_unknown')}
