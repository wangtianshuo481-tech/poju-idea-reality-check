#!/usr/bin/env python3
"""Local reference runtime. Creates artifacts and reconciles signed fixture events.

No function sends email, books a meeting, submits a form, or connects an account.
Production adapters must implement the provider-specific authentication boundary.
"""
from __future__ import annotations

import argparse
import base64
import hashlib
import hmac
import io
import json
import mimetypes
import re
import sqlite3
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from email import policy
from pathlib import Path
from typing import Any

UTC = timezone.utc


def canonical(value: Any) -> bytes:
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':')).encode()


def fingerprint(value: Any) -> str:
    return hashlib.sha256(canonical(value)).hexdigest()


def timestamp(value: str) -> datetime:
    dt = datetime.fromisoformat(value.replace('Z', '+00:00'))
    if dt.tzinfo is None or dt.utcoffset() is None:
        raise ValueError('A timestamp must include its UTC offset; do not infer the user timezone')
    return dt.astimezone(UTC)


def qualify(rules: list[dict[str, Any]], now: str, deadline: str | None = None) -> dict[str, Any]:
    """A hard false blocks; missing evidence stays unknown, never becomes eligible."""
    timestamp(now)
    if deadline and timestamp(now) > timestamp(deadline):
        return {'status': 'closed', 'reason': 'deadline_passed', 'rules': rules}
    if not rules:
        return {'status': 'unknown', 'reason': 'no_eligibility_evidence', 'rules': []}
    for rule in rules:
        if type(rule.get('satisfied')) not in (bool, type(None)):
            raise ValueError('Rule satisfied must be true, false, or null')
        if not rule.get('name'):
            raise ValueError('Each eligibility rule needs a name')
    if any(r.get('required', True) and r.get('satisfied') is False for r in rules):
        status = 'blocked'
    elif any(r.get('required', True) and (r.get('satisfied') is None or not r.get('source')) for r in rules):
        status = 'unknown'
    else:
        status = 'eligible_on_recorded_rules'
    return {'status': status, 'rules': rules, 'not_proof_of_submission': True}


def capacity_slots(windows: list[dict], busy: list[dict], minutes: int,
                   before_buffer: int = 0, after_buffer: int = 0,
                   now: str | None = None) -> list[dict]:
    """Subtract observed busy intervals. Does not schedule, invite, or claim support."""
    if minutes <= 0 or before_buffer < 0 or after_buffer < 0:
        raise ValueError('Durations must be positive and buffers nonnegative')
    earliest = timestamp(now) if now else None
    blocks = []
    for b in busy:
        start, end = timestamp(b['start']), timestamp(b['end'])
        if end <= start:
            raise ValueError('Busy interval must have positive duration')
        blocks.append((start - timedelta(minutes=before_buffer), end + timedelta(minutes=after_buffer)))
    available = []
    for w in windows:
        start, end = timestamp(w['start']), timestamp(w['end'])
        if end <= start:
            raise ValueError('Availability window must have positive duration')
        if earliest:
            start = max(start, earliest)
        parts = [(start, end)] if start < end else []
        for bs, be in blocks:
            next_parts = []
            for ps, pe in parts:
                if be <= ps or bs >= pe:
                    next_parts.append((ps, pe))
                else:
                    if ps < bs:
                        next_parts.append((ps, min(pe, bs)))
                    if be < pe:
                        next_parts.append((max(ps, be), pe))
            parts = next_parts
        available.extend(parts)
    # Merge overlapping windows so one physical slot is not counted twice.
    merged = []
    for start, end in sorted(available):
        if merged and start <= merged[-1][1]:
            merged[-1] = (merged[-1][0], max(merged[-1][1], end))
        else:
            merged.append((start, end))
    return [{'start': a.isoformat(), 'end': (a + timedelta(minutes=minutes)).isoformat(),
             'available_until': b.isoformat(), 'status': 'candidate_not_booked'}
            for a, b in merged if (b - a).total_seconds() >= minutes * 60]


def _ical_text(value: str) -> str:
    return str(value).replace('\\', '\\\\').replace('\n', '\\n').replace(';', '\\;').replace(',', '\\,')


def _fold_ical(line: str) -> str:
    lines, current = [], ''
    for char in line:
        if len((current + char).encode()) > 75:
            lines.append(current)
            current = ' ' + char
        else:
            current += char
    lines.append(current)
    return '\r\n'.join(lines)


def _write_versioned(path: Path, data: bytes) -> Path:
    """Reuse identical bytes and never overwrite an existing or user-edited file."""
    candidate = path
    suffix = hashlib.sha256(data).hexdigest()[:10]
    attempt = 0
    while True:
        try:
            with candidate.open('xb') as handle:
                handle.write(data)
            return candidate
        except FileExistsError:
            if candidate.read_bytes() == data:
                return candidate
            attempt += 1
            candidate = path.with_name(f'{path.stem}-{suffix}' + (f'-{attempt}' if attempt > 1 else '') + path.suffix)


def make_artifact(kind: str, payload: dict, output_dir: str | Path) -> dict:
    """Produce real editable local files, while leaving external execution separate."""
    out = Path(output_dir)
    out.mkdir(parents=True, exist_ok=True)
    name = payload.get('filename', kind)
    if not re.fullmatch(r'[\w.-]{1,100}', name) or name in {'.', '..'}:
        raise ValueError('Use a simple filename without directory components')
    attachments = []
    if kind == 'email':
        total = 0
        for descriptor in payload.get('attachments', []):
            source_path = Path(descriptor['path'])
            data = source_path.read_bytes()  # Explicit host-approved file only, no directory scanning.
            filename = descriptor.get('filename', source_path.name)
            if not re.fullmatch(r'[^/\\\r\n]{1,160}', filename):
                raise ValueError('Invalid attachment filename')
            total += len(data)
            if total > payload.get('max_attachment_bytes', 10 * 1024 * 1024):
                raise ValueError('Attachments exceed this preparation budget')
            mime = mimetypes.guess_type(filename)[0] or 'application/octet-stream'
            attachments.append((filename, data, mime))
    attachment_versions = [{'filename': name, 'sha256': hashlib.sha256(data).hexdigest()}
                           for name, data, _ in attachments]
    uid = fingerprint({'kind': kind, 'payload': payload, 'attachment_versions': attachment_versions})
    if kind == 'email':
        message = EmailMessage(policy=policy.SMTP)
        for key, source in [('From', 'sender'), ('To', 'recipient'), ('Subject', 'subject')]:
            if not payload.get(source) or any(c in payload[source] for c in '\r\n'):
                raise ValueError(f'Missing or invalid {source}')
            message[key] = payload[source]
        if not payload.get('body'):
            raise ValueError('An email needs its current complete body')
        message['Message-ID'] = f'<{uid[:24]}@draft.invalid>'
        message.set_content(payload['body'])
        for filename, content, mime in attachments:
            maintype, subtype = mime.split('/', 1)
            message.add_attachment(content, maintype=maintype, subtype=subtype, filename=filename)
        if attachments:
            message.set_boundary('poju_' + uid[:32])
        path = _write_versioned(out / f'{name}.eml', message.as_bytes())
        request = {'provider': 'gmail', 'operation': 'drafts.create', 'method': 'POST',
                   'endpoint': 'https://gmail.googleapis.com/gmail/v1/users/me/drafts',
                   'request': {'message': {'raw': base64.urlsafe_b64encode(message.as_bytes()).decode().rstrip('=')}},
                   'status': 'prepared_not_sent'}
        companion = _write_versioned(out / f'{name}.gmail-request.json', json.dumps(request, ensure_ascii=False, indent=2).encode())
        files = [path, companion]
    elif kind == 'calendar':
        start, end = timestamp(payload['start']), timestamp(payload['end'])
        if end <= start:
            raise ValueError('An event needs a positive duration')
        created = timestamp(payload['created_at'])
        lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Poju//Prepared Calendar Artifact//EN',
                 'METHOD:PUBLISH', 'BEGIN:VEVENT', f'UID:{uid}@draft.invalid',
                 'DTSTAMP:' + created.strftime('%Y%m%dT%H%M%SZ'),
                 'DTSTART:' + start.strftime('%Y%m%dT%H%M%SZ'),
                 'DTEND:' + end.strftime('%Y%m%dT%H%M%SZ'),
                 'SUMMARY:' + _ical_text(payload['title']),
                 'DESCRIPTION:' + _ical_text(payload.get('description', '') + '\nPrepared file; not a confirmed booking.'),
                 'END:VEVENT', 'END:VCALENDAR']
        path = _write_versioned(out / f'{name}.ics', ('\r\n'.join(_fold_ical(line) for line in lines) + '\r\n').encode())
        files = [path]
    elif kind == 'document':
        title, sections = payload['title'], payload['sections']
        if not title or not sections or any(not s.get('heading') or not s.get('body') for s in sections):
            raise ValueError('A document needs a title and nonempty current sections')
        text = '# ' + title + '\n\n' + '\n\n'.join('## ' + s['heading'] + '\n\n' + s['body'] for s in sections)
        path = _write_versioned(out / f'{name}.md', text.encode())
        files = [path]
        try:
            from docx import Document
            from docx.shared import RGBColor
            from docx.oxml.ns import qn
            doc = Document()
            for style_name in ('Normal', 'Title', 'Heading 1', 'Heading 2', 'Heading 3'):
                style = doc.styles[style_name]
                style.font.color.rgb = RGBColor(0, 0, 0)
                properties = style._element.find(qn('w:pPr'))
                if properties is not None:
                    for border in list(properties.findall(qn('w:pBdr'))):
                        properties.remove(border)
            doc.add_heading(title, 0)
            for section in sections:
                doc.add_heading(section['heading'], 1)
                doc.add_paragraph(section['body'])
            buffer = io.BytesIO()
            doc.save(buffer)
            word = _write_versioned(out / f'{name}.docx', buffer.getvalue())
            files.append(word)
        except ImportError:
            pass  # Markdown is still an actual editable result, not a claimed DOCX.
    else:
        raise ValueError('Supported artifacts: email, calendar, document')
    return {'artifact_id': uid, 'status': 'prepared', 'external_effect': 'not_executed',
            'attachment_versions': attachment_versions,
            'files': [{'path': str(p.resolve()), 'sha256': hashlib.sha256(p.read_bytes()).hexdigest(),
                       'bytes': p.stat().st_size} for p in files]}


EVENT_TYPES = {
    'accepted', 'delivery_confirmed', 'bounced', 'auto_reply', 'human_reply', 'unsubscribed',
    'declined', 'booking_created', 'booking_cancelled', 'meeting_held', 'application_submitted',
    'application_received', 'application_approved', 'resource_received', 'task_claimed',
    'task_handoff_completed', 'task_cancelled', 'timeout', 'cancelled',
}

WORKFLOW_EVENTS = {
    'email': {'accepted', 'delivery_confirmed', 'bounced', 'auto_reply', 'human_reply',
              'unsubscribed', 'declined', 'timeout', 'cancelled'},
    'calendar': {'booking_created', 'booking_cancelled', 'meeting_held', 'timeout', 'cancelled'},
    'application': {'application_submitted', 'application_received', 'application_approved',
                    'resource_received', 'timeout', 'cancelled'},
    'support': {'task_claimed', 'task_handoff_completed', 'task_cancelled', 'timeout', 'cancelled'},
}


class ReceiptStore:
    """An isolated SQLite reference store with HMAC-authenticated fixture ingestion.

    The fixture HMAC is NOT an implementation of every vendor signature scheme.
    A production host must verify that vendor's real HTTP/API authentication first.
    """
    def __init__(self, path: str | Path, verification_key: bytes):
        if len(verification_key) < 16:
            raise ValueError('Use a verification key with at least 16 bytes')
        self.key = verification_key
        self.db = sqlite3.connect(str(path))
        self.db.row_factory = sqlite3.Row
        self.db.executescript('''
          CREATE TABLE IF NOT EXISTS actions (
            tenant TEXT, case_id TEXT, action_id TEXT, revision TEXT, fingerprint TEXT,
            channel TEXT, recipient TEXT, external_id TEXT, paused INTEGER DEFAULT 0,
            workflow TEXT DEFAULT 'email',
            PRIMARY KEY(tenant, case_id, action_id));
          CREATE TABLE IF NOT EXISTS events (
            tenant TEXT, case_id TEXT, action_id TEXT, event_id TEXT, kind TEXT,
            occurred_at TEXT, payload TEXT, is_test INTEGER,
            PRIMARY KEY(tenant, case_id, event_id));
          CREATE TABLE IF NOT EXISTS suppressions (
            tenant TEXT, channel TEXT, recipient TEXT, reason TEXT,
            PRIMARY KEY(tenant,channel,recipient));
        ''')
        columns = {row['name'] for row in self.db.execute('PRAGMA table_info(actions)')}
        if 'workflow' not in columns:
            with self.db:
                self.db.execute("ALTER TABLE actions ADD COLUMN workflow TEXT DEFAULT 'email'")

    def close(self):
        self.db.close()

    def register(self, context: dict, action_id: str, revision: str, channel: str,
                 recipient: str, artifact: dict, workflow: str = 'email') -> None:
        if not all([context.get('tenant'), context.get('case_id'), action_id, revision, channel, recipient]):
            raise ValueError('An action needs its host-owned scope, revision, channel and recipient')
        args = (context['tenant'], context['case_id'], action_id)
        if workflow not in WORKFLOW_EVENTS:
            raise ValueError('Declare the supported business workflow before registering an action')
        fp = fingerprint({'revision': revision, 'channel': channel, 'recipient': recipient,
                          'artifact': artifact, 'workflow': workflow})
        existing = self.db.execute('SELECT fingerprint FROM actions WHERE tenant=? AND case_id=? AND action_id=?', args).fetchone()
        if existing and existing['fingerprint'] != fp:
            raise ValueError('An action identity cannot be reused for a changed target or draft')
        with self.db:
            self.db.execute('INSERT OR IGNORE INTO actions(tenant,case_id,action_id,revision,fingerprint,channel,recipient,workflow) VALUES(?,?,?,?,?,?,?,?)',
                            (*args, revision, fp, channel, recipient, workflow))

    def bind_external_id(self, context: dict, action_id: str, external_id: str) -> None:
        if not external_id:
            raise ValueError('A real external operation identifier is required')
        action = self._action(context, action_id)
        if action['external_id'] and action['external_id'] != external_id:
            raise ValueError('Do not replace the original external operation identity')
        with self.db:
            self.db.execute('UPDATE actions SET external_id=? WHERE tenant=? AND case_id=? AND action_id=?',
                            (external_id, context['tenant'], context['case_id'], action_id))

    def _action(self, context: dict, action_id: str):
        row = self.db.execute('SELECT * FROM actions WHERE tenant=? AND case_id=? AND action_id=?',
                              (context['tenant'], context['case_id'], action_id)).fetchone()
        if not row:
            raise ValueError('Action is outside this host-owned scope or is unknown')
        return row

    def pause(self, context: dict, action_id: str) -> None:
        self._action(context, action_id)
        with self.db:
            self.db.execute('UPDATE actions SET paused=1 WHERE tenant=? AND case_id=? AND action_id=?',
                            (context['tenant'], context['case_id'], action_id))

    def ingest(self, context: dict, event: dict, signature: str) -> dict:
        expected = hmac.new(self.key, canonical(event), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(expected, signature):
            raise ValueError('Unverified event cannot change external facts')
        if event.get('tenant') != context['tenant'] or event.get('case_id') != context['case_id']:
            raise ValueError('Event scope does not match host scope')
        action = self._action(context, event['action_id'])
        if event.get('channel') != action['channel'] or event.get('recipient') != action['recipient']:
            raise ValueError('Event channel/recipient does not match original action')
        if not action['external_id'] or event.get('external_id') != action['external_id']:
            raise ValueError('Event must match the original observed external operation')
        if event.get('revision') != action['revision']:
            raise ValueError('Event revision does not match this immutable action')
        if not event.get('event_id') or event.get('kind') not in EVENT_TYPES:
            raise ValueError('Event identifier and supported semantic type are required')
        if event['kind'] not in WORKFLOW_EVENTS[action['workflow']]:
            raise ValueError('An event from another business workflow cannot advance this action')
        if type(event.get('is_test', False)) is not bool:
            raise ValueError('is_test must be an explicit boolean when provided')
        timestamp(event['occurred_at'])
        if event['kind'] == 'human_reply' and event.get('is_auto_reply') is not False:
            raise ValueError('A human reply must be distinguished from an automatic reply')
        args = (context['tenant'], context['case_id'], event['event_id'])
        prior = self.db.execute('SELECT payload FROM events WHERE tenant=? AND case_id=? AND event_id=?', args).fetchone()
        if prior and prior['payload'] != canonical(event).decode():
            raise ValueError('A repeated event identifier cannot replace different event content')
        with self.db:
            self.db.execute('INSERT OR IGNORE INTO events VALUES(?,?,?,?,?,?,?,?)',
                            (context['tenant'], context['case_id'], event['action_id'], event['event_id'],
                             event['kind'], event['occurred_at'], canonical(event).decode(), int(bool(event.get('is_test')))))
            if event['kind'] == 'unsubscribed' and not event.get('is_test', False):
                self.db.execute('INSERT OR REPLACE INTO suppressions VALUES(?,?,?,?)',
                                (context['tenant'], action['channel'], action['recipient'], 'recipient_unsubscribed'))
        return {'duplicate': bool(prior), **self.view(context, event['action_id'])}

    def view(self, context: dict, action_id: str) -> dict:
        action = self._action(context, action_id)
        rows = self.db.execute('SELECT * FROM events WHERE tenant=? AND case_id=? AND action_id=? ORDER BY occurred_at,event_id',
                               (context['tenant'], context['case_id'], action_id)).fetchall()
        facts = {r['kind'] for r in rows if not r['is_test']}
        recipient_stop = self.db.execute('SELECT reason FROM suppressions WHERE tenant=? AND channel=? AND recipient=?',
                                        (context['tenant'], action['channel'], action['recipient'])).fetchone()
        suppress = bool(action['paused']) or bool(recipient_stop) or bool(facts & {'unsubscribed', 'declined', 'cancelled', 'bounced'})
        return {'action_id': action_id, 'facts': sorted(facts),
                'test_event_count': sum(r['is_test'] for r in rows),
                'event_count': len(rows), 'future_contact_suppressed': suppress,
                'followup_requires_host_decision': True,
                'booking_current': 'booking_created' in facts and 'booking_cancelled' not in facts,
                'observed_human_reply': 'human_reply' in facts,
                'observed_meeting_held': 'meeting_held' in facts,
                'observed_resource_received': 'resource_received' in facts,
                'readiness': 'observations_available' if facts else 'prepared_or_unknown'}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('operation', choices=['artifact', 'capacity', 'qualify'])
    parser.add_argument('--input', required=True)
    parser.add_argument('--output-dir')
    args = parser.parse_args()
    data = json.loads(Path(args.input).read_text())
    if args.operation == 'artifact':
        if not args.output_dir:
            parser.error('artifact requires --output-dir')
        result = make_artifact(data['kind'], data['payload'], args.output_dir)
    elif args.operation == 'capacity':
        result = capacity_slots(**data)
    else:
        result = qualify(**data)
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
