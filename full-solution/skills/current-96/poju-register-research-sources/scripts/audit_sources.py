"""Check declared source records. It does not read bytes or authorize any use."""
import json
import re
import sys
from datetime import date

PURPOSES={'research_read','model_input','redistribute','commercial_serve'}
LEVELS={'metadata','abstract','partial','full','unread','inaccessible'}


def audit(data):
    if not isinstance(data,dict) or not isinstance(data.get('sources'),list):
        raise ValueError('source register object required')
    purpose=data.get('purpose')
    if purpose not in PURPOSES:
        raise ValueError('explicit supported purpose required')
    issues=[]
    unresolved=[]
    records={}
    families={}
    use_status=[]
    for source in data['sources']:
        if not isinstance(source,dict) or not isinstance(source.get('source_id'),str) or not source['source_id'].strip():
            issues.append('source_identity_required')
            continue
        sid=source['source_id']
        if sid in records:
            issues.append('duplicate_source_id:'+sid)
            continue
        records[sid]=source
    for sid,s in records.items():
        issue_start=len(issues)
        for key in ('version','locator','retrieved_on'):
            if not isinstance(s.get(key),str) or not s[key].strip():
                issues.append('missing:'+sid+':'+key)
        try:
            if date.fromisoformat(s.get('retrieved_on','')).isoformat()!=s.get('retrieved_on'):
                raise ValueError()
        except (TypeError,ValueError):
            issues.append('invalid_retrieval_date:'+sid)
        if s.get('read_level') not in LEVELS:
            issues.append('invalid_read_level:'+sid)
        origin=s.get('origin_id')
        if isinstance(origin,str) and origin.strip():
            families.setdefault(origin,[]).append(sid)
        else:
            unresolved.append({'source_id':sid,'kind':'origin_family_unknown'})
        deps=s.get('derived_from',[])
        if not isinstance(deps,list) or any(not isinstance(x,str) or not x for x in deps):
            issues.append('invalid_derived_from:'+sid)
            deps=[]
        if len(set(deps))!=len(deps):
            issues.append('duplicate_derived_dependency:'+sid)
        for dep in deps:
            if dep not in records:
                unresolved.append({'source_id':sid,'kind':'dependency_not_registered','dependency':dep})
        receipt=s.get('hash_receipt')
        if receipt is not None:
            if not isinstance(receipt,dict):
                issues.append('invalid_hash_receipt:'+sid)
            else:
                values=[receipt.get(k) for k in ('expected_sha256','actual_sha256')]
                if any(not isinstance(v,str) or not re.fullmatch(r'[0-9a-f]{64}',v) for v in values):
                    issues.append('invalid_sha256_declaration:'+sid)
                elif values[0]!=values[1]:
                    issues.append('declared_hash_mismatch:'+sid)
        evidence=s.get('use_evidence',[])
        if not isinstance(evidence,list):
            issues.append('use_evidence_must_be_list:'+sid)
            evidence=[]
        decisions=set()
        for item in evidence:
            if not isinstance(item,dict) or item.get('purpose') not in PURPOSES or item.get('decision') not in {'allows','forbids','unknown'} or not item.get('evidence_locator'):
                issues.append('invalid_use_evidence:'+sid)
                continue
            if item['purpose']==purpose:
                decisions.add(item['decision'])
        if len(issues)>issue_start:
            status='invalid_source_record'
        elif s.get('withdrawn') is True:
            status='withdrawn_recheck'
        elif {'allows','forbids'}<=decisions:
            status='conflict_unresolved'
        elif 'forbids' in decisions:
            status='declared_forbidden'
        elif decisions=={'allows'} and s.get('read_level') not in {'unread','inaccessible'}:
            status='ready_for_host_review'
        else:
            status='unknown_or_unavailable'
        use_status.append({'source_id':sid,'purpose':purpose,'proposed_use_status':status,
                           'read_level':s.get('read_level'),'execution_authorized':False})
        if status!='ready_for_host_review':
            unresolved.append({'source_id':sid,'kind':status})
    # A provenance DAG may reference registered sources; never treat cycles as independence.
    visited=set()
    active=set()
    cyclic=set()
    def visit(sid):
        if sid in active:
            issues.append('provenance_cycle:'+sid)
            cyclic.update(active)
            return
        if sid in visited:
            return
        active.add(sid)
        deps=records[sid].get('derived_from',[])
        if isinstance(deps,list):
            for dep in deps:
                if isinstance(dep,str) and dep in records:
                    visit(dep)
        active.remove(sid)
        visited.add(sid)
    for sid in records:
        visit(sid)
    for proposal in use_status:
        if proposal['source_id'] in cyclic:
            proposal['proposed_use_status']='invalid_provenance_graph'
            unresolved.append({'source_id':proposal['source_id'],'kind':'invalid_provenance_graph'})
    return {'schema_version':1,'skill_name':'poju-register-research-sources','purpose':purpose,
            'issues':issues,'unresolved':unresolved,'structural_checks_passed':not issues,
            'registered_source_records':len(records),'declared_origin_groups':families,
            'independent_source_count_certified':False,'source_use_proposals':use_status,
            'byte_validation_performed':False,'legal_permission_certified':False,
            'proposed_updates':[],'evidence_refs':[],
            'next_actions':[{'source_id':x['source_id'],'kind':'resolve_source_or_use_issue','reason':x['kind']} for x in unresolved],
            'return_to_coordinator':bool(issues or unresolved),
            'scope':'declared provenance and purpose evidence only; host must verify before adoption or external use'}


if __name__=='__main__':
    if sys.argv[1:]==['--help']:
        print(json.dumps({'usage': 'python3 audit_sources.py < request.json', 'required_top_level_fields': ['purpose', 'sources'], 'scope': 'explicit inputs only; no external access or authority'},ensure_ascii=False,indent=2))
        raise SystemExit(0)
    try:
        if sys.argv[1:]:
            raise ValueError('only --help or JSON on stdin is supported')
        print(json.dumps(audit(json.load(sys.stdin)),ensure_ascii=False,indent=2))
    except (TypeError,ValueError,KeyError) as exc:
        print(json.dumps({'error':str(exc),'execution_authorized':False},ensure_ascii=False))
        raise SystemExit(2)
