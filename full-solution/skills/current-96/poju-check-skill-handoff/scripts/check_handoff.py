import importlib.util,json,sys
from pathlib import Path

def main():
    root=Path(__file__).resolve().parents[2]
    found=[]
    for f in root.glob('*/SKILL.md'):
        if '\nname: poju-orchestrate-skill-system\n' in f.read_text():found.append(f.parent)
    if len(found)!=1:
        print(json.dumps({'status':'missing_or_ambiguous_dependency','required_skill':'poju-orchestrate-skill-system','state_commit_authorized':False}));return 2
    spec=importlib.util.spec_from_file_location('poju_coordination_runtime',found[0]/'scripts/skill_system_runtime.py')
    module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
    try:
        data=json.load(sys.stdin)
        out=module.check_handoff(data['envelope'],data['expected'])
        print(json.dumps(out,ensure_ascii=False,indent=2));return 0
    except (KeyError,TypeError,ValueError) as exc:
        print(json.dumps({'status':'invalid_request','error':str(exc),'state_commit_authorized':False},ensure_ascii=False));return 2

if __name__=='__main__':raise SystemExit(main())
