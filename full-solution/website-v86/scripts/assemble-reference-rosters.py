#!/usr/bin/env python3
"""Reconcile checked university rosters with the shipped catalogue. This program does not fetch or write to D1."""

import argparse
import base64
import gzip
import hashlib
import json
import re
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit


ROOT = Path(__file__).resolve().parents[1]
PAYLOAD = ROOT / 'lib/server/unified/ref-catalog-payload'
SCHOOL = re.compile(r'F\d{12}')
DAY = re.compile(r'\d{4}-\d{2}-\d{2}')


def read(path):
    return json.loads(path.read_text(encoding='utf-8'))


def compact(text):
    return ''.join(unicodedata.normalize('NFKC', text).casefold().split())


def web_url(text):
    if not isinstance(text, str) or len(text) > 500:
        return None
    url = urlsplit(text)
    if url.scheme in ('http', 'https') and url.hostname and not url.username and not url.password:
        return text
    return None


def link_key(text):
    if not web_url(text):
        return ''
    url = urlsplit(text)
    path = re.sub(r'/index\.(html?|php)$', '/', url.path, flags=re.I).rstrip('/')
    return urlunsplit(('', url.hostname.removeprefix('www.'), path, url.query, ''))


def key_hash(text):
    return hashlib.sha256(text.encode()).hexdigest()[:16]


def baseline():
    schools = {}
    by_name, by_url = defaultdict(list), defaultdict(list)
    for path in sorted((PAYLOAD / 'chunks').glob('catalog-*.json.gz.b64')):
        for row in json.loads(gzip.decompress(base64.b64decode(path.read_bytes()))):
            if row['state'] != 'active':
                continue
            data = json.loads(row['data'])
            if row['kind'] == 'jp_school':
                schools[row['id']] = data
            elif row['kind'] == 'jp_lab' and data['cardKind'] == 'lab':
                code = data['schoolCode']
                entry = (row['id'], data)
                by_name[('lab', code, compact(data['name']))].append(entry)
                if data['evidence'] == 'official-detail':
                    by_url[(code, link_key(data['url']))].append(entry)
    for path in ('faculty-pilot.json', 'faculty-expansion.json'):
        for data in read(ROOT / 'lib/server' / path):
            code = data.get('schoolCode', 'F115110105046')
            prefix = 'niigata' if code == 'F115110105046' else code.lower()
            by_name[('faculty', code, compact(data['name']))].append((f"jp-faculty-{prefix}-{data['profileId']}", data))
    if len(schools) != 825:
        raise ValueError('The original national catalogue is incomplete.')
    return schools, by_name, by_url


def identity_audit(source, schools):
    code_file = source['schoolCodeRegistry']
    comparison = source['rawSchoolCodeCsvComparison']
    records = comparison['records']
    main = {r['code']: r for r in records if r['status'] == 'main'}
    historical = [r for r in records if r['status'] == 'ceased']
    if set(main) != set(schools) or any(row['name'] != schools[code]['name'] for code, row in main.items()):
        raise ValueError('The official active codes or canonical names differ from the shipped baseline. Audit those changes explicitly.')
    if len(records) != len(main) + len(historical) or len({r['code'] for r in records}) != len(records):
        raise ValueError('Duplicate or unexpected school-code rows.')
    registry = {'id': 'mext-f1-2026-05', 'title': code_file['name'], 'url': code_file['url'],
                'asOf': code_file['effectiveDate'], 'scope': '令和8年5月1日・暫定版 / F1 大学'}
    official_stats = source['schoolBasicStatistics']
    survey = {'id': 'mext-school-survey-2026', 'title': official_stats['name'], 'url': official_stats['url'],
              'asOf': official_stats['effectiveDate'], 'scope': '学校基本調査（速報）表2・大学'}
    scoped = [{'id': r['id'], 'title': r['label'], 'url': r['url'], 'asOf': r['asOf'], 'scope': r['scope']}
              for r in source['scopeSummaries']]
    corroborated = {r['code']: [m['source'] for m in r['matches']] for r in source['schoolEvidence']}
    verified = [{'code': code, 'officialName': r['name'], 'sourceIds': [registry['id'], *corroborated.get(code, [])],
                 'registration': {'since': r['effectiveOn'] or None, 'ceasedOn': None, 'successorCode': None}}
                for code, r in sorted(main.items())]
    history = [{'code': r['code'], 'name': r['name'], 'ceasedOn': r['ceasedOn'],
                'successorCode': r['successorCode'] or None,
                'successorName': main.get(r['successorCode'], {}).get('name')}
               for r in sorted(historical, key=lambda r: r['code'])]
    return {'officialTotal': {**{k: official_stats[k] for k in ('national', 'public', 'private', 'total')},
                              'asOf': survey['asOf'], 'source': survey},
            'registry': {'source': registry, 'dataUrl': code_file['csv'], 'sha256': comparison['sourceSha256'],
                         'registered': len(main), 'ceased': len(historical), 'unmatchedCodes': [], 'history': history},
            'sources': [registry, *scoped], 'verified': verified}


def assemble_scopes(raw, schools, by_name, by_url):
    # A shared, uniquely named lab can belong to several official listing scopes. An ambiguous homonym stays pending.
    names = defaultdict(set)
    for scope in raw:
        for entry in scope['entries']:
            names[(scope['kind'], scope['schoolCode'], compact(entry['name']))].add(link_key(entry.get('url')))
    prepared, ids = [], set()
    for scope in raw:
        code, kind, unit = (scope[k] for k in ('schoolCode', 'kind', 'unit'))
        source_url = web_url(scope['sourceUrl'])
        if not (SCHOOL.fullmatch(code) and code in schools and kind in ('lab', 'faculty') and unit
                and source_url and DAY.fullmatch(scope['checkedOn']) and scope['sourceTitle']):
            raise ValueError(f'Invalid roster source for {code} {unit}')
        if compact(scope['schoolName']) != compact(schools[code]['name']):
            raise ValueError(f'Source school does not match its official code: {scope["schoolName"]} / {code}')
        expected = scope['expected']
        if expected is not None and expected != len(scope['entries']):
            raise ValueError(f'Incomplete declared roster {code} {unit}')
        scope_id = f'{kind}-{code.lower()}-{key_hash(source_url + "|" + unit)}'
        if scope_id in ids:
            raise ValueError(f'Duplicate roster: {scope_id}')
        ids.add(scope_id)
        members = []
        for entry in scope['entries']:
            name = entry['name'].strip()
            identity = (kind, code, compact(name))
            listed_url = web_url(entry.get('url'))
            if not name or len(name) > 200 or (kind == 'faculty' and not entry.get('role')):
                raise ValueError(f'Invalid member: {code} {unit} {entry}')
            existing = by_name.get(identity, [])
            address = link_key(listed_url)
            direct = by_url.get((code, address), []) if kind == 'lab' and address and address != link_key(source_url) else []
            matched = {r[0] for r in direct}
            if not matched and len(existing) == 1 and len(names[identity]) == 1:
                # Only link a named institutional roster row to a same-school record when the source provenance agrees.
                old_id, data = existing[0]
                same = {link_key(data.get('url')), link_key(data.get('directoryUrl')), link_key(data.get('profileUrl'))}
                if link_key(source_url) in same or (address and address in same):
                    matched = {old_id}
            if len(matched) == 1:
                ref_id, status = next(iter(matched)), 'existing'
            elif matched or existing or len(names[identity]) != 1:
                ref_id, status = None, 'pending'
            else:
                ref_id, status = f'jp-{kind}-{code.lower()}-{key_hash(identity[2])}', 'new'
            member = {'name': name, 'refId': ref_id, 'match': status}
            if listed_url:
                member['url'] = listed_url
            for key in ('role', 'unit', 'romaji'):
                if entry.get(key):
                    member[key] = entry[key]
            members.append(member)
        prepared.append({'id': scope_id, 'schoolCode': code, 'schoolName': schools[code]['name'], 'unit': unit, 'kind': kind,
                         'source': {'title': scope['sourceTitle'], 'url': source_url, 'checkedOn': scope['checkedOn']},
                         'expected': expected, 'entries': members})
    return sorted(prepared, key=lambda r: (r['schoolCode'], r['kind'], r['unit']))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--identity', required=True, type=Path)
    parser.add_argument('--rosters', required=True, nargs='+', type=Path)
    parser.add_argument('--version', required=True)
    parser.add_argument('--checked-on', required=True)
    parser.add_argument('--out', required=True, type=Path)
    args = parser.parse_args()
    if not re.fullmatch(r'jp-rosters-[0-9]{8}-v[0-9]+', args.version) or not DAY.fullmatch(args.checked_on):
        parser.error('Use a versioned roster release and an ISO check date.')
    schools, by_name, by_url = baseline()
    identity = identity_audit(read(args.identity), schools)
    scopes = assemble_scopes([r for p in args.rosters for r in read(p)], schools, by_name, by_url)
    output = {'version': args.version, 'checkedOn': args.checked_on, 'scopes': scopes, 'identity': identity}
    args.out.write_text(json.dumps(output, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    new = {(r['kind'], e['refId']) for r in scopes for e in r['entries'] if e['match'] == 'new'}
    print(json.dumps({'universityMatches': identity['registry']['registered'], 'historicalCodes': identity['registry']['ceased'],
                      'rosterScopes': len(scopes), 'rosterSchools': len({r['schoolCode'] for r in scopes}),
                      'new': dict(Counter(k for k, _ in new)),
                      'scopeEntries': dict(Counter(e['match'] for r in scopes for e in r['entries']))}, ensure_ascii=False))


if __name__ == '__main__':
    main()
