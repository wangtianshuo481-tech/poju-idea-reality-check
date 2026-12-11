"""Project reference data, verify a reversible local import, or build a catalog package."""

import argparse
from base64 import b64encode
from collections import Counter
from contextlib import closing
from datetime import datetime, timezone
from gzip import GzipFile
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import sqlite3


ROOT = Path(__file__).resolve().parents[1]
SCHEMA = ROOT / 'drizzle/0025_reference_library.sql'
SAMPLE = ROOT / 'lib/server/review-reference-snapshot.json'
ITEM_FIELDS = (
    'kind', 'id', 'rev', 'hash', 'state', 'batch_id', 'seen_batch',
    'search', 'facets', 'data', 'created_at', 'updated_at',
)
BATCH_FIELDS = ('id', 'label', 'digest', 'operator', 'state', 'started_at', 'finished_at', 'report')
KINDS = {'jp_school', 'jp_lab', 'jp_source'}
STATES = {'active', 'alias', 'retired', 'superseded'}
INDEX = "CREATE VIRTUAL TABLE ref_catalog_fts USING fts5(kind UNINDEXED, id UNINDEXED, search, tokenize='trigram')"
PACKAGE_CHUNK_ROWS = 80
PACKAGE_CHUNK_BYTES = 512 * 1024


class ImportConflict(ValueError):
    pass


class ImportCanceled(RuntimeError):
    pass


def connect(path, *, readonly=False):
    db = sqlite3.connect(path.resolve().as_uri() + '?mode=' + ('ro' if readonly else 'rw'), uri=True)
    db.row_factory = sqlite3.Row
    return db


def create(path):
    with path.open('xb'):
        pass
    return connect(path)


def encode(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':'), allow_nan=False)


def reference_rows(db, table, fields, order):
    return db.execute(f"SELECT {','.join(fields)} FROM {table} ORDER BY {','.join(order)}").fetchall()


def catalog_read(db):
    items = reference_rows(db, 'ref_items', ITEM_FIELDS, ITEM_FIELDS[:3])
    used = {r[k] for r in items for k in ('batch_id', 'seen_batch')}
    batches = [r for r in reference_rows(db, 'ref_batches', BATCH_FIELDS, ('id',)) if r['id'] in used]
    if not items or {r['id'] for r in batches} != used or any(r['state'] != 'finished' for r in batches):
        raise ImportConflict('catalog must have rows and their completed origin batches')
    if any(r['kind'] not in KINDS or r['state'] not in STATES for r in items):
        raise ImportConflict('unrecognized reference kind or state')
    active = {(r['kind'], r['id']) for r in items if r['state'] == 'active'}
    latest = {}
    for row in items:
        row_data = json.loads(row['data'])
        if row['rev'] < 1 or sha256(encode(row_data).encode()).hexdigest() != row['hash']:
            raise ImportConflict(f"reference hash/revision mismatch: {row['kind']}/{row['id']}@{row['rev']}")
        if row['state'] == 'alias' and (row['kind'], row_data.get('mergedInto')) not in active:
            raise ImportConflict(f"unresolved reference alias: {row['kind']}/{row['id']}")
        if row['state'] == 'active' and row['kind'] == 'jp_lab' and ('jp_school', row_data.get('schoolCode')) not in active:
            raise ImportConflict(f"unresolved school for reference {row['id']}")
        key = (row['kind'], row['id'])
        previous = latest.get(key)
        if previous and previous['state'] != 'superseded':
            raise ImportConflict(f"multiple current revisions: {row['kind']}/{row['id']}")
        latest[key] = row
    return items, batches


def insert(db, table, fields, rows):
    names = ','.join(fields)
    placeholders = ','.join('?' for _ in fields)
    db.executemany(f'INSERT INTO {table} ({names}) VALUES ({placeholders})', rows)


def batch_projection(row):
    report = json.loads(row['report'])
    verified = report.get('parts', {}).get('skills', {})
    # Only numerical batch provenance, with no operator or per-item diagnostics.
    summary = {'parts': {'skills': {key: value for key, value in verified.items()
                                  if key in {'received', 'added', 'modified', 'unchanged', 'restored'}
                                  and type(value) is int}}} if 'received' in verified else {'parts': {}}
    label = '日本升学目录 · Skill 整理批次' if 'skills' in summary['parts'] else '日本升学目录 · 基础资料批次'
    return (row['id'], label, row['digest'], 'reference-catalog', row['state'],
            row['started_at'], row['finished_at'], encode(summary))


def export_catalog(source_path, output):
    with closing(connect(source_path, readonly=True)) as source:
        source.execute('BEGIN')
        items, batches = catalog_read(source)
    with closing(create(output)) as artifact:
        artifact.executescript(SCHEMA.read_text())
        with artifact:
            insert(artifact, 'ref_batches', BATCH_FIELDS, map(batch_projection, batches))
            insert(artifact, 'ref_items', ITEM_FIELDS, map(tuple, items))
    return len(items), len(batches)


def seed_sample(path, snapshot):
    batch_id = f"owner-review-reference-{snapshot['version']}"
    now = timestamp()
    report = {'parts': {'skills': {'received': sum('|skill|' in r['facets'] for r in snapshot['rows'])}}, 'partial': True}
    batch = (batch_id, '验收样本 · 日本升学资料', snapshot['version'], 'owner-review-snapshot', 'finished', now, now, encode(report))
    with closing(create(path)) as db:
        db.executescript(SCHEMA.read_text())
        with db:
            insert(db, 'ref_batches', BATCH_FIELDS, [batch])
            rows = (dict(row, state='active', batch_id=batch_id, seen_batch=batch_id) for row in snapshot['rows'])
            insert(db, 'ref_items', ITEM_FIELDS, (tuple(row[field] for field in ITEM_FIELDS) for row in rows))


def timestamp():
    return datetime.now(timezone.utc).isoformat(timespec='microseconds').replace('+00:00', 'Z')


def key(row):
    return (row['kind'], row['id'], row['rev'])


def stats(items):
    active = Counter(row['kind'] for row in items if row['state'] == 'active')
    states = Counter(row['state'] for row in items)
    skills = Counter()
    for row in items:
        if row['state'] == 'active' and isinstance(json.loads(row['data']).get('skill'), dict):
            skills[row['kind']] += 1
    return {'active': dict(active), 'states': dict(states), 'skills': dict(skills), 'total': len(items)}


def import_catalog(target_path, catalog_path, *, cancel_after=None):
    with closing(connect(catalog_path, readonly=True)) as catalog:
        catalog.execute('BEGIN')
        items, batches = catalog_read(catalog)
    by_key = {key(row): row for row in items}
    digest = sha256(encode([tuple(row) for row in items]).encode()).hexdigest()
    receipt = f'local-reference-snapshot-{digest}'
    with closing(connect(target_path)) as target, target:
        target.execute('BEGIN IMMEDIATE')
        existing = reference_rows(target, 'ref_items', ITEM_FIELDS, ITEM_FIELDS[:3])
        same_fields = ('hash', 'state', 'search', 'facets', 'data', 'created_at', 'updated_at')
        for row in existing:
            incoming = by_key.get(key(row))
            if not incoming or any(incoming[field] != row[field] for field in same_fields):
                raise ImportConflict(f'local catalog conflict: {key(row)}')
        existing_keys = {key(row) for row in existing}
        missing = [row for row in items if key(row) not in existing_keys]
        cached_batches = {row['id']: row for row in reference_rows(target, 'ref_batches', BATCH_FIELDS, ('id',))}
        receipt_row = cached_batches.get(receipt)
        for row in batches:
            same = cached_batches.get(row['id'])
            if same and tuple(same) != tuple(row):
                raise ImportConflict('local origin batch conflicts with projected batch')
        if receipt_row and (missing or receipt_row['digest'] != digest or any(row['id'] not in cached_batches for row in batches)):
            raise ImportConflict('local import receipt does not match the catalog')
        if receipt_row:
            bad = target.execute("""SELECT 1 FROM (
                SELECT kind,id,search FROM ref_items WHERE state='active'
                EXCEPT SELECT kind,id,search FROM ref_catalog_fts
            ) LIMIT 1""").fetchone()
            if bad or target.execute('SELECT count(*) FROM ref_catalog_fts').fetchone()[0] != sum(r['state'] == 'active' for r in items):
                raise ImportConflict('local full-text index conflicts with the catalog')
            return {'added': 0, 'exact': len(existing), 'receipt': receipt, 'digest': digest, 'replayed': True}
        insert(target, 'ref_batches', BATCH_FIELDS, (tuple(row) for row in batches if row['id'] not in cached_batches))
        if cancel_after is not None:
            insert(target, 'ref_items', ITEM_FIELDS, map(tuple, missing[:cancel_after]))
            raise ImportCanceled('canceled before publishing the isolated candidate')
        insert(target, 'ref_items', ITEM_FIELDS, map(tuple, missing))
        target.execute(INDEX)
        target.execute("INSERT INTO ref_catalog_fts(kind,id,search) SELECT kind,id,search FROM ref_items WHERE state='active'")
        summary = stats(items)
        skill_count = sum(summary['skills'].values())
        added_skills = sum(stats(missing)['skills'].values())
        report = {
            'parts': {'skills': {'received': skill_count, 'added': added_skills, 'unchanged': skill_count - added_skills}},
            'coverage': '已导入完整的来源快照。学校和研究室覆盖程度以各条资料的证据标记为准。',
            'counts': {k: {'active': n} for k, n in summary['active'].items()},
            'partial': False,
            'snapshotDigest': digest,
        }
        now = timestamp()
        insert(target, 'ref_batches', BATCH_FIELDS, [(receipt, '日本升学目录 · 隔离导入核对', digest, 'local-reference-snapshot',
                                                     'finished', now, now, encode(report))])
        return {'added': len(missing), 'exact': len(existing), 'receipt': receipt, 'digest': digest, 'replayed': False}


def inspect(path):
    with closing(connect(path, readonly=True)) as db:
        rows = reference_rows(db, 'ref_items', ITEM_FIELDS, ITEM_FIELDS[:3])
        batches = reference_rows(db, 'ref_batches', BATCH_FIELDS, ('id',))
        tables = {r[0] for r in db.execute("SELECT name FROM sqlite_schema WHERE type='table'")}
        index_count = db.execute('SELECT count(*) FROM ref_catalog_fts').fetchone()[0] if 'ref_catalog_fts' in tables else 0
        return {**stats(rows), 'batches': len(batches), 'indexed': index_count,
                'plainTables': sorted(name for name in tables if not name.startswith('ref_catalog_fts_')),
                'digest': sha256(encode([list(map(tuple, rows)), list(map(tuple, batches))]).encode()).hexdigest()}


def backup(source, output):
    with closing(connect(source, readonly=True)) as src, closing(create(output)) as dest:
        src.backup(dest)


def verify(source, workdir):
    workdir.mkdir(parents=True, exist_ok=False)
    artifact, sample, target, conflict = (workdir / f'{n}.sqlite' for n in ('public-catalog', 'before', 'candidate', 'conflict'))
    items, origin_batches = export_catalog(source, artifact)
    seed_sample(sample, json.loads(SAMPLE.read_text()))
    backup(sample, target)
    before = inspect(target)
    try:
        import_catalog(target, artifact, cancel_after=100)
    except ImportCanceled:
        canceled = inspect(target)
    else:
        raise RuntimeError('cancellation was not honored')
    if before != canceled:
        raise RuntimeError('canceled import did not restore the sample')
    backup(sample, conflict)
    with closing(connect(conflict)) as db, db:
        db.execute("UPDATE ref_items SET hash=? WHERE rowid=(SELECT min(rowid) FROM ref_items)", ('0' * 64,))
    conflict_before = inspect(conflict)
    try:
        import_catalog(conflict, artifact)
    except ImportConflict as error:
        conflict_error = str(error)
    else:
        raise RuntimeError('mismatched incoming reference was not rejected')
    if conflict_before != inspect(conflict):
        raise RuntimeError('conflict changed the target')
    imported = import_catalog(target, artifact)
    after = inspect(target)
    replay = import_catalog(target, artifact)
    if after != inspect(target) or not replay['replayed']:
        raise RuntimeError('replay changed the target')
    with closing(connect(target, readonly=True)) as db:
        match_count = db.execute("SELECT count(*) FROM ref_catalog_fts WHERE ref_catalog_fts MATCH '光物性'").fetchone()[0]
        if not match_count:
            raise RuntimeError('isolated reference index could not find 光物性')
    evidence = {'before': before, 'after': after, 'projection': {'items': items, 'originBatches': origin_batches}, 'import': imported,
                'replay': replay, 'cancelRollback': canceled == before, 'conflictUnchanged': True,
                'conflict': conflict_error, 'ftsJapaneseMatch': match_count}
    (workdir / 'result.json').write_text(json.dumps(evidence, ensure_ascii=False, indent=2) + '\n')
    return evidence


def catalog_counts(items):
    lab_kinds = Counter(json.loads(row['data'])['cardKind'] for row in items
                        if row['kind'] == 'jp_lab' and row['state'] == 'active')
    result = stats(items)
    result['records'] = result.pop('total')
    result['labKinds'] = dict(lab_kinds)
    return result


def gzip_bytes(data):
    buffer = BytesIO()
    with GzipFile(fileobj=buffer, filename='', mode='wb', compresslevel=9, mtime=0) as zipped:
        zipped.write(data)
    return buffer.getvalue()


def pack_catalog(source, output, module_dir=None):
    with closing(connect(source, readonly=True)) as db:
        db.execute('BEGIN')
        items, batches = catalog_read(db)
    snapshot = json.loads(SAMPLE.read_text())
    baseline = [dict(row, state='active') for row in snapshot['rows']]
    item_by_key = {key(row): row for row in items}
    for row in baseline:
        incoming = item_by_key.get(key(row))
        if not incoming or any(incoming[field] != value for field, value in row.items()):
            raise ImportConflict(f'release baseline is absent or changed in the catalog: {key(row)}')
    output.mkdir(parents=True, exist_ok=False)
    (output / 'chunks').mkdir()
    if module_dir is not None:
        module_dir.mkdir(parents=True, exist_ok=False)
        (module_dir / 'chunks').mkdir()
    chunks = []
    for seq, start in enumerate(range(0, len(items), PACKAGE_CHUNK_ROWS)):
        rows = [dict(row) for row in items[start:start + PACKAGE_CHUNK_ROWS]]
        plain = encode(rows).encode('utf-8')
        if len(plain) > PACKAGE_CHUNK_BYTES:
            raise ImportConflict(f'catalog chunk {seq} exceeds {PACKAGE_CHUNK_BYTES} bytes')
        gzip = gzip_bytes(plain)
        path = f'chunks/catalog-{seq:04}.json.gz'
        (output / path).write_bytes(gzip)
        if module_dir is not None:
            (module_dir / f'{path}.b64').write_bytes(b64encode(gzip))
        chunks.append({'seq': seq, 'path': path, 'count': len(rows), 'sha256': sha256(plain).hexdigest(),
                       'gzipSha256': sha256(gzip).hexdigest(), 'bytes': len(plain), 'gzipBytes': len(gzip)})

    ordered_digests = '\n'.join(f"{chunk['seq']}:{chunk['sha256']}" for chunk in chunks).encode('utf-8')
    versions = set()
    for row in items:
        skill = json.loads(row['data']).get('skill')
        if row['state'] == 'active' and isinstance(skill, dict):
            versions.add(skill['version'])
    if not versions:
        raise ImportConflict('catalog contains no structured Skill versions')
    safe_batches = [dict(zip(BATCH_FIELDS, batch_projection(batch), strict=True)) for batch in batches]
    for batch in safe_batches:
        del batch['operator']
    manifest = {
        'format': 'poju-ref-catalog-v1',
        'sourceVersion': max(versions),
        'baseline': {'batchId': f"owner-review-reference-{snapshot['version']}", 'counts': catalog_counts(baseline),
                     'rows': [{k: row[k] for k in ('kind', 'id', 'rev', 'hash')} for row in sorted(baseline, key=key)]},
        'counts': catalog_counts(items),
        'batches': safe_batches,
        'chunks': chunks,
        'aggregateSha256': sha256(ordered_digests).hexdigest(),
    }
    manifest_bytes = encode(manifest).encode('utf-8')
    manifest_sha = sha256(manifest_bytes).hexdigest()
    for directory in (output, module_dir):
        if directory is not None:
            (directory / 'manifest.json').write_bytes(manifest_bytes)
            (directory / 'manifest.sha256').write_text(manifest_sha + '\n', encoding='ascii')
    return {'manifestSha256': manifest_sha, 'aggregateSha256': manifest['aggregateSha256'], 'chunks': len(chunks),
            'plainBytes': sum(c['bytes'] for c in chunks), 'maxPlainBytes': max(c['bytes'] for c in chunks),
            'gzipBytes': sum(c['gzipBytes'] for c in chunks), 'maxGzipBytes': max(c['gzipBytes'] for c in chunks),
            'counts': manifest['counts'], 'baseline': manifest['baseline']['counts']}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', required=True, type=Path, help='existing reference snapshot, opened read-only')
    action = parser.add_mutually_exclusive_group(required=True)
    action.add_argument('--workdir', type=Path, help='new folder for the disposable candidate and evidence')
    action.add_argument('--package-dir', type=Path, help='new folder for the normalized, gzip-compressed catalog')
    parser.add_argument('--module-dir', type=Path, help='new optional folder for private, server-only base64 files')
    args = parser.parse_args()
    if args.module_dir and not args.package_dir:
        parser.error('--module-dir requires --package-dir')
    result = pack_catalog(args.source, args.package_dir, args.module_dir) if args.package_dir else verify(args.source, args.workdir)
    print(json.dumps(result, ensure_ascii=False, indent=2))
