"""Verify the complete portable Project AI method export. No network operations."""
from __future__ import annotations
import argparse
import hashlib
import importlib.util
import json
import os
from pathlib import Path, PurePosixPath
import subprocess
import sys
import tempfile

# Force UTF-8 on Windows/non-UTF-8 locales and propagate it to test children.
if __name__ == '__main__' and not sys.flags.utf8_mode:
    _utf8_env = dict(os.environ, PYTHONUTF8='1')
    raise SystemExit(subprocess.call([sys.executable, '-X', 'utf8', str(Path(__file__).resolve()), *sys.argv[1:]], env=_utf8_env))
os.environ['PYTHONUTF8'] = '1'

def sha(data):
    return hashlib.sha256(data).hexdigest()

def safe_file(root,relative):
    p=PurePosixPath(relative)
    if p.is_absolute() or '..' in p.parts or '\\' in relative:
        raise ValueError('Unsafe manifest path')
    result=root.joinpath(*p.parts)
    if result.is_symlink() or not result.resolve().is_relative_to(root.resolve()):
        raise ValueError('Export must contain ordinary files beneath its root')
    return result

def verify(root):
    report=json.loads((root/'export_report.json').read_text(encoding='utf-8'))
    seen=set()
    for record in report['files']:
        path=record['path']
        if path in seen: raise ValueError('Duplicate manifest path: '+path)
        seen.add(path)
        content=safe_file(root,path).read_bytes()
        if len(content)!=record['bytes'] or sha(content)!=record['sha256']:
            raise ValueError('Payload changed or missing: '+path)
    modules=json.loads((root/'catalog/modules.json').read_bytes())
    registry=json.loads((root/'catalog/registry.json').read_bytes())
    phases=json.loads((root/'catalog/phases.json').read_bytes())
    if len(modules)!=119 or len(registry)!=119 or set(modules)!={r['name'] for r in registry}:
        raise ValueError('Canonical method coverage differs from 119')
    phase_names=[n for names in phases.values() for n in names]
    if len(phase_names)!=119 or set(phase_names)!=set(modules):
        raise ValueError('Phase coverage differs from canonical catalogue')
    resources=0
    for name,item in modules.items():
        main=(root/'methods'/name/'SKILL.md').read_bytes()
        if main!=item['instructions'].encode() or sha(main)!=item['skill_sha256']:
            raise ValueError('Canonical main mismatch: '+name)
        for relative,resource in item['resources'].items():
            content=safe_file(root,f'methods/{name}/{relative}').read_bytes()
            if content!=resource['text'].encode() or sha(content)!=resource['sha256']:
                raise ValueError('Canonical resource mismatch: '+name+'/'+relative)
            resources+=1
    if resources!=1150: raise ValueError('Resource coverage differs from 1,150')
    runtime=root/'runtime/controller'
    for name in ['modules.json','registry.json','phases.json','research-expansion-release.json','scene-execution-release.json','routing-policy.json','resource-version-selection.json']:
        if (root/'catalog'/name).read_bytes()!=(runtime/'references'/name).read_bytes():
            raise ValueError('Current runtime/index mismatch: '+name)
    compiled=0
    for tree in ['methods','runtime']:
        for path in (root/tree).rglob('*.py'):
            compile(path.read_bytes(),str(path.relative_to(root)),'exec')
            compiled+=1
    return {'manifest_files_verified':len(seen),'canonical_main_files_verified':len(modules),
            'canonical_resources_verified':resources,'python_files_syntax_checked':compiled,
            'catalog_phase_coverage_verified':True,'current_runtime_catalog_matches':True}

def runtime_smoke(root):
    runtime_path=root/'runtime/poju-breakthrough-controller/scripts/poju_runtime.py'
    spec=importlib.util.spec_from_file_location('poju_export_runtime',runtime_path)
    rt=importlib.util.module_from_spec(spec)
    sys.modules[spec.name]=rt
    spec.loader.exec_module(rt)
    registry=json.loads((root/'catalog/registry.json').read_text(encoding='utf-8'))
    bundle=root/'catalog/modules.json'
    names=[row['name'] for row in registry]
    with tempfile.TemporaryDirectory() as empty:
        for start in range(0,len(names),3):
            loaded=rt.load_selected_skills(registry,empty,names[start:start+3],bundle)
            if [x['name'] for x in loaded]!=names[start:start+3]:
                raise ValueError('Current runtime failed canonical selection')
    scope=rt.Scope('synthetic-export','synthetic-case','synthetic-avatar',1)
    state=rt.new_case(scope)
    routes={}
    for filename in ['scene-execution-release.json','research-expansion-release.json']:
        routes.update(json.loads((root/'catalog'/filename).read_text(encoding='utf-8'))['explicit_intent_routes'])
    for intent,expected in routes.items():
        plan=rt.plan_turn(state,scope,'便携校验夹具',registry,execution_intent=intent)
        if plan['skills']!=expected or plan['external_actions_authorized'] is not False:
            raise ValueError('Explicit route/control failure: '+intent)
        if rt.plan_turn({**state,'status':'paused'},scope,'便携校验夹具',registry,execution_intent=intent)['skills']:
            raise ValueError('Paused route must select no methods')
    return {'canonical_methods_loaded':len(names),'explicit_intent_routes_checked':len(routes),
            'pause_and_external_action_boundaries_checked':True,
            'external_accounts_used':0,'model_calls':0}

def local_tests(root):
    specs=[
        ('opportunity-signals',root/'methods/poju-track-opportunity-signals/scripts/test_signals.py'),
        ('service-cases',root/'methods/poju-resolve-service-cases/scripts/test_service_cases.py'),
        ('scenario-index',root/'methods/poju-operate-real-world-scenarios/scripts/test_lookup.py'),
        ('expanded-catalogue',root/'runtime/poju-breakthrough-controller/scripts/test_research_expansion_catalog.py'),
    ]
    qa=root/'qa'
    qa.mkdir(exist_ok=True)
    (qa/'tmp').mkdir(exist_ok=True)
    environment=dict(os.environ,PYTHONDONTWRITEBYTECODE='1',TMPDIR=str(qa/'tmp'))
    results=[]
    for label,path in specs:
        result=subprocess.run([sys.executable,str(path)],cwd=path.parent,env=environment,
                              capture_output=True,text=True,timeout=60)
        (qa/(label+'.log')).write_text(result.stdout+result.stderr)
        results.append({'suite':label,'script':path.relative_to(root).as_posix(),
                        'returncode':result.returncode,'passed':result.returncode==0})
    if not all(r['passed'] for r in results):
        raise RuntimeError('Local suite failed; inspect qa/*.log: '+json.dumps(results))
    return results

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root',type=Path,default=Path(__file__).resolve().parent)
    parser.add_argument('--run-local-tests',action='store_true')
    args=parser.parse_args()
    root=args.root.resolve()
    result={'content_integrity':verify(root),'portable_runtime_smoke':runtime_smoke(root),
            'local_suites':local_tests(root) if args.run_local_tests else 'not_requested',
            'main_application_tested':False,'live_connectors_tested':False}
    print(json.dumps(result,ensure_ascii=False,indent=2))

if __name__=='__main__':
    main()
