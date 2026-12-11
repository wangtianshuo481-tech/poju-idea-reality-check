"""Read-only identity/hash audit; does not prove any host loaded the methods."""
import argparse,json,hashlib,re
from pathlib import Path
def sha(t):return hashlib.sha256(t.encode()).hexdigest()
def audit(root,skills_root=None):
    root=Path(root);rows=json.loads((root/'references/registry.json').read_text());mods=json.loads((root/'references/modules.json').read_text())
    issues=[];by={r['name']:r for r in rows}
    if len(by)!=len(rows):issues.append('duplicate_registry_names')
    if set(by)!=set(mods):issues.append('registry_module_identity_mismatch')
    for name,m in mods.items():
        h=sha(m['instructions'])
        if m.get('skill_sha256')!=h or by.get(name,{}).get('skill_sha256')!=h:issues.append('main_hash:'+name)
        for path,v in m.get('resources',{}).items():
            if 'text' not in v or sha(v['text'])!=v.get('sha256'):issues.append('resource_hash:'+name+':'+path)
    specs=json.loads((root/'references/gap-release.json').read_text())
    for g in specs['workflows']:
        if g['method'] not in mods:issues.append('gap_method_missing:'+g['gap_id'])
    standalone_checked=0;local_links_checked=0;version_differences=[]
    if skills_root:
        found={}
        for p in Path(skills_root).glob('*/SKILL.md'):
            t=p.read_text();m=re.search(r'^name:\s*[\"\']?([^\n\"\']+)',t,re.M)
            if m:
                n=m.group(1).strip()
                if n not in found or p.parent.name.startswith('skill-'):found[n]=(p,t)
        targets={x['method'] for x in specs['workflows']}|{'poju-breakthrough-dialogue'}
        for n,row in by.items():
            if not row.get('independent_copy'):continue
            if n not in found:
                issues.append('declared_independent_missing:'+n);continue
            p,t=found[n];h=sha(t)
            if n in mods and h!=sha(mods[n]['instructions']):
                version_differences.append(dict(name=n,standalone_sha256=h,bundle_sha256=sha(mods[n]['instructions']),
                    already_declared=row.get('independent_body_matches_bundle') is False))
                if row.get('independent_body_matches_bundle') is True:issues.append('unexpected_independent_version_drift:'+n)
        for n in targets:
            if n not in found:issues.append('standalone_missing:'+n);continue
            p,t=found[n];standalone_checked+=1
            if n in mods and sha(t)!=sha(mods[n]['instructions']):issues.append('standalone_bundle_diff:'+n)
            for target in re.findall(r'\[[^\]]*\]\(([^)]+)\)',t):
                target=target.strip().strip('<>').split('#',1)[0]
                if not target or re.match(r'^[a-zA-Z][a-zA-Z0-9+.-]*:',target):continue
                local_links_checked+=1
                if not (p.parent/target).exists():issues.append('local_resource_link_missing:'+n+':'+target)
    return dict(valid=not issues,issues=issues,methods=len(mods),independent=sum(bool(r.get('independent_copy')) for r in rows),
                gaps=len(specs['workflows']),standalone_checked=standalone_checked,local_links_checked=local_links_checked,other_standalone_version_differences=version_differences,layer='stored_artifact_identity_check',
                limits='File hashes establish stored byte correspondence, not actual host loading, permission, truth or real-world outcomes.')
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--catalog-root',required=True);p.add_argument('--skills-root');a=p.parse_args()
    out=audit(a.catalog_root,a.skills_root);print(json.dumps(out,ensure_ascii=False));raise SystemExit(0 if out['valid'] else 1)
