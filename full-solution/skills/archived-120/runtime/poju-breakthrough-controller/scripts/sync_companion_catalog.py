"""Rebuild the Poju companion catalog from its existing personal methods.

No network, model calls, account operations, scheduling or external actions.
Run only while deliberately editing the personal methods checkout. Existing
historical supplements remain in the bundled method bodies and resources.
"""
import argparse
import csv
import hashlib
import json
from pathlib import Path
import re

VERSION = '2026-11-28.companion-v2'
OVERLAY = '\n\n## 陪伴接续：当前固定版本\n'
NEW_NAMES = ['poju-choose-companion-intervention', 'poju-reconnect-after-interruption']


def sha(value):
    return hashlib.sha256(value.encode('utf-8')).hexdigest()


def read_json(path):
    return json.loads(path.read_text(encoding='utf-8'))


def write_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


def name_of(path):
    match = re.search(r'^name:\s*([a-z0-9-]+)\s*$', path.read_text(encoding='utf-8'), re.M)
    return match.group(1) if match else None


def resolve(root):
    found = {}
    # Reconciled personal directories take precedence over old preparation copies.
    for path in sorted(root.glob('skill-*/SKILL.md')):
        name = name_of(path)
        if name:
            if name in found:
                raise ValueError('duplicate reconciled personal method: ' + name)
            found[name] = path.parent
    for path in sorted(root.glob('*/SKILL.md')):
        name = name_of(path)
        if name and name not in found and path.parent.name == name:
            found[name] = path.parent
    return found


def collect_resources(path):
    resources = {}
    for folder in ['references', 'scripts', 'assets']:
        for file in sorted((path / folder).rglob('*')) if (path / folder).exists() else []:
            if not file.is_file() or '__pycache__' in file.parts:
                continue
            if file.suffix in {'.pyc', '.db', '.sqlite', '.sqlite3'}:
                continue
            key = file.relative_to(path).as_posix()
            # The bundle is read through the method loader, never recursively embedded.
            if key == 'references/modules.json':
                continue
            try:
                content = file.read_text(encoding='utf-8')
            except UnicodeDecodeError:
                continue
            resources[key] = {'text': content, 'sha256': sha(content)}
    return resources


def source_conversion(rows, available):
    out = []
    for source in rows:
        source = dict(source)
        names = []
        for short in re.split(r'[;,；,]', source.get('existing_skill_mapping', '')):
            short = short.strip()
            name = short if short.startswith('poju-') else 'poju-' + short
            if name in available:
                names.append(name)
        if source['id'] in {'E02', 'T11', 'T12', 'G04', 'M01'}:
            names.append(NEW_NAMES[0])
        if source['id'] in {'E07', 'E08', 'G02', 'G06', 'T02', 'T06', 'T07'}:
            names.append(NEW_NAMES[1])
        candidate = source.get('category') == '待补核候选' or source['id'].startswith('C')
        source.update(
            source_id='companion-20261128:' + source['id'],
            project_methods=list(dict.fromkeys(names)),
            disposition='candidate_not_adopted' if candidate else 'mechanism_reference',
            implementation='project-authored procedures and interfaces; no upstream code copied',
            permissions_inherited=False,
            evidence_of_product_effect=False,
        )
        out.append(source)
    return out


def contract(row, module, sources):
    name, phase = row['name'], row.get('phase', 'support')
    phase_outputs = {
        'diagnose': '有依据的工作判断、竞争解释、会改变下一步的观察',
        'paths': '改变具体条件的候选路线、真实依赖与可用起步成果',
        'decide': '本人底线内的比较、取舍与投入或等待条件',
        'act': '可编辑成果、当前动作与完成或停止信号',
        'learn': '与原任务相关的帮助、本人表现及按需迁移观察',
        'method': '带来源、异常、适用范围和版本的个人方法草案',
        'review': '实际变化、代价、未知与局部修订',
        'research': '来源及读取层级、阶段或机制记录与当前使用边界',
        'orchestrate': '当前请求的主责、实际交接与下一触发',
        'integrate': '可核的版本、依赖、执行层与检查结果',
        'support': '本职责所需的支持、资料或工程产物',
    }
    defaults = {
        'diagnose': ['poju-design-breakthrough-moves', 'poju-deliver-next-step'],
        'paths': ['poju-compare-options', 'poju-deliver-next-step'],
        'decide': ['poju-deliver-next-step'],
        'act': ['poju-review-outcomes'],
        'learn': ['poju-deliver-next-step', 'poju-test-independent-performance'],
        'method': ['poju-provision-avatar-skills', 'poju-review-outcomes'],
        'review': ['poju-revalidate-dependent-results', NEW_NAMES[0]],
        'research': ['poju-verify-evidence', 'poju-link-case-mechanisms'],
        'orchestrate': ['poju-deliver-next-step', 'poju-review-outcomes'],
        'integrate': ['poju-orchestrate-skill-system'],
        'support': ['poju-orchestrate-skill-system'],
    }
    specific = {
        NEW_NAMES[0]: ['poju-deliver-next-step', NEW_NAMES[1], 'poju-restore-action-capacity'],
        NEW_NAMES[1]: ['poju-deliver-next-step', 'poju-revalidate-dependent-results', NEW_NAMES[0]],
        'poju-build-learning-loop': ['poju-test-independent-performance', 'poju-deliver-next-step'],
        'poju-compose-personal-methods': ['poju-provision-avatar-skills', 'poju-test-task-transfer'],
        'poju-research-history-ladder': ['poju-build-stage-corpus', 'poju-compile-breakthrough-formulas'],
        'poju-build-active-options': ['poju-build-support-network', 'poju-build-adoption-path'],
        'poju-build-adoption-path': ['poju-deliver-next-step', 'poju-review-outcomes'],
        'poju-coordinate-avatars': ['poju-restore-working-order', 'poju-deliver-next-step'],
    }
    linked = [s['source_id'] for s in sources if name in s['project_methods'] and s['disposition'] != 'candidate_not_adopted']
    return {
        'name': name, 'phase': phase, 'audience': row.get('audience', 'user'),
        'purpose': row.get('description', row.get('title', name)),
        'input': ['current_request', 'goal_and_context_version', 'authorized_relevant_materials', 'existing_artifact_refs', 'known_constraints_and_unknowns'],
        'output': phase_outputs.get(phase, phase_outputs['support']),
        'write_scope': 'business_proposal_and_owned_artifacts_only; host validates facts, identity, adoption and external actions',
        'next_methods': [n for n in specific.get(name, defaults.get(phase, defaults['support'])) if n != name],
        'invoke_next_when': 'only when the current task has a concrete unresolved dependency or useful requested next step',
        'changed_context': 'poju-revalidate-dependent-results',
        'interrupted_user': NEW_NAMES[1],
        'proactive_choice': NEW_NAMES[0],
        'failed_or_unknown_execution': 'poju-recover-skill-runs',
        'stop': ['user_paused_this_case', 'current_request_satisfied', 'no_useful_new_work', 'capacity_or_authorized_scope_exceeded'],
        'source_ids': linked, 'body_sha256': module['skill_sha256'],
        'entry_read_resources': [k for k in module.get('resources', {}) if k in {
            'references/companion-operation.md', 'references/companion-runtime.md',
            'references/intervention-policy.md', 'references/reconnection.md',
            'references/source-to-method.md'}],
        'runtime_verified_for_all_cases': False, 'real_world_effect_verified': False,
    }


def build(catalog_root, skills_root, sources_csv=None):
    if (catalog_root / 'references/emotion-habit-release.json').is_file():
        from sync_emotion_habit_catalog import build as build_current
        return build_current(catalog_root, skills_root, sources_csv)
    paths = resolve(skills_root)
    registry_file = catalog_root / 'references/registry.json'
    modules_file = catalog_root / 'references/modules.json'
    registry, modules = read_json(registry_file), read_json(modules_file)
    names = {r['name'] for r in registry}
    old_count = len(names)
    for name, title in zip(NEW_NAMES, ['选择合适的陪伴帮助', '中断后重新接着走']):
        if name not in names:
            main = (paths[name] / 'SKILL.md').read_text(encoding='utf-8')
            desc = re.search(r'^description:\s*(.+)$', main, re.M).group(1).strip('"')
            registry.append({'name': name, 'title': title, 'description': desc,
                             'phase': 'orchestrate', 'audience': 'user', 'kind': 'project_method',
                             'permissions': 'instruction_only', 'entry_mode': 'independent_personal_skill',
                             'independent_copy': True, 'keywords': [title], 'source': None,
                             'result_use': 'proposal_or_business_payload; host authorization remains required'})
            modules[name] = {'instructions': main, 'resources': {}}
    if len(registry) != len({r['name'] for r in registry}):
        raise ValueError('duplicate method identity')
    available = {r['name'] for r in registry}
    source_path = catalog_root / 'references/companion-source-conversion.json'
    if sources_csv:
        with sources_csv.open(encoding='utf-8-sig', newline='') as stream:
            sources = source_conversion(list(csv.DictReader(stream)), available)
        write_json(source_path, {'version': VERSION, 'source_count': len(sources), 'sources': sources})
    else:
        sources = read_json(source_path)['sources']
    changed = []
    for row in registry:
        name = row['name']
        if name not in modules:
            raise ValueError('missing bundled method: ' + name)
        module = modules[name]
        path = paths.get(name)
        if path:
            main = (path / 'SKILL.md').read_text(encoding='utf-8')
            # Append only the current operational additions, never discard retained old content.
            companion_marker = '\n## 陪伴式推进与协同：当前操作入口\n'
            extras = main[main.index(companion_marker):] if companion_marker in main else ''
            if extras or name in NEW_NAMES:
                old = module['instructions'].split(OVERLAY)[0]
                base = main.split(companion_marker)[0] if extras else main
                if name in NEW_NAMES:
                    body = main
                elif old.rstrip() == base.rstrip() or old.rstrip() == main.rstrip():
                    body = main
                else:
                    # Keep stronger historical snapshots; explicit current addition takes precedence locally.
                    body = old + OVERLAY + extras.strip() + '\n'
                module['instructions'] = body
                module['base_current_instructions_sha256'] = sha(main)
                module['resources'].update(collect_resources(path))
                row.update(version=VERSION, standalone_main_sha256=sha(main),
                           review_scope='authored companion procedures, source conversion and local checks; real-user effects untested',
                           independent_body_matches_bundle=(body == main),
                           bundle_content_scope='current companion additions plus preserved historical method supplements')
                changed.append(name)
        module['skill_sha256'] = sha(module['instructions'])
        row['skill_sha256'] = module['skill_sha256']
    phases = {}
    for row in registry:
        phases.setdefault(row.get('phase', 'support'), []).append(row['name'])
    write_json(registry_file, registry)
    write_json(catalog_root / 'references/phases.json', phases)
    routing_path = catalog_root / 'references/routing-policy.json'
    routing = read_json(routing_path)
    routing.update(companion_intervention=[NEW_NAMES[0]], reconnect=[NEW_NAMES[1]])
    write_json(routing_path, routing)
    orch = paths['poju-orchestrate-skill-system']
    write_json(orch / 'references/system_registry.json', registry)
    contracts = {r['name']: contract(r, modules[r['name']], sources) for r in registry}
    for name, item in contracts.items():
        if any(target not in available for target in item['next_methods']):
            raise ValueError('unregistered next method: ' + name)
    shared = {'version': VERSION, 'count': len(contracts), 'schema': 'poju.companion.contracts.v1',
              'notice': 'contracts are conditional interfaces, not automatic invocation or evidence of every-method effect',
              'contracts': contracts}
    write_json(catalog_root / 'references/companion-method-contracts.json', shared)
    write_json(orch / 'references/companion-method-contracts.json', shared)
    release = {'version': VERSION, 'previous_method_count': 102, 'method_count': len(registry),
               'new_concept_methods': NEW_NAMES, 'updated_existing_methods': sorted(set(changed) - set(NEW_NAMES)),
               'independent_entries': sum(r.get('entry_mode') == 'independent_personal_skill' for r in registry),
               'embedded_entries': sum(r.get('entry_mode') == 'embedded_method_content' for r in registry),
               'source_rows': len(sources), 'unadopted_candidates': sum(s['disposition'] == 'candidate_not_adopted' for s in sources),
               'production_integration_verified': False, 'real_user_effects_verified': False,
               'historical_resources_preserved': True}
    write_json(catalog_root / 'references/companion-release.json', release)
    # Capture final current support files after writing registries and universal contracts.
    for name in ['poju-breakthrough-dialogue', 'poju-orchestrate-skill-system']:
        modules[name]['resources'].update(collect_resources(paths[name]))
    write_json(modules_file, modules)
    return release


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--skills-root', type=Path, default=Path(__file__).resolve().parents[2])
    parser.add_argument('--sources', type=Path)
    parser.add_argument('--write', action='store_true', help='explicitly rebuild this personal method catalog')
    args = parser.parse_args()
    if not args.write:
        parser.error('rebuild changes method files; use --write during an authorized update')
    print(json.dumps(build(Path(__file__).resolve().parents[1], args.skills_root, args.sources), ensure_ascii=False))
