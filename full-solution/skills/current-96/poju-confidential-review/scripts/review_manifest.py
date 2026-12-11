#!/usr/bin/env python3
"""Check a declared disclosure manifest locally; never transfer or publish files."""
import argparse
import hashlib
import json
from pathlib import Path
import sys

CLASSES={'public_source_summary','approved_public_summary','internal_project','unpublished_implementation','patent_draft','personal_sensitive','credentials','unknown'}
INTERNAL={'public_source_summary','approved_public_summary','internal_project','unpublished_implementation','patent_draft'}
PUBLIC={'public_source_summary','approved_public_summary'}

def review(manifest):
    root=Path(manifest['root']).expanduser()
    if not root.is_absolute():raise ValueError('root must be an absolute allowed folder')
    root=root.resolve(strict=True)
    if not root.is_dir():raise ValueError('root must be a folder')
    audience=manifest['audience']
    if audience not in {'internal','public'}:raise ValueError('audience must be internal or public')
    authorized=manifest.get('release_authorized',False)
    if not isinstance(authorized,bool):raise ValueError('release_authorized must be a boolean')
    items=manifest['items']
    if not isinstance(items,list) or not items or len(items)>1000:raise ValueError('items must contain 1 to 1000 explicit file records')
    records=[]
    for item in items:
        label=item.get('path','')
        classification=item.get('classification','unknown')
        record={'path':label,'classification':classification,'issues':[]}
        if classification not in CLASSES:record['issues'].append('unknown_classification')
        if not isinstance(label,str) or not label:
            record['issues'].append('missing_file_path');records.append(record);continue
        candidate=Path(label)
        candidate=(candidate if candidate.is_absolute() else root/candidate).resolve()
        if not candidate.is_relative_to(root):
            record['issues'].append('outside_declared_root');records.append(record);continue
        if not candidate.is_file():
            record['issues'].append('not_a_regular_file');records.append(record);continue
        allowed=INTERNAL if audience=='internal' else PUBLIC
        if classification not in allowed:record['issues'].append('classification_not_allowed_for_audience')
        if audience=='public' and not authorized:record['issues'].append('specific_release_authorization_not_recorded')
        size=candidate.stat().st_size
        record['bytes']=size
        if size>64*1024*1024:record['issues'].append('file_exceeds_64_mib_review_limit')
        if not record['issues']:
            record['sha256']=hashlib.sha256(candidate.read_bytes()).hexdigest()
        records.append(record)
    blocked=any(r['issues'] for r in records)
    return {'audience':audience,'status':'blocked' if blocked else 'ready_for_internal_use' if audience=='internal' else 'ready_for_release_review','file_count':len(records),'records':records,'scope':'Only declared paths, classifications and hashes checked. No upload, content clearance, patent opinion or automatic publication.'}

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('manifest',type=Path)
    args=parser.parse_args()
    result=review(json.loads(args.manifest.read_text()))
    print(json.dumps(result,ensure_ascii=False,indent=2))
    return 2 if result['status']=='blocked' else 0

if __name__=='__main__':
    try:sys.exit(main())
    except (ValueError,OSError,KeyError,TypeError,json.JSONDecodeError) as exc:
        print(json.dumps({'error':str(exc)},ensure_ascii=False),file=sys.stderr)
        sys.exit(2)
