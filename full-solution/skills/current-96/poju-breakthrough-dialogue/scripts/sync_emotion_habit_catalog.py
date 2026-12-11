"""Deliberate rebuild of compatible emotion/habit method records. No network, model or user actions."""
import argparse
import csv
import json
from pathlib import Path
import re
from sync_companion_catalog import resolve,sha,read_json,write_json,collect_resources,source_conversion

VERSION='2026-11-29.emotion-habits-v1'
MARKER='\n## 情绪支持与目标相关微习惯：当前操作\n'
NEW={'poju-provide-emotional-support':('提供有分寸的情绪支持','support',['情绪支持','被理解','委屈','安慰','倾诉']),
     'poju-build-goal-linked-habits':('建立与本人目标有关的小习惯','act',['微习惯','习惯养成','日常行为','行为积累'])}

def build(catalog_root,skills_root,sources_csv=None):
    paths=resolve(skills_root)
    release=read_json(catalog_root/'references/emotion-habit-release.json')
    rows=read_json(catalog_root/'references/registry.json')
    modules=read_json(catalog_root/'references/modules.json')
    old_contracts=read_json(catalog_root/'references/companion-method-contracts.json')['contracts']
    before={r['name'] for r in rows}
    if len(before)!=len(rows):raise ValueError('duplicate method identity')
    for name,(title,phase,keywords) in NEW.items():
        if name not in paths:raise ValueError('personal method missing: '+name)
        main=(paths[name]/'SKILL.md').read_text()
        if name not in before:
            desc=re.search(r'^description:\s*(.+)$',main,re.M).group(1).strip('"')
            rows.append({'name':name,'title':title,'description':desc,'phase':phase,'audience':'user',
                'kind':'project_method','permissions':'instruction_only','entry_mode':'independent_personal_skill',
                'independent_copy':True,'keywords':keywords,'source':None,
                'result_use':'proposal_or_business_payload; host authorization remains required'})
            modules[name]={'instructions':main,'resources':{}}
    names={r['name'] for r in rows}
    if len(names)!=release['expected_method_count'] or not before<=names:
        raise ValueError('release identity count or preservation mismatch')
    selected=set(release['updated_existing_methods'])|set(NEW)
    for row in rows:
        name=row['name'];module=modules[name]
        if name in selected:
            path=paths[name];main=(path/'SKILL.md').read_text()
            if name in NEW:body=main
            else:
                old=module['instructions'].split(MARKER)[0].rstrip()
                base=main.split(MARKER)[0].rstrip()
                if old==base:body=main
                else:
                    if MARKER not in main:raise ValueError('current operation missing: '+name)
                    body=old+MARKER+main.split(MARKER,1)[1]
            module['instructions']=body
            module['base_current_instructions_sha256']=sha(main)
            resources=collect_resources(path)
            targets=resources if name in NEW else release['resources_by_method'].get(name,[])
            for rel in targets:
                if rel=='SKILL.md' or rel=='references/modules.json':continue
                if rel not in resources:raise ValueError('required current resource missing: '+name+':'+rel)
                module['resources'][rel]=resources[rel]
            row.update(version=VERSION,standalone_main_sha256=sha(main),independent_body_matches_bundle=body==main,
                review_scope='current emotion and habit procedure plus preserved history; no production or real-user efficacy certification',
                bundle_content_scope='current operational additions and explicit new resources; all former historical resources retained')
        module['skill_sha256']=sha(module['instructions']);row['skill_sha256']=module['skill_sha256']
    evidence=read_json(catalog_root/'references/emotion-habit-sources.json')
    if sources_csv:
        with sources_csv.open(encoding='utf-8-sig',newline='') as f:legacy=source_conversion(list(csv.DictReader(f)),names)
        write_json(catalog_root/'references/companion-source-conversion.json',{'version':VERSION,'source_count':len(legacy),'sources':legacy})
    legacy=read_json(catalog_root/'references/companion-source-conversion.json')['sources']
    contracts={}
    for row in rows:
        name=row['name']
        item=dict(old_contracts.get(name,{}))
        item.update(name=name,phase=row.get('phase','support'),audience=row.get('audience','user'),
            purpose=row.get('description',row.get('title',name)),body_sha256=row['skill_sha256'])
        if not item.get('input'):item['input']=['current_request','goal_and_context_version','authorized_relevant_materials','existing_artifact_refs','known_constraints_and_unknowns']
        item.setdefault('output','current useful support or goal-linked behavior proposal')
        item.setdefault('write_scope','business_proposal_and_owned_artifacts_only; host validates facts, identity, adoption and external actions')
        item.setdefault('invoke_next_when','only when current request has a concrete unresolved useful dependency')
        item.setdefault('stop',['user_paused_this_case','current_request_satisfied','no_useful_new_work','capacity_or_authorized_scope_exceeded'])
        item.update(changed_context='poju-revalidate-dependent-results',interrupted_user='poju-reconnect-after-interruption',
            proactive_choice='poju-choose-companion-intervention',failed_or_unknown_execution='poju-recover-skill-runs')
        if name in NEW:
            item['next_methods']=['poju-deliver-next-step','poju-restore-action-capacity'] if name=='poju-provide-emotional-support' else ['poju-set-action-triggers','poju-build-learning-loop','poju-review-outcomes']
            item['entry_read_resources']=['references/method.md','references/emotion-habit-contract.md','references/provenance.json']
        item.setdefault('next_methods',['poju-orchestrate-skill-system'])
        item['conditional_support_methods']={'emotional_support':'poju-provide-emotional-support','goal_linked_habit':'poju-build-goal-linked-habits'}
        item['support_invocation_condition']='only when needed by this request; not compulsory, not an extra agent, no automatic external action'
        item['optional_business_payloads']=['emotion_support','micro_action','habit_plan','habit_observations']
        linked=[s['source_id'] for s in evidence['sources'] if name in s['project_methods'] and s['transformation_status'] not in {'registered_not_adopted','metadata_topic_reference_only','patent_landscape_only'}]
        item['source_ids']=list(dict.fromkeys(item.get('source_ids',[])+linked))
        item['runtime_verified_for_all_cases']=False;item['real_world_effect_verified']=False
        if any(n not in names for n in item['next_methods']+list(item['conditional_support_methods'].values())):
            raise ValueError('unknown conditional handoff target: '+name)
        contracts[name]=item
    shared={'version':VERSION,'count':len(names),'schema':'poju.companion.contracts.v1',
        'notice':'optional business extensions; no change to host authorization or envelope schema; file checks are not effects',
        'contracts':contracts}
    phases={}
    for row in rows:phases.setdefault(row.get('phase','support'),[]).append(row['name'])
    write_json(catalog_root/'references/registry.json',rows)
    write_json(catalog_root/'references/phases.json',phases)
    routing=read_json(catalog_root/'references/routing-policy.json')
    routing.update(listen=['poju-provide-emotional-support'],emotional_support=['poju-provide-emotional-support'],
        micro_action=['poju-deliver-next-step'],micro_habit=['poju-build-goal-linked-habits'])
    write_json(catalog_root/'references/routing-policy.json',routing)
    roles=read_json(catalog_root/'references/roles.json')
    roles['支持性引导']=list(dict.fromkeys(['poju-provide-emotional-support']+roles['支持性引导']))
    write_json(catalog_root/'references/roles.json',roles)
    for owner in ['poju-breakthrough-dialogue','poju-orchestrate-skill-system']:
        write_json(paths[owner]/'references/companion-method-contracts.json',shared)
    write_json(paths['poju-orchestrate-skill-system']/'references/system_registry.json',rows)
    release.update(method_count=len(names),independent_entries=sum(bool(r.get('independent_copy')) for r in rows),
        embedded_entries=sum(not r.get('independent_copy') for r in rows),common_contract_count=len(contracts),
        legacy_source_records=len(legacy),source_count=len(evidence['sources']))
    write_json(catalog_root/'references/emotion-habit-release.json',release)
    current=dict(read_json(catalog_root/'references/companion-release.json'))
    current.update(version=VERSION,previous_method_count=104,method_count=len(names),new_concept_methods=list(NEW),
        updated_existing_methods=release['updated_existing_methods'],independent_entries=release['independent_entries'],
        embedded_entries=release['embedded_entries'],emotion_habit_source_records=len(evidence['sources']),
        source_rows=len(legacy),production_integration_verified=False,real_user_effects_verified=False)
    write_json(catalog_root/'references/companion-release.json',current)
    # Re-pin only current generated control files; all unrelated resource versions are preserved.
    controls=['references/registry.json','references/phases.json','references/routing-policy.json','references/roles.json',
        'references/companion-method-contracts.json','references/companion-release.json','references/emotion-habit-release.json']
    for owner,rels in [('poju-breakthrough-dialogue',controls),('poju-orchestrate-skill-system',['references/system_registry.json','references/companion-method-contracts.json'])]:
        for rel in rels:
            text=(paths[owner]/rel).read_text();modules[owner]['resources'][rel]={'text':text,'sha256':sha(text)}
    write_json(catalog_root/'references/modules.json',modules)
    return {k:release[k] for k in ['version','method_count','independent_entries','embedded_entries','source_count','common_contract_count']}

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--skills-root',type=Path,default=Path(__file__).resolve().parents[2]);p.add_argument('--write',action='store_true')
    a=p.parse_args()
    if not a.write:p.error('deliberate personal-method rebuild requires --write')
    print(json.dumps(build(Path(__file__).resolve().parents[1],a.skills_root),ensure_ascii=False))
