"""Refine explicit coarse profiles with identity evidence; never silently certify humans."""
import argparse,collections,csv,json,hashlib
from pathlib import Path
from research_ladder import num,priority,select,write_csv

def run(a):
    out=Path(a.output);out.mkdir(parents=True,exist_ok=True)
    types=json.loads(Path(a.types).read_text());recognition=collections.defaultdict(list)
    with Path(a.recognition).open(encoding='utf-8-sig') as f:
        for r in csv.DictReader(f):
            if r.get('wikidata_id'):recognition[r['wikidata_id']].append(r['source_family']+':'+r['source_record_id'])
    rows=[]
    with Path(a.profiles).open(encoding='utf-8-sig') as f:
        for r in csv.DictReader(f):
            for k in ['event_count','first_event_year','last_event_year','distinct_event_years','signal_categories','birthyear','language_editions','pantheon_hpi']:
                r[k]=num(r[k])
            for k in list(r):
                if k.endswith('_event_signals'):r[k]=int(r[k] or 0)
            for k in ['event_signal_samples','institution_source_records']:r[k]=json.loads(r[k])
            for k in ['complete_life_read','stage_reconstruction_complete']:r[k]=False
            r['birthplace_is_not_nationality']=True
            if r['birthplace_country'].casefold() in ['unknown','nan','none','null','']:r['birthplace_country']=None
            r['institution_source_records']=recognition.get(r['wikidata_id'],[])
            r['institution_match_status']='wikidata_ID_match' if r['institution_source_records'] else 'not_ID_matched_not_negative_evidence'
            r['profile_type_status']=types.get(r['wikidata_id'],{}).get('type_status','not_yet_checked')
            r['historicity_independently_verified']=False
            r['cross_source_time_review']=bool(r['first_event_year'] is not None and r['birthyear'] is not None
                and r['first_event_year']<r['birthyear'])
            rows.append(r)
    quarantine=[r for r in rows if r['profile_type_status']=='nonhuman_or_group_review']
    eligible=[r for r in rows if r['profile_type_status']!='nonhuman_or_group_review']
    write_csv(out/'profile_type_quarantine.csv',quarantine)
    write_csv(out/'all_people_coarse_profiles_v2.csv',rows)
    tiers={};parent=eligible
    for n in [30000,5000,2000,300]:
        typed=[r for r in parent if r['profile_type_status']=='source_asserted_human']
        pool=typed if n==300 and len(typed)>=n else parent
        picked=select(pool,min(n,len(pool)));tiers[str(n)]=picked;parent=picked
        write_csv(out/f'tier_{n}_research_cohort_v2.csv',(
            dict(research_position=i+1,selection_layer=n,
                 selection_basis='domain_era_country_coverage;HPI_then_languages_then_ID_matched_institution_then_event_signals',
                 deeper_read_status='selected_not_completed',**r) for i,r in enumerate(picked)))
    famous=sorted([r for r in eligible if r['pantheon_hpi'] is not None],key=priority)[:300]
    write_csv(out/'global_historical_prominence_reference_300.csv',(
        dict(reference_position=i+1,rank_meaning='source_HPI_not_breakthrough_ability',**r) for i,r in enumerate(famous)))
    def coverage(rs):
        return dict(source_person_ids=len(rs),birthplace_country_or_territory_labels=len({r['birthplace_country'] for r in rs if r['birthplace_country']}),
           unknown_birthplace=sum(not r['birthplace_country'] for r in rs),
           eras=dict(collections.Counter(r['era'] for r in rs)),domains=dict(collections.Counter(r['domain'] for r in rs)),
           type_status=dict(collections.Counter(r['profile_type_status'] for r in rs)),
           whole_life_reads_completed_by_this_script=0)
    receipt=dict(policy_version='global-ladder-2026-11-28-v2.1',universe=coverage(rows),quarantined=len(quarantine),
        tiers={n:coverage(rs) for n,rs in tiers.items()},
        corrections=['HPI retained as public-memory measure, institution match needs QID not homonym',
                     'identified non-single-human, legendary or disambiguation profiles routed to review',
                     'country labels are birthplace labels, not nationalities or sovereign-state counts',
                     'deep 300 uses source-asserted human types when enough checked candidates exist',
                     'events before source birthyear are marked for cross-source time review, not recoded as ability failure'],
        original_scan_not_repeated=True,selection_is_not_ability_score=True)
    receipt['cohort_hashes']={p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in out.glob('tier_*csv')}
    (out/'refinement_run_receipt.json').write_text(json.dumps(receipt,ensure_ascii=False,indent=2)+'\n')
    print(json.dumps(receipt,ensure_ascii=False))

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    for n in ['profiles','types','recognition','output']:p.add_argument('--'+n,required=True)
    run(p.parse_args())
