"""Read-only audit of companion method identities, resources and conditional handoffs."""
import hashlib
import json
from pathlib import Path
import re


def audit(root):
    read = lambda file: json.loads((root / 'references' / file).read_text(encoding='utf-8'))
    sha = lambda text: hashlib.sha256(text.encode('utf-8')).hexdigest()
    rows, modules = read('registry.json'), read('modules.json')
    release, contracts = read('companion-release.json'), read('companion-method-contracts.json')
    sources, phases = read('companion-source-conversion.json'), read('phases.json')
    names = {r['name'] for r in rows}
    errors = []
    if len(rows) != len(names) or names != set(modules) or names != set(contracts['contracts']):
        errors.append('method identities or contract coverage differ')
    flat = [n for items in phases.values() for n in items]
    if len(flat) != len(names) or set(flat) != names:
        errors.append('phase membership missing or duplicated')
    resource_count = 0
    edited = set(release['updated_existing_methods'] + release['new_concept_methods'])
    checked_links = 0
    for row in rows:
        name, module = row['name'], modules[row['name']]
        if sha(module['instructions']) != row['skill_sha256'] or module['skill_sha256'] != row['skill_sha256']:
            errors.append(name + ': main digest mismatch')
        item = contracts['contracts'][name]
        if item['body_sha256'] != row['skill_sha256'] or any(n not in names for n in item['next_methods']):
            errors.append(name + ': stale interface or unknown next method')
        for key, value in module['resources'].items():
            resource_count += 1
            if sha(value['text']) != value['sha256']:
                errors.append(name + ': resource digest mismatch: ' + key)
        if name in edited:
            # The original historical bodies may contain archive pointers; check the
            # actual current companion entry and the local files used to save it.
            candidates = list(root.parent.glob('skill-*/SKILL.md')) + [root.parent / name / 'SKILL.md']
            current = [p for p in candidates if p.is_file() and re.search(r'^name:\s*' + re.escape(name) + r'\s*$', p.read_text(), re.M)]
            if not current:
                errors.append(name + ': current personal main missing')
                continue
            main_path = current[0]
            if sha(main_path.read_text()) != row['standalone_main_sha256']:
                errors.append(name + ': current personal main differs from release')
            for target in re.findall(r'\]\(([^)]+)\)', main_path.read_text()):
                target = target.split('#', 1)[0]
                if not target or '://' in target or target.startswith('mailto:'):
                    continue
                checked_links += 1
                if not (main_path.parent / target).is_file():
                    errors.append(name + ': missing current main link: ' + target)
    for source in sources['sources']:
        if source['disposition'] == 'candidate_not_adopted':
            continue
        if not source['project_methods'] or any(n not in names for n in source['project_methods']):
            errors.append(source['source_id'] + ': missing project responsibility')
    if release['method_count'] != len(names):
        errors.append('release count differs from catalog')
    if sum(s['disposition'] == 'candidate_not_adopted' for s in sources['sources']) != 7:
        errors.append('candidate reading boundary lost')
    return {'version': release['version'], 'method_count': len(names),
            'updated_existing_count': len(release['updated_existing_methods']),
            'new_method_count': len(release['new_concept_methods']),
            'resource_entries_checked': resource_count, 'current_entry_links_checked': checked_links,
            'source_rows': len(sources['sources']), 'unadopted_candidates': 7,
            'errors': errors, 'passed': not errors,
            'scope': 'file and interface integrity only; not execution or real-user effect certification'}


if __name__ == '__main__':
    result = audit(Path(__file__).resolve().parents[1])
    print(json.dumps(result, ensure_ascii=False, indent=2))
    raise SystemExit(0 if result['passed'] else 1)
