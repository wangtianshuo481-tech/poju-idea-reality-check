#!/usr/bin/env python3
"""Extend the explicit, bounded client compatibility window from verified published archives."""
import argparse
import hashlib
import io
import json
import re
import tarfile
import zlib
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent / 'release-assets'
PROJECT = ROOT.parent
VALID = re.compile(r'_next/static/[\w./-]+\.(js|css)\Z')

def digest(data):
    return hashlib.sha256(data).hexdigest()

def checked_path(name):
    if not VALID.fullmatch(name) or '..' in Path(name).parts:
        raise ValueError('Unexpected client asset path')
    return name

def stored_archive(manifest):
    if not manifest.get('archiveParts'):
        return tarfile.open(ROOT / 'previous-client-assets.tar.gz')
    parts = manifest['archiveParts']
    if not isinstance(parts, list) or not 1 <= len(parts) <= 5:
        raise ValueError('Invalid archive parts')
    blobs = []
    for index, part in enumerate(parts, 1):
        if part['name'] != f'previous-client-assets.part-{index:02d}' or not 0 < part['size'] <= 20 * 1024 * 1024:
            raise ValueError('Invalid archive part')
        data = (ROOT / part['name']).read_bytes()
        if len(data) != part['size'] or digest(data) != part['sha256']:
            raise ValueError('Archive part checksum mismatch')
        blobs.append(data)
    return tarfile.open(fileobj=io.BytesIO(b''.join(blobs)))

def write_archive_parts(raw, manifest):
    if len(raw) > 5 * 18 * 1024 * 1024:
        raise ValueError('Compatibility archive exceeds the bounded part window')
    previous = manifest.get('archiveParts', [])
    manifest['archiveParts'] = []
    size = 18 * 1024 * 1024
    for index, offset in enumerate(range(0, len(raw), size), 1):
        name = f'previous-client-assets.part-{index:02d}'
        data = raw[offset:offset+size]
        (ROOT / name).write_bytes(data)
        manifest['archiveParts'].append({'name': name, 'size': len(data), 'sha256': digest(data)})
    for part in previous:
        if re.fullmatch(r'previous-client-assets.part-\d{2}', part['name']) and part['name'] not in {p['name'] for p in manifest['archiveParts']}:
            (ROOT / part['name']).unlink(missing_ok=True)
    (ROOT / 'previous-client-assets.tar.gz').unlink(missing_ok=True)

def active_graph(archive, decoded):
    """Reconstruct and validate roots + module closure; old retained files are not roots."""
    with tempfile.TemporaryDirectory(prefix='poju-current-graph-') as directory:
        folder = Path(directory)
        for name, data in decoded.items():
            output = folder / 'client' / name
            output.parent.mkdir(parents=True, exist_ok=True)
            output.write_bytes(data)
        for source, target in [('dist/client/.vite/manifest.json', 'client/.vite/manifest.json'), ('dist/server/vinext-client-assets.js', 'server/vinext-client-assets.js'), ('dist/server/__vite_rsc_assets_manifest.js', 'server/__vite_rsc_assets_manifest.js')]:
            entry = archive.getmember(source)
            if not entry.isfile() or entry.size > 2_000_000:
                raise ValueError('Invalid current-build metadata')
            output = folder / target
            output.parent.mkdir(parents=True, exist_ok=True)
            output.write_bytes(archive.extractfile(entry).read())
        # The one reviewed runtime-computed import uses the unchanged PDF reader asset.
        reader = archive.getmember('dist/client/readers/pdf.worker.min.mjs')
        if not reader.isfile() or reader.size > 8_000_000:
            raise ValueError('PDF runtime worker is missing')
        output = folder / 'client/readers/pdf.worker.min.mjs'
        output.parent.mkdir(parents=True, exist_ok=True)
        output.write_bytes(archive.extractfile(reader).read())
        result = subprocess.run(['node', str(PROJECT / 'scripts/current-client-assets.mjs'), '--client', str(folder / 'client'), '--server', str(folder / 'server')], cwd=PROJECT, capture_output=True, text=True, check=False)
        if result.returncode:
            raise ValueError('Current-build dependency graph is incomplete: ' + result.stderr[-1500:])
        graph = json.loads(result.stdout)
        if graph.get('captureFormat') != 2 or any(decoded.get(p) is None or digest(decoded[p]) != h for p, h in graph['files'].items()):
            raise ValueError('Current-build graph bytes mismatch')
        recorded = next((m for m in archive.getmembers() if m.name == 'dist/server/poju-current-client-assets.json'), None)
        if recorded:
            if not recorded.isfile() or recorded.size > 2_000_000:
                raise ValueError('Invalid recorded current graph')
            declared = json.loads(archive.extractfile(recorded).read())
            if declared.get('captureFormat') != 2 or declared.get('files') != graph['files'] or declared.get('graphSha256') != graph['graphSha256']:
                raise ValueError('Recorded current graph is stale or incomplete')
        graph['verifiedFrom'] = 'pre-retain-manifest-and-closure' if recorded else 'reconstructed-manifest-server-roots-and-closure'
        return graph

def capture(releases, rebase=False, active_graphs=False):
    manifest_path = ROOT / 'manifest.json'
    manifest = json.loads(manifest_path.read_text())
    assets = {}
    with stored_archive(manifest) as archive:
        for member in archive:
            name = checked_path(member.name)
            if not member.isfile() or member.size > 8_000_000:
                raise ValueError('Compatibility entries must be bounded regular files')
            data = archive.extractfile(member).read()
            if manifest['files'].get(name) != digest(data):
                raise ValueError('Existing compatibility hash mismatch')
            assets[name] = data
    if set(assets) != set(manifest['files']):
        raise ValueError('Existing compatibility manifest is incomplete')
    previous = dict(assets)
    if rebase or active_graphs:
        manifest['releases'] = []
        manifest['capturedReleases'] = []
        assets = {}
    captures = manifest.get('capturedReleases', [])
    for commit, expected_hash, path in releases:
        if not re.fullmatch(r'[0-9a-f]{40}', commit) or not re.fullmatch(r'[0-9a-f]{64}', expected_hash):
            raise ValueError('Exact source commit and archive SHA256 required')
        raw = Path(path).read_bytes()
        if digest(raw) != expected_hash:
            raise ValueError('Published archive SHA256 mismatch')
        files = {}
        decoded = {}
        with tarfile.open(fileobj=io.BytesIO(raw)) as archive:
            # HTTP gzip is a transport encoding. Preserve decoded immutable content in the next window.
            encoded = set()
            headers = next((m for m in archive.getmembers() if str(Path(m.name)) == 'dist/client/_headers'), None)
            if headers:
                if not headers.isfile() or headers.size > 64_000:
                    raise ValueError('Invalid asset headers')
                current = None
                for line in archive.extractfile(headers).read().decode('utf8').splitlines():
                    if not line or line.startswith('#'):
                        continue
                    if not line[0].isspace():
                        current = line.lstrip('/')
                    elif line.strip().lower().startswith('content-encoding:'):
                        if line.strip().lower() != 'content-encoding: gzip':
                            raise ValueError('Unsupported compatibility encoding')
                        name = checked_path(current or '')
                        if name in encoded:
                            raise ValueError('Duplicate compatibility encoding')
                        encoded.add(name)
                if len(encoded) > 95:
                    raise ValueError('Compatibility encoding window exceeded')
            for member in archive:
                path_name = str(Path(member.name))
                prefix = 'dist/client/'
                if not path_name.startswith(prefix + '_next/static/') or not path_name.endswith(('.js', '.css')):
                    continue
                name = checked_path(path_name[len(prefix):])
                if name in files:
                    raise ValueError('Duplicate published client asset')
                if not member.isfile() or member.size > 8_000_000:
                    raise ValueError('Published client entry must be a bounded regular file')
                data = archive.extractfile(member).read()
                if data.startswith(b'\x1f\x8b') and name not in encoded:
                    raise ValueError('Gzip client asset has no Content-Encoding declaration')
                if name in encoded:
                    decoder = zlib.decompressobj(16 + zlib.MAX_WBITS)
                    data = decoder.decompress(data, 8_000_001)
                    if len(data) > 8_000_000 or not decoder.eof or decoder.unused_data:
                        raise ValueError('Invalid or oversized encoded client asset')
                decoded[name] = data
                files[name] = digest(data)
            if encoded - files.keys():
                raise ValueError('Encoded client asset is missing from the archive')
            graph = active_graph(archive, decoded) if active_graphs else None
        if graph:
            files = graph['files']
        for name, value in files.items():
            if name in assets and assets[name] != decoded[name]:
                raise ValueError('Immutable client URL has different bytes')
            assets[name] = decoded[name]
        if not files:
            raise ValueError('Published archive has no client assets')
        captures = [x for x in captures if x['commit'] != commit]
        captures.append({'commit': commit, 'archiveSha256': expected_hash, 'files': files, **({'captureFormat': 2, 'graphSha256': graph['graphSha256'], 'rawBytes': graph['rawBytes'], 'resourceCount': graph['resourceCount'], 'verifiedFrom': graph['verifiedFrom'], 'metadata': graph['metadata']} if graph else {})})
        if commit not in manifest['releases']:
            manifest['releases'].append(commit)
    if rebase and not active_graphs and any(assets.get(name) != data for name, data in previous.items()):
        raise ValueError('Rebased published archives must include every currently retained asset unchanged')
    # Reviewed for v82's complete set; retain the finite archive byte/part limits as well.
    if len(manifest['releases']) > 5 or len(assets) > 4500:
        raise ValueError('Compatibility window limit reached; rebuild a reviewed bounded window')
    manifest['files'] = {name: digest(data) for name, data in sorted(assets.items())}
    if active_graphs:
        manifest['captureFormat'] = 2
        manifest['compatibilityPolicy'] = {'scope': 'current-build-js-css-graphs', 'maxReleases': 5, 'olderCachedPages': 'refresh-required', 'completePublishedArchives': 'preserved-in-release-packages-and-git-history'}
        manifest['retiredFiles'] = {name: digest(data) for name, data in sorted(previous.items()) if name not in assets}
    manifest['capturedReleases'] = captures
    manifest['requiredPreviousRelease'] = captures[-1]['commit']
    archive_path = ROOT / 'previous-client-assets.tar.gz'
    temporary = archive_path.with_suffix('.tmp')
    with tarfile.open(temporary, 'w:gz') as archive:
        for name, data in sorted(assets.items()):
            member = tarfile.TarInfo(name)
            member.size = len(data)
            member.mode = 0o644
            archive.addfile(member, io.BytesIO(data))
    write_archive_parts(temporary.read_bytes(), manifest)
    temporary.unlink()
    manifest_path.write_text(json.dumps(manifest, indent=2) + '\n')
    print(json.dumps({'retainedAssets': len(assets), 'capturedReleases': len(captures), 'requiredPreviousRelease': manifest['requiredPreviousRelease']}))

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--release', nargs=3, action='append', required=True, metavar=('COMMIT', 'SHA256', 'ARCHIVE'))
    parser.add_argument('--rebase', action='store_true', help='Rebase provenance to verified published archives without dropping any retained bytes')
    parser.add_argument('--active-graphs', action='store_true', help='Explicitly replace compatibility output with the reviewed, bounded current-build graphs of these releases; complete source publications remain archived')
    args = parser.parse_args()
    capture(args.release, args.rebase, args.active_graphs)
