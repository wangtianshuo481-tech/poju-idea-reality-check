"""Check real source-unit ownership and copies. Does not certify semantic coverage."""
import argparse,json,re,sys
from pathlib import Path

KINDS={'historical_conditional_formula','historical_thought_method_card','cross_tradition_product_rule',
 'cross_country_thought_design','creative_work_design_constraint','earlier_human_understanding_method',
 'retained_earlier_foundation','additional_thought_line','patent_design_question','latest_order_agency_error_rule','earlier_pilot_case_recipe'}
def validate(units,owners):
    errors=[];seen=set()
    if not isinstance(units,list) or not units:return ['nonempty units list required']
    for index,u in enumerate(units):
        if not isinstance(u,dict):errors.append(f'{index}: unit object required');continue
        ident=u.get('id')
        if not isinstance(ident,str) or not ident.strip():errors.append(f'{index}: ID required');continue
        if ident in seen:errors.append(ident+': duplicate ID')
        seen.add(ident)
        if type(u.get('enabled')) is not bool:errors.append(ident+': explicit enabled boolean required')
        if u.get('kind') not in KINDS:errors.append(ident+': unknown evidence/design kind')
        if u.get('universal_guarantee') is not False:errors.append(ident+': no universal guarantee permitted')
        if not u.get('enabled'):
            if u.get('owner') is not None or not u.get('excluded_reason'):errors.append(ident+': candidate owner/reason conflict')
            continue
        for field in ['title','trigger','artifact','causal_status']:
            if not isinstance(u.get(field),str) or not u[field].strip():errors.append(ident+': text required '+field)
        for field in ['inputs','steps','observations','stop_conditions']:
            val=u.get(field)
            if not isinstance(val,list) or not val or any(not isinstance(x,str) or not x.strip() for x in val):errors.append(ident+': steps/list required '+field)
        b=u.get('branches')
        if not isinstance(b,dict) or any(not isinstance(b.get(k),str) or not b[k].strip() for k in ['supportive','adverse','unknown']):errors.append(ident+': feedback branches required')
        ctx=u.get('source_context')
        if not isinstance(ctx,dict) or not all(ctx.get(k) for k in ['document','sha256','locator','reading_scope']):errors.append(ident+': source context incomplete')
        owner=u.get('owner')
        if not isinstance(owner,str) or not re.fullmatch(r'[a-z0-9-]+',owner):errors.append(ident+': invalid owner');continue
        if owner not in owners:errors.append(ident+': real owner missing');continue
        main,copies=owners[owner]
        if '(references/corpus-methods.json)' not in main:errors.append(ident+': owner main has no executable resource pointer')
        if not any(x.get('id')==ident and x==u for x in copies):errors.append(ident+': exact owner recipe missing or drifted')
        if u['kind']=='creative_work_design_constraint' and u.get('causal_status')!='design_inspiration_not_empirical_evidence':
            errors.append(ident+': creative work promoted to empirical evidence')
    return errors

def load_owners(root):
    owners={}
    for p in root.glob('*/SKILL.md'):
        s=p.read_text();m=re.search(r'^name:\s*([a-z0-9-]+)\s*$',s,re.M)
        if not m:continue
        name=m[1]
        if name in owners:raise ValueError('ambiguous active owner: '+name)
        r=p.parent/'references/corpus-methods.json'
        copies=json.loads(r.read_text()).get('units',[]) if r.exists() else []
        owners[name]=(s,copies)
    return owners

def load_bundle_owners(path):
    modules=json.loads(Path(path).read_text())
    return {name:(m['instructions'],json.loads(m['resources']['references/corpus-methods.json']['text']).get('units',[]) if 'references/corpus-methods.json' in m['resources'] else []) for name,m in modules.items()}

def main():
    p=argparse.ArgumentParser();p.add_argument('--bundle');a=p.parse_args()
    folder=Path(__file__).resolve().parents[1]
    units=json.loads((folder/'references/corpus-units.json').read_text())['units']
    errors=validate(units,load_bundle_owners(a.bundle) if a.bundle else load_owners(folder.parent))
    print(json.dumps({'coverage_contract_passed':not errors,'owner_mode':'reviewed_bundle' if a.bundle else 'independent_directories','source_units':len(units),
      'enabled_units':sum(u.get('enabled') is True for u in units),'errors':errors,
      'scope':'explicit owner/copy/pointer/kind checks only; not exhaustive semantic/source/effect verification'},ensure_ascii=False))
    return bool(errors)
if __name__=='__main__':sys.exit(main())
