"""Private goal/method cache reference. No identity authentication or tool execution.

The host must bind owner/space to its authenticated session. All loaded methods
remain provisional references; persistence does not certify their semantics.
"""
import argparse
import hashlib
import json
from pathlib import Path
import re
import sqlite3
from datetime import date, datetime, timezone


class Conflict(ValueError):
    pass


def encode(obj):
    return json.dumps(obj, ensure_ascii=False, sort_keys=True, separators=(',', ':'))


def digest(obj):
    return hashlib.sha256(encode(obj).encode('utf-8')).hexdigest()


def identifier(value):
    if not isinstance(value, str) or not re.fullmatch(r'[a-z0-9][a-z0-9-]{0,95}', value):
        raise ValueError('invalid stable identifier')
    return value


def string_list(value, field, required=True):
    if not isinstance(value, list) or (required and not value) or any(not isinstance(x, str) or not x.strip() for x in value):
        raise ValueError('invalid list: ' + field)


def validate_pack(pack):
    if not isinstance(pack, dict) or pack.get('schema_version') != '1.0':
        raise ValueError('pack schema_version must be 1.0')
    if set(pack) - {'schema_version', 'pack_id', 'goal', 'context_refs', 'capabilities', 'methods'}:
        raise ValueError('unexpected pack fields; keep facts and credentials outside methods')
    identifier(pack.get('pack_id'))
    if not isinstance(pack.get('goal'), str) or not pack['goal'].strip():
        raise ValueError('goal required')
    refs = pack.get('context_refs')
    if not isinstance(refs, list) or any(not isinstance(x, dict) or set(x) != {'ref', 'revision'} or not isinstance(x['ref'], str) or not x['ref'] or not isinstance(x['revision'], str) or not x['revision'] for x in refs):
        raise ValueError('context refs require ref and revision only')
    methods = pack.get('methods')
    caps = pack.get('capabilities')
    if not isinstance(methods, list) or not isinstance(caps, list) or not caps:
        raise ValueError('methods list and nonempty capabilities required')
    keys, warnings = set(), []
    fields = {'method_key', 'title', 'summary', 'triggers', 'tags', 'inputs', 'outputs', 'steps', 'constraints', 'tool_requirements', 'evidence'}
    for m in methods:
        if not isinstance(m, dict) or set(m) != fields:
            raise ValueError('method fields do not match contract')
        key = identifier(m['method_key'])
        if key in keys:
            raise ValueError('duplicate method key')
        keys.add(key)
        for f in ['title', 'summary']:
            if not isinstance(m[f], str) or not m[f].strip():
                raise ValueError(f + ' required')
        if len(m['summary']) > 320:
            raise ValueError('method summary exceeds 320 characters')
        for f in ['triggers', 'inputs', 'outputs', 'constraints']:
            string_list(m[f], f)
        for f in ['tags', 'tool_requirements']:
            string_list(m[f], f, required=False)
        evidence = m['evidence']
        if not isinstance(evidence, list):
            raise ValueError('evidence must be a list')
        sources = {}
        for e in evidence:
            required = {'id', 'source_ref', 'locator', 'read_status', 'reuse_basis', 'checked_at', 'review_after', 'volatility'}
            if not isinstance(e, dict) or set(e) != required or not all(isinstance(e.get(f), str) and e[f] for f in ['id', 'source_ref', 'locator']):
                raise ValueError('invalid evidence record')
            if e['id'] in sources:
                raise ValueError('duplicate evidence id')
            if e['read_status'] not in ['read', 'partial', 'abstract', 'snippet', 'unavailable'] or e['reuse_basis'] not in ['owned_material', 'license', 'public_summary', 'unknown'] or e['volatility'] not in ['stable', 'dynamic']:
                raise ValueError('invalid evidence status')
            for f in ['checked_at', 'review_after']:
                if e[f] is not None:
                    if not isinstance(e[f], str):
                        raise ValueError('source date must be ISO string or null')
                    date.fromisoformat(e[f])
            sources[e['id']] = e
            if e['reuse_basis'] == 'unknown':
                warnings.append(key + ':reuse_basis_unresolved:' + e['id'])
        steps = m['steps']
        if not isinstance(steps, list) or not steps:
            raise ValueError('nonempty method steps required')
        step_ids = set()
        for s in steps:
            if not isinstance(s, dict) or set(s) != {'id', 'instruction', 'source_ids', 'origin'} or not isinstance(s['id'], str) or not s['id'] or not isinstance(s['instruction'], str) or not s['instruction'].strip():
                raise ValueError('invalid method step')
            if s['id'] in step_ids:
                raise ValueError('duplicate step id')
            step_ids.add(s['id'])
            string_list(s['source_ids'], 'source_ids', required=False)
            if any(x not in sources for x in s['source_ids']):
                raise ValueError('step has unknown evidence')
            if s['origin'] not in ['adapted', 'original_proposal'] or (s['origin'] == 'adapted' and not s['source_ids']):
                raise ValueError('step origin and attribution required')
            for x in s['source_ids']:
                if sources[x]['read_status'] not in ['read', 'partial']:
                    warnings.append(key + ':step_source_not_read:' + x)
    cap_keys = set()
    for c in caps:
        if not isinstance(c, dict) or set(c) != {'key', 'goal_need', 'method_key', 'status'}:
            raise ValueError('invalid capability')
        identifier(c['key'])
        if c['key'] in cap_keys or not isinstance(c['goal_need'], str) or not c['goal_need']:
            raise ValueError('duplicate capability or missing need')
        cap_keys.add(c['key'])
        if c['method_key'] is not None and c['method_key'] not in keys:
            raise ValueError('capability method not present')
        if c['status'] not in ['candidate', 'ready_to_try', 'needs_evidence', 'not_applicable']:
            raise ValueError('invalid capability status')
        if c['method_key'] is None and c['status'] == 'ready_to_try':
            raise ValueError('missing method cannot be ready_to_try')
    return sorted(set(warnings))


class GoalPackStore:
    def __init__(self, path):
        path = Path(path)
        path.parent.mkdir(parents=True, exist_ok=True)
        self.db = sqlite3.connect(str(path))
        self.db.row_factory = sqlite3.Row
        self.db.executescript('''
        CREATE TABLE IF NOT EXISTS method_versions (
          owner TEXT, space TEXT, method_key TEXT, version INTEGER, sha TEXT, body TEXT,
          PRIMARY KEY(owner,space,method_key,version));
        CREATE TABLE IF NOT EXISTS method_heads (
          owner TEXT, space TEXT, method_key TEXT, version INTEGER, retired INTEGER DEFAULT 0,
          PRIMARY KEY(owner,space,method_key));
        CREATE TABLE IF NOT EXISTS pack_versions (
          owner TEXT, space TEXT, pack_id TEXT, version INTEGER, sha TEXT, manifest TEXT,
          PRIMARY KEY(owner,space,pack_id,version));
        CREATE TABLE IF NOT EXISTS pack_heads (
          owner TEXT, space TEXT, pack_id TEXT, version INTEGER,
          PRIMARY KEY(owner,space,pack_id));
        CREATE TABLE IF NOT EXISTS observations (
          id INTEGER PRIMARY KEY, owner TEXT, space TEXT, method_key TEXT, version INTEGER,
          kind TEXT, outcome TEXT, observation TEXT, source_ref TEXT, observed_at TEXT);
        ''')

    def close(self):
        self.db.close()

    @staticmethod
    def identity(owner, space):
        # Namespace validation is not authentication: a real host must bind these.
        if not all(isinstance(v, str) and v.strip() and len(v) <= 128 for v in [owner, space]):
            raise ValueError('host owner and space required')

    def save(self, owner, space, pack, expected_version=0, expected_methods=None):
        self.identity(owner, space)
        if type(expected_version) is not int or expected_version < 0:
            raise ValueError('invalid expected version')
        warnings = validate_pack(pack)
        expected_methods = {} if expected_methods is None else expected_methods
        if not isinstance(expected_methods, dict) or any(not isinstance(k, str) or type(v) is not int or v < 0 for k, v in expected_methods.items()):
            raise ValueError('expected method versions must be nonnegative integers')
        pkey, sha = pack['pack_id'], digest(pack)
        try:
            self.db.execute('BEGIN IMMEDIATE')
            row = self.db.execute('SELECT v.* FROM pack_heads h JOIN pack_versions v USING(owner,space,pack_id,version) WHERE owner=? AND space=? AND pack_id=?', (owner, space, pkey)).fetchone()
            current = row['version'] if row else 0
            if row and row['sha'] == sha:
                self.db.rollback()
                return {'pack_id': pkey, 'version': current, 'idempotent': True, 'state': 'stored_private_draft', 'warnings': warnings, 'executed': False}
            if current != expected_version:
                raise Conflict('pack version changed')
            bindings = []
            for m in pack['methods']:
                key, msha = m['method_key'], digest(m)
                head = self.db.execute('SELECT v.*, h.retired FROM method_heads h JOIN method_versions v USING(owner,space,method_key,version) WHERE owner=? AND space=? AND method_key=?', (owner, space, key)).fetchone()
                mv = head['version'] if head else 0
                if not head or head['sha'] != msha:
                    if head and expected_methods.get(key) != mv:
                        raise Conflict('method version changed or not acknowledged: ' + key)
                    mv += 1
                    self.db.execute('INSERT INTO method_versions VALUES(?,?,?,?,?,?)', (owner, space, key, mv, msha, encode(m)))
                    self.db.execute('INSERT INTO method_heads VALUES(?,?,?,?,?) ON CONFLICT(owner,space,method_key) DO UPDATE SET version=excluded.version', (owner, space, key, mv, int(head['retired']) if head else 0))
                bindings.append({'method_key': key, 'version': mv, 'sha': msha})
            version = current + 1
            manifest = {k: pack[k] for k in ['schema_version', 'pack_id', 'goal', 'context_refs', 'capabilities']}
            manifest['method_refs'] = bindings
            manifest['state'] = 'stored_private_draft'
            self.db.execute('INSERT INTO pack_versions VALUES(?,?,?,?,?,?)', (owner, space, pkey, version, sha, encode(manifest)))
            self.db.execute('INSERT INTO pack_heads VALUES(?,?,?,?) ON CONFLICT(owner,space,pack_id) DO UPDATE SET version=excluded.version', (owner, space, pkey, version))
            self.db.commit()
            return {'pack_id': pkey, 'version': version, 'idempotent': False, 'state': 'stored_private_draft', 'method_refs': bindings, 'warnings': warnings, 'executed': False}
        except Exception:
            self.db.rollback()
            raise

    @staticmethod
    def checks(method, as_of, available_tools):
        day = date.fromisoformat(as_of)
        flags = ['current_context_check_required', 'semantic_validity_not_certified']
        for e in method['evidence']:
            if e['volatility'] == 'dynamic':
                flags.append('recheck_dynamic_source:' + e['id'])
            if e['review_after'] is not None and date.fromisoformat(e['review_after']) <= day:
                flags.append('source_review_due:' + e['id'])
            if e['checked_at'] is None or date.fromisoformat(e['checked_at']) > day:
                flags.append('source_date_unresolved:' + e['id'])
            if e['read_status'] not in ['read', 'partial']:
                flags.append('source_not_read:' + e['id'])
            if e['reuse_basis'] == 'unknown':
                flags.append('reuse_basis_unresolved:' + e['id'])
        if available_tools is None and method['tool_requirements']:
            flags.append('tools_not_checked')
        elif available_tools is not None:
            flags.extend('missing_tool:' + t for t in method['tool_requirements'] if t not in available_tools)
        return sorted(set(flags))

    def search(self, owner, space, terms, as_of, available_tools=None, limit=10):
        self.identity(owner, space)
        string_list(terms, 'search terms')
        date.fromisoformat(as_of)
        if type(limit) is not int or not 1 <= limit <= 100:
            raise ValueError('invalid limit')
        rows = self.db.execute('SELECT v.* FROM method_heads h JOIN method_versions v USING(owner,space,method_key,version) WHERE owner=? AND space=? AND retired=0', (owner, space)).fetchall()
        matches = []
        for r in rows:
            m = json.loads(r['body'])
            text = ' '.join([m['method_key'], m['title'], m['summary'], *m['tags'], *m['triggers']]).casefold()
            hits = [t for t in terms if t.casefold() in text]
            if not hits:
                continue
            matches.append({'method_key': m['method_key'], 'version': r['version'], 'sha': r['sha'], 'title': m['title'], 'summary': m['summary'], 'matched_terms': hits, 'source_checks': self.checks(m, as_of, available_tools), 'state': 'stored_private_draft', 'executed': False})
        return sorted(matches, key=lambda x: (-len(x['matched_terms']), x['method_key']))[:limit]

    def load(self, owner, space, key, version, as_of, available_tools=None):
        self.identity(owner, space)
        if type(version) is not int or version < 1:
            raise ValueError('positive method version required')
        head = self.db.execute('SELECT version,retired FROM method_heads WHERE owner=? AND space=? AND method_key=?', (owner, space, key)).fetchone()
        if not head or head['retired']:
            raise KeyError('method unavailable in current namespace')
        if head['version'] != version:
            raise Conflict('method version is no longer current; reselect')
        row = self.db.execute('SELECT * FROM method_versions WHERE owner=? AND space=? AND method_key=? AND version=?', (owner, space, key, version)).fetchone()
        m = json.loads(row['body'])
        return {'method': m, 'version': version, 'sha': row['sha'], 'source_checks': self.checks(m, as_of, available_tools), 'executed': False, 'tool_authority_granted': False}

    def manifest(self, owner, space, pack_id):
        self.identity(owner, space)
        row = self.db.execute('SELECT v.manifest FROM pack_heads h JOIN pack_versions v USING(owner,space,pack_id,version) WHERE owner=? AND space=? AND pack_id=?', (owner, space, pack_id)).fetchone()
        if not row:
            raise KeyError('pack unavailable in current namespace')
        return json.loads(row['manifest'])

    def observe(self, owner, space, key, version, kind, outcome, observation, source_ref=None):
        self.identity(owner, space)
        if type(version) is not int or version < 1:
            raise ValueError('positive method version required')
        if kind not in ['user_report', 'observed_output', 'provided_receipt'] or outcome not in ['success', 'failure', 'uncertain'] or not isinstance(observation, str) or not observation.strip():
            raise ValueError('explicit observation kind/outcome/text required')
        if kind == 'provided_receipt' and not source_ref:
            raise ValueError('receipt reference required; authenticity must be checked by host')
        if not self.db.execute('SELECT 1 FROM method_versions WHERE owner=? AND space=? AND method_key=? AND version=?', (owner, space, key, version)).fetchone():
            raise KeyError('method unavailable in current namespace')
        with self.db:
            row = self.db.execute('INSERT INTO observations(owner,space,method_key,version,kind,outcome,observation,source_ref,observed_at) VALUES(?,?,?,?,?,?,?,?,?)', (owner, space, key, version, kind, outcome, observation, source_ref, datetime.now(timezone.utc).isoformat()))
        return {'observation_id': row.lastrowid, 'method_promoted': False, 'external_action_triggered': False}

    def set_retired(self, owner, space, key, retired=True):
        self.identity(owner, space)
        if type(retired) is not bool:
            raise ValueError('retired must be boolean')
        with self.db:
            cur = self.db.execute('UPDATE method_heads SET retired=? WHERE owner=? AND space=? AND method_key=?', (int(retired), owner, space, key))
        if cur.rowcount != 1:
            raise KeyError('method unavailable in current namespace')
        return {'method_key': key, 'retired': retired}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--db', required=True)
    parser.add_argument('--owner', required=True)
    parser.add_argument('--space', required=True)
    sub = parser.add_subparsers(dest='command', required=True)
    save = sub.add_parser('save'); save.add_argument('--input', required=True); save.add_argument('--expected-version', type=int, default=0); save.add_argument('--expected-methods', default='{}')
    search = sub.add_parser('search'); search.add_argument('--term', action='append', required=True); search.add_argument('--as-of', required=True); search.add_argument('--tool', action='append'); search.add_argument('--limit', type=int, default=10)
    load = sub.add_parser('load'); load.add_argument('--key', required=True); load.add_argument('--version', type=int, required=True); load.add_argument('--as-of', required=True); load.add_argument('--tool', action='append')
    manifest = sub.add_parser('manifest'); manifest.add_argument('--pack-id', required=True)
    retire = sub.add_parser('retire'); retire.add_argument('--key', required=True)
    args = parser.parse_args()
    store = GoalPackStore(args.db)
    try:
        if args.command == 'save':
            result = store.save(args.owner, args.space, json.loads(Path(args.input).read_text()), args.expected_version, json.loads(args.expected_methods))
        elif args.command == 'search':
            result = store.search(args.owner, args.space, args.term, args.as_of, args.tool, args.limit)
        elif args.command == 'load':
            result = store.load(args.owner, args.space, args.key, args.version, args.as_of, args.tool)
        elif args.command == 'manifest':
            result = store.manifest(args.owner, args.space, args.pack_id)
        else:
            result = store.set_retired(args.owner, args.space, args.key)
        print(json.dumps(result, ensure_ascii=False, indent=2))
    finally:
        store.close()


if __name__ == '__main__':
    try:
        main()
    except (ValueError, KeyError, sqlite3.Error, OSError) as exc:
        print(json.dumps({'state': 'not_completed', 'error': str(exc), 'executed': False}, ensure_ascii=False))
        raise SystemExit(2)
