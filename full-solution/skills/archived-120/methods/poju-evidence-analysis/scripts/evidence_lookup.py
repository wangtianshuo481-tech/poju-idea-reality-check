#!/usr/bin/env python3
"""Read the bundled research snapshot without network or full-context loading."""
import argparse
import hashlib
import json
from pathlib import Path
import sys
import unicodedata

SKILL=Path(__file__).resolve().parents[1]

def normalized(value):
    return unicodedata.normalize('NFKC',str(value)).casefold()

def load_corpus():
    path=SKILL/'references/research-corpus.json'
    raw=path.read_bytes()
    manifest=json.loads((SKILL/'references/snapshot-manifest.json').read_text())
    if hashlib.sha256(raw).hexdigest()!=manifest['corpus_sha256']:
        raise ValueError('Research snapshot hash differs from its manifest; review the update.')
    return json.loads(raw)

def choose(rows,key,value):
    match=next((row for row in rows if row[key]==value),None)
    if match is None:raise ValueError('Unknown identifier: '+value)
    return match

def load_index(section):
    manifest=json.loads((SKILL/'references/snapshot-manifest.json').read_text())
    rows=[]
    for item in manifest['retrieval_indices'][section]:
        path=(SKILL/'references'/item['file']).resolve()
        if not path.is_relative_to((SKILL/'references').resolve()):raise ValueError('Index outside skill references')
        raw=path.read_bytes()
        if hashlib.sha256(raw).hexdigest()!=item['sha256']:raise ValueError('Index hash differs from manifest')
        rows.extend(json.loads(raw))
    return rows

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    group=parser.add_mutually_exclusive_group(required=True)
    group.add_argument('--id',help='Source identifier, for example S024')
    group.add_argument('--method',help='Method identifier, for example M17')
    group.add_argument('--design',help='Proposed skill design identifier, for example K04')
    group.add_argument('--find',help='Case-insensitive literal search of curated records')
    group.add_argument('--query',help='Actual retrieval query identifier, for example Q001')
    group.add_argument('--stats',action='store_true')
    parser.add_argument('--limit',type=int,default=8)
    parser.add_argument('--include-candidates',action='store_true')
    args=parser.parse_args()
    if not 1<=args.limit<=30:parser.error('--limit must be between 1 and 30')
    corpus=load_corpus()
    result={'snapshot_date':corpus['stats']['research_date'],'scope':'摘要和相关页面段落为主；应用建议非已验证产品效果'}
    if args.stats:result['stats']=corpus['stats']
    elif args.id:
        sid=args.id.upper()
        result['source']=choose(corpus['sources'],'id',sid)
        for section in ['research_notes','patents','products_components']:
            result[section]=[r for r in corpus[section] if r['source_id']==sid]
    elif args.method:
        record=choose(corpus['methods'],'id',args.method.upper())
        result['method']=record
        result['sources']=[choose(corpus['sources'],'id',sid) for sid in record['sources'].split()]
    elif args.design:
        record=choose(corpus['skill_designs'],'id',args.design.upper())
        result['proposed_design']=record
        result['methods']=[choose(corpus['methods'],'id',mid) for mid in record['methods'].split()]
    elif args.query:
        result['query_record']=choose(load_index('queries'),'id',args.query.upper())
    else:
        query=normalized(args.find.strip())
        if not query:parser.error('--find cannot be empty')
        sections=['methods','research_notes','patents','products_components','skill_designs','sources']
        if args.include_candidates:
            corpus['candidates']=load_index('candidates')
            sections.append('candidates')
        hits=[]
        for section in sections:
            for record in corpus[section]:
                if query in normalized(json.dumps(record,ensure_ascii=False)):
                    hits.append({'section':section,'record':record})
        result.update(query=args.find,total_matches=len(hits),shown=min(len(hits),args.limit),ordering='资料分组和原记录顺序，不是质量排名',matches=hits[:args.limit])
    print(json.dumps(result,ensure_ascii=False,indent=2))

if __name__=='__main__':
    try:main()
    except (ValueError,OSError,KeyError,json.JSONDecodeError) as exc:
        print(json.dumps({'error':str(exc)},ensure_ascii=False),file=sys.stderr)
        sys.exit(2)
