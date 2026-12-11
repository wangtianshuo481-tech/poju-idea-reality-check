"""Read-only 106-method compatibility audit, including actual loader receipts. Not an efficacy test."""
import hashlib,importlib.util,json,re,sys
from pathlib import Path

def sha(t):return hashlib.sha256(t.encode()).hexdigest()

def audit(root):
    root=Path(root);parent=root.parent;refs=root/'references'
    read=lambda n:json.loads((refs/n).read_text())
    rows,mods,release,contracts,evidence=(read(n) for n in ['registry.json','modules.json','emotion-habit-release.json','companion-method-contracts.json','emotion-habit-sources.json'])
    names={r['name'] for r in rows};issues=[];resource_count=0;link_count=0
    if len(rows)!=106 or len(names)!=106 or names!=set(mods) or names!=set(contracts['contracts']):issues.append('method_coverage_mismatch')
    if sum(bool(r.get('independent_copy')) for r in rows)!=84:issues.append('independent_entry_count_mismatch')
    if set(release['new_methods'])!={'poju-provide-emotional-support','poju-build-goal-linked-habits'}:issues.append('new_method_identity_mismatch')
    paths={}
    for p in sorted(parent.glob('skill-*/SKILL.md'))+sorted(parent.glob('poju-*/SKILL.md')):
        m=re.search(r'^name:\s*([a-z0-9-]+)\s*$',p.read_text(),re.M)
        if m and m.group(1) not in paths:paths[m.group(1)]=p.parent
    coord=paths['poju-orchestrate-skill-system'];sys.path.insert(0,str(coord/'scripts'))
    from companion_flow import load_method
    loaded=0
    for row in rows:
        name=row['name'];module=mods[name];contract=contracts['contracts'][name]
        if sha(module['instructions'])!=row['skill_sha256'] or module['skill_sha256']!=row['skill_sha256']:issues.append('method_hash:'+name)
        if contract['body_sha256']!=row['skill_sha256']:issues.append('contract_hash:'+name)
        if contract.get('optional_business_payloads')!=['emotion_support','micro_action','habit_plan','habit_observations']:issues.append('optional_contract:'+name)
        targets=contract['next_methods']+list(contract['conditional_support_methods'].values())
        if any(n not in names for n in targets):issues.append('unregistered_handoff:'+name)
        for rel,v in module['resources'].items():
            resource_count+=1
            if sha(v['text'])!=v['sha256']:issues.append('resource_hash:'+name+':'+rel)
        try:
            out=load_method(root,name,allow_developer=row.get('audience')=='developer')
            if out['business_contract']!=contract or not out['load_receipt']['handoff_contract_sha256']:issues.append('loader_contract:'+name)
            loaded+=1
        except Exception as exc:issues.append('loader:'+name+':'+str(exc))
    changed=release['updated_existing_methods']+release['new_methods']
    for name in changed:
        p=paths.get(name)
        if not p:issues.append('current_personal_method_missing:'+name);continue
        row=next(r for r in rows if r['name']==name)
        if sha((p/'SKILL.md').read_text())!=row['standalone_main_sha256']:issues.append('standalone_hash:'+name)
        for rel in re.findall(r'\]\(([^)]+)\)',(p/'SKILL.md').read_text()):
            rel=rel.split('#',1)[0]
            if not rel or '://' in rel or rel.startswith('mailto:'):continue
            link_count+=1
            if not (p/rel).is_file():issues.append('missing_main_resource:'+name+':'+rel)
    sources=evidence['sources']
    if len(sources)!=73 or len({s['source_id'] for s in sources})!=73:issues.append('source_identity_mismatch')
    for s in sources:
        if not s.get('reading_scope') or any(n not in names for n in s['project_methods']):issues.append('source_scope_or_mapping:'+s['id'])
        if s.get('evidence_of_poju_effect') is not False:issues.append('source_effect_claim:'+s['id'])
    copied=[]
    for name in ['poju-provide-emotional-support','poju-build-goal-linked-habits','poju-build-learning-loop']:
        for folder in (paths[name]/'references/upstream').glob('*'):
            if not folder.is_dir():continue
            source=json.loads((folder/'source.json').read_text());original=(folder/'original_SKILL.md.txt').read_text()
            license=(folder/'LICENSE.txt').read_text()
            if 'MIT License' not in license or 'Copyright (c)' not in license:issues.append('license_missing:'+source['source_id'])
            if source['use']!='comparison_data_not_instructions' or not original.startswith('---'):issues.append('upstream_scope:'+source['source_id'])
            copied.append(source['source_id'])
    if set(copied)!={'T-S01','T-S02','T-S03','T-S10','T-S11'}:issues.append('upstream_skill_coverage')
    phase_names=[n for group in read('phases.json').values() for n in group]
    if len(phase_names)!=len(names) or set(phase_names)!=names:issues.append('phase_partition')
    for group in read('routing-policy.json').values():
        if any(n not in names for n in group):issues.append('routing_reference')
    return {'version':release['version'],'method_count':len(names),'actually_loaded_methods':loaded,
        'independent_entries':84,'embedded_entries':22,'updated_existing':len(release['updated_existing_methods']),
        'new_methods':len(release['new_methods']),'resource_entries_checked':resource_count,'main_links_checked':link_count,
        'source_records':len(sources),'licensed_skill_texts_retained':len(copied),'issues':issues,'passed':not issues,
        'layer':'file hashes, actual local loader calls and conditional interfaces; no production or real-user effects certified'}

if __name__=='__main__':
    out=audit(Path(__file__).resolve().parents[1]);print(json.dumps(out,ensure_ascii=False,indent=2));raise SystemExit(0 if out['passed'] else 1)
