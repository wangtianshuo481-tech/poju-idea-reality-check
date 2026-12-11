"""Explicit-source corpus screening and nested research cohorts; no life scores."""
import argparse,bz2,collections,csv,hashlib,json,math,re,sqlite3,unicodedata
from pathlib import Path

SIGNALS={
 'obstacle':r'\b(?:fail\w*|reject\w*|dismiss\w*|expell\w*|bankrupt\w*|unemploy\w*|denied|unable|obstacle\w*|struggl\w*)\b',
 'resource':r'\b(?:fund\w*|financ\w*|loan\w*|capital|grant\w*|poverty|cash|budget\w*)\b',
 'experiment':r'\b(?:experiment\w*|test\w*|trial\w*|observ\w*|evidence|hypothes\w*)\b',
 'change_route':r'\b(?:abandon\w*|switch\w*|instead|changed|reorganiz\w*|resign\w*|return\w*)\b',
 'collaboration':r'\b(?:collaborat\w*|partner\w*|support\w*|mentor\w*|team\w*|joint\w*)\b',
 'learning':r'\b(?:learn\w*|stud\w*|train\w*|education|taught|teach\w*)\b',
 'creation':r'\b(?:invent\w*|develop\w*|discover\w*|design\w*|found\w*|establish\w*)\b',
 'works':r'\b(?:wrote|written|publish\w*|book\w*|paper\w*|letter\w*|speech\w*|patent\w*)\b',
 'institution':r'\b(?:law\w*|govern\w*|institut\w*|policy|policies|regulat\w*|universit\w*|academy)\b',
 'recognition':r'\b(?:award\w*|prize\w*|medal\w*|elect\w*|honou?r\w*)\b',
 'cost_harm':r'\b(?:injur\w*|illness|disease\w*|exile\w*|imprison\w*|death\w*|violence|exploit\w*|loss\w*)\b',
 'adoption':r'\b(?:adopt\w*|accept\w*|appl\w*|sold|sales|revenue\w*|perform\w*)\b'}
DOMAINS={
 'SCIENCE_TECH':r'physicist|chemist|scientist|mathematician|engineer|astronomer|biologist|inventor|computer|physician|psychologist|geographer|geologist|statistician',
 'HUMANITIES_WRITING':r'writer|philosopher|historian|linguist|economist|poet|journalist|sociologist|anthropologist',
 'ARTS':r'painter|sculptor|architect|composer|artist|designer|photographer',
 'PERFORMANCE':r'actor|actress|singer|musician|director|dancer|comedian|producer',
 'INSTITUTIONS':r'politician|military|diplomat|judge|lawyer|social activist|nobleman|monarch',
 'BUSINESS_EXPLORATION':r'businessperson|entrepreneur|explorer|pilot',
 'RELIGION':r'religious|clergyman',
 'SPORTS':r'player|athlete|swimmer|runner|skater|skier|boxer|gymnast|racer|racing|cyclist|wrestler|coach|fencer|sailor|rower'}

def num(s):
    try:
        v=float(s);return v if math.isfinite(v) else None
    except (ValueError,TypeError):return None

def normalize(s):
    return ''.join(c for c in unicodedata.normalize('NFKD',s).casefold() if c.isalnum())

def era(y):
    if y is None:return 'UNKNOWN'
    return next((n for cutoff,n in [(500,'BEFORE_500'),(1500,'500_1499'),(1800,'1500_1799'),(1900,'1800_1899'),(1950,'1900_1949')] if y<cutoff),'1950_ONWARD')

def domain(occupation):
    return next((k for k,p in DOMAINS.items() if re.search(p,occupation,re.I)),'OTHER_OR_UNKNOWN')

def read_bz(path,delimiter=','):
    with bz2.open(path,'rt',encoding='utf-8-sig',newline='') as f:
        yield from csv.DictReader(f,delimiter=delimiter)

def priority(r):
    # Transparent research ordering. HPI retains its source meaning.
    return (-(r.get('pantheon_hpi') if r.get('pantheon_hpi') is not None else -1),
            -(r.get('language_editions') or 0),-bool(r.get('institution_source_records')),-r.get('signal_categories',0),
            -r.get('event_count',0),r['research_id'])

def select(rows,n):
    cells=collections.defaultdict(lambda:collections.defaultdict(list))
    for r in rows:cells[(r['domain'],r['era'])][r['birthplace_country'] or 'UNKNOWN'].append(r)
    streams={}
    for cell,countries in cells.items():
        queues={c:collections.deque(sorted(rs,key=priority)) for c,rs in countries.items()}
        stream=[]
        while queues:
            for c in sorted(queues,key=lambda c:priority(queues[c][0])):
                stream.append(queues[c].popleft())
                if not queues[c]:del queues[c]
        streams[cell]=collections.deque(stream)
    chosen=[]
    while streams and len(chosen)<n:
        for cell in sorted(streams,key=lambda c:priority(streams[c][0])):
            chosen.append(streams[cell].popleft())
            if not streams[cell]:del streams[cell]
            if len(chosen)==n:break
    return chosen

def write_csv(path,rows):
    iterator=iter(rows);first=next(iterator,None)
    if first is None:return
    with Path(path).open('w',encoding='utf-8-sig',newline='') as f:
        w=csv.DictWriter(f,fieldnames=list(first));w.writeheader()
        def write(r):w.writerow({k:json.dumps(v,ensure_ascii=False) if isinstance(v,(dict,list)) else v for k,v in r.items()})
        write(first)
        for r in iterator:write(r)

def run(a):
    out=Path(a.output).resolve();out.mkdir(parents=True,exist_ok=True)
    legacy={r['en_curid']:r for r in read_bz(a.legacy,'\t')}
    public={};conflicts=[];groups=0
    for p in read_bz(a.pantheon):
        if p.get('is_group','').upper()=='TRUE':groups+=1;continue
        pid=p.get('wp_id','')
        if not pid:continue
        if pid in public and public[pid].get('wd_id')!=p.get('wd_id'):
            conflicts.append(dict(wp_id=pid,old_wd_id=public[pid].get('wd_id'),new_wd_id=p.get('wd_id')));continue
        public[pid]=p
    recognition=collections.defaultdict(list)
    with Path(a.recognition).open(encoding='utf-8-sig',newline='') as f:
        for r in csv.DictReader(f):
            if r.get('wikidata_id'):
                recognition[r['wikidata_id']].append(r['source_family']+':'+r['source_record_id'])
    rx={k:re.compile(v,re.I) for k,v in SIGNALS.items()}
    people={};events_scanned=0;pending=[];previous=None
    conn=sqlite3.connect(Path(a.events).resolve().as_uri()+'?mode=ro',uri=True)
    conn.execute('PRAGMA query_only=ON')
    def flush(pid,records):
        if not records:return
        counts=collections.Counter();years=set();samples=collections.defaultdict(list)
        for name,year,eid,sentence in records:
            years.add(year)
            for k,pat in rx.items():
                if pat.search(sentence):
                    counts[k]+=1
                    if len(samples[k])<3:samples[k].append(eid)
        people[pid]=dict(research_id='WP-'+pid,wp_id=pid,name=records[0][0],event_count=len(records),
            first_event_year=min(years),last_event_year=max(years),distinct_event_years=len(years),signal_categories=len(counts),
            **{k+'_event_signals':counts[k] for k in SIGNALS},event_signal_samples=dict(samples),
            coarse_text_scan='completed_lexical_not_semantic',complete_life_read=False,stage_reconstruction_complete=False)
    for pid,name,year,eid,sentence in conn.execute('SELECT person_id,name,year,event_id,sentence FROM events ORDER BY person_id,year,event_id'):
        events_scanned+=1
        if previous is not None and previous!=pid:flush(previous,pending);pending=[]
        previous=pid;pending.append((name,year,eid,sentence))
    flush(previous,pending);conn.close();base_people=len(people);matched=0;name_conflicts=0
    for pid,p in public.items():
        if pid not in people:
            people[pid]=dict(research_id='WP-'+pid,wp_id=pid,name=p['name'],event_count=0,
                first_event_year=None,last_event_year=None,distinct_event_years=0,signal_categories=0,
                **{k+'_event_signals':0 for k in SIGNALS},event_signal_samples={},
                coarse_text_scan='metadata_enrichment_no_event_text_in_original_source',complete_life_read=False,stage_reconstruction_complete=False)
        else:
            matched+=1
            if normalize(people[pid]['name'])!=normalize(p['name']):name_conflicts+=1
    for pid,r in people.items():
        p=public.get(pid,{});old=legacy.get(pid,{});occ=p.get('occupation',old.get('occupation',''))
        by=num(p.get('birthyear',old.get('birthyear')))
        r.update(wikidata_id=p.get('wd_id'),pantheon_name=p.get('name'),
            name_match='same_wp_id_name_diff_review' if p and normalize(r['name'])!=normalize(p['name']) else 'same_id_or_unmatched',
            birthplace_country=p.get('bplace_country') or old.get('countryName') or None,
            birthplace_is_not_nationality=True,birthyear=by,occupation=occ,domain=domain(occ),era=era(by),
            language_editions=num(p.get('l')),pantheon_hpi=num(p.get('hpi')),
            institution_source_records=recognition.get(p.get('wd_id'),[]),
            identity_status='source_id_linked_not_manually_verified',bibliographic_deep_read='not_started_by_this_scan')
    rows=list(people.values());write_csv(out/'all_people_coarse_profiles.csv',rows)
    tiers={};previous_rows=rows
    for size in a.sizes:
        picked=select(previous_rows,min(size,len(previous_rows)));tiers[str(size)]=picked;previous_rows=picked
        write_csv(out/f'tier_{size}_research_cohort.csv',(
          dict(research_position=i+1,selection_layer=size,layer_research_status='selected_deeper_read_not_completed',
               selection_basis='domain_era_rotation_then_country_rotation;HPI,languages,ID_verified_institution_record,event_signals',**r)
          for i,r in enumerate(picked)))
    deep_ids={r['research_id'] for r in previous_rows};probes=[]
    for signal in ['experiment','change_route','collaboration','institution','cost_harm','adoption']:
        candidates=[r for r in rows if r['research_id'] not in deep_ids and r[signal+'_event_signals']>0]
        for r in select(candidates,80):
            probes.append(dict(probe_id=signal+'-'+r['research_id'],research_id=r['research_id'],name=r['name'],
               mechanism_probe=signal,lexical_hits=r[signal+'_event_signals'],event_ids=r['event_signal_samples'].get(signal,[]),
               status='backward_probe_candidate_not_semantic_confirmation'))
    write_csv(out/'backward_mechanism_probe_candidates.csv',probes)
    write_csv(out/'source_identity_conflicts.csv',conflicts)
    def coverage(rs):
        return dict(people=len(rs),birthplace_countries=len({r['birthplace_country'] for r in rs if r['birthplace_country']}),
          countries_unknown=sum(not r['birthplace_country'] for r in rs),eras=dict(collections.Counter(r['era'] for r in rs)),
          domains=dict(collections.Counter(r['domain'] for r in rs)),with_pantheon_record=sum(r['pantheon_hpi'] is not None for r in rs),
          with_event_text=sum(r['event_count']>0 for r in rs),complete_life_reads_by_this_script=0)
    receipt=dict(policy_version='global-ladder-2026-11-28-v2',events_scanned=events_scanned,original_source_people=base_people,
      pantheon_individual_ids=len(public),pantheon_groups_excluded=groups,pantheon_original_id_overlap=matched,
      added_metadata_people=len(rows)-base_people,unified_source_person_ids=len(rows),id_matched_name_differences_pending=name_conflicts,
      source_id_conflicts=len(conflicts),universe=coverage(rows),tiers={n:coverage(rs) for n,rs in tiers.items()},probes=len(probes),
      selection_is_not_breakthrough_ability_score=True,no_user_named_person_boost=True,
      source_genealogy='CMU and Pantheon share Wikipedia ancestry; not independent historical corroboration',source_database_read_only=True)
    receipt['cohort_hashes']={p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in out.glob('tier_*csv')}
    (out/'ladder_run_receipt.json').write_text(json.dumps(receipt,ensure_ascii=False,indent=2)+'\n')
    print(json.dumps(receipt,ensure_ascii=False))

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    for n in ['events','pantheon','legacy','recognition','output']:p.add_argument('--'+n,required=True)
    p.add_argument('--sizes',nargs='+',type=int,default=[30000,5000,2000,300]);a=p.parse_args()
    if any(n<=0 for n in a.sizes) or any(x<=y for x,y in zip(a.sizes,a.sizes[1:])):p.error('sizes must be descending positive capacities')
    run(a)
