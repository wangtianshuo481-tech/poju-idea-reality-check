"""Declared point-in-time replay and immutable binary forecasts; stdlib only.
No network/model run, archive completeness, model-weight leakage or causal claim.
"""
from datetime import datetime, timezone
from dataclasses import dataclass
import hashlib
import json
import math
import sqlite3


def instant(value):
    if not isinstance(value,str):raise ValueError('explicit timezone-aware timestamp required')
    try:t=datetime.fromisoformat(value.replace('Z','+00:00'))
    except ValueError as exc:raise ValueError('invalid timestamp') from exc
    if t.tzinfo is None:raise ValueError('timezone required; date-only cutoffs are ambiguous')
    return t.astimezone(timezone.utc)

def iso(value):return instant(value).isoformat().replace('+00:00','Z')
def nonempty(value):
    if not isinstance(value,str) or not value.strip():raise ValueError('nonempty text required')
    return value

def canonical(value):return json.dumps(value,sort_keys=True,ensure_ascii=False,separators=(',',':'),allow_nan=False)

@dataclass(frozen=True)
class PageVersion:
    source_id: str
    version_id: str
    published_at: str | None
    captured_at: str | None
    content: str
    permitted: bool
    @property
    def content_hash(self):return hashlib.sha256(self.content.encode()).hexdigest()

def freeze_sources(versions, as_of):
    cutoff=instant(as_of);selected={};excluded=[];identities=set();captures={}
    for page in versions:
        nonempty(page.source_id);nonempty(page.version_id)
        if not isinstance(page.content,str) or type(page.permitted) is not bool:raise ValueError('typed page body and permission required')
        identity=(page.source_id,page.version_id)
        if identity in identities:raise ValueError('duplicate immutable page version')
        identities.add(identity)
        reason=None
        if not page.permitted:reason='use_not_permitted'
        elif page.published_at is None or page.captured_at is None:reason='chronology_unknown'
        else:
            public=instant(page.published_at);capture=instant(page.captured_at)
            if public>capture:reason='inconsistent_chronology'
            elif public>cutoff or capture>cutoff:reason='not_available_by_cutoff'
        if reason:excluded.append({'source_id':page.source_id,'version_id':page.version_id,'reason':reason});continue
        capture_key=(page.source_id,iso(page.captured_at))
        if capture_key in captures and captures[capture_key]!=page.content_hash:
            raise ValueError('conflicting versions at same capture instant')
        captures[capture_key]=page.content_hash
        old=selected.get(page.source_id)
        if old is None or instant(page.captured_at)>instant(old.captured_at):selected[page.source_id]=page
        elif instant(page.captured_at)==instant(old.captured_at) and page.version_id>old.version_id:
            selected[page.source_id]=page
    pins=[{'source_id':p.source_id,'version_id':p.version_id,'published_at':iso(p.published_at),
           'captured_at':iso(p.captured_at),'sha256':p.content_hash,'content':p.content} for p in selected.values()]
    return {'as_of':iso(as_of),'sources':sorted(pins,key=lambda p:p['source_id']),'excluded':excluded,
            'archive_completeness_verified':False,'source_truth_verified':False,
            'model_weight_leakage_excluded':False,'no_live_web_fallback':True}

class ForecastLedger:
    def __init__(self,path):
        self.db=sqlite3.connect(path);self.db.row_factory=sqlite3.Row
        self.db.executescript('''CREATE TABLE IF NOT EXISTS forecasts(
          id TEXT PRIMARY KEY,event TEXT,as_of TEXT,made_at TEXT,deadline TEXT,
          probability REAL,mode TEXT,evidence_pins TEXT,model TEXT);
          CREATE TABLE IF NOT EXISTS resolutions(
          forecast_id TEXT PRIMARY KEY,outcome INTEGER,observed_at TEXT,evidence_ref TEXT,
          FOREIGN KEY(forecast_id) REFERENCES forecasts(id));
          CREATE TABLE IF NOT EXISTS source_versions(
          source_id TEXT,version_id TEXT,sha256 TEXT,published_at TEXT,captured_at TEXT,
          PRIMARY KEY(source_id,version_id));''')
        self.db.execute('PRAGMA foreign_keys=ON')
        with self.db:
            for table in ('forecasts','resolutions'):
                if 'record_hash' not in {r[1] for r in self.db.execute('PRAGMA table_info('+table+')')}:
                    self.db.execute('ALTER TABLE '+table+' ADD COLUMN record_hash TEXT')
        # Old unsealed records stay unverified: do not retroactively authenticate history.
    def close(self):self.db.close()
    def record_hash(self,row):
        return hashlib.sha256(canonical({k:row[k] for k in row.keys() if k!='record_hash'}).encode()).hexdigest()
    def check_integrity(self):
        for table in ('forecasts','resolutions'):
            for row in self.db.execute('SELECT * FROM '+table):
                if not row['record_hash'] or self.record_hash(row)!=row['record_hash']:
                    raise ValueError('ledger record changed or lacks a verifiable local seal')
    def register(self,*,forecast_id,event,as_of,made_at,deadline,probability,mode,evidence_pins,model):
        for value in (forecast_id,event,model):nonempty(value)
        if isinstance(probability,bool) or not isinstance(probability,(int,float)) or not math.isfinite(probability) or not 0<=probability<=1:
            raise ValueError('probability in 0..1 required')
        if mode not in {'replay','prospective'}:raise ValueError('separate replay and prospective mode required')
        a,m,d=instant(as_of),instant(made_at),instant(deadline)
        if a>m or a>=d:raise ValueError('information cutoff must precede event window close and not exceed creation')
        if mode=='prospective' and m>=d:raise ValueError('prospective forecast must precede outcome window close')
        if not isinstance(evidence_pins,list) or not evidence_pins:raise ValueError('explicit evidence pins required')
        seen=set();pins=[]
        for pin in evidence_pins:
            if not isinstance(pin,dict):raise ValueError('pin object required')
            for key in ('source_id','version_id'):nonempty(pin.get(key))
            key=(pin['source_id'],pin['version_id'])
            if key in seen:raise ValueError('duplicate or conflicting evidence version in one forecast')
            seen.add(key)
            h=pin.get('sha256')
            if not isinstance(h,str) or len(h)!=64 or any(c not in '0123456789abcdef' for c in h):raise ValueError('body hash required')
            if instant(pin['published_at'])>a or instant(pin['captured_at'])>a:raise ValueError('future evidence pin')
            if instant(pin['published_at'])>instant(pin['captured_at']):raise ValueError('inconsistent source pin')
            if 'content' in pin and hashlib.sha256(pin['content'].encode()).hexdigest()!=h:raise ValueError('source content hash mismatch')
            pins.append((pin['source_id'],pin['version_id'],h,iso(pin['published_at']),iso(pin['captured_at'])))
        with self.db:
            for pin in pins:
                old=self.db.execute('SELECT * FROM source_versions WHERE source_id=? AND version_id=?',pin[:2]).fetchone()
                if old and tuple(old)!=pin:raise ValueError('immutable source version replaced across forecasts')
                self.db.execute('INSERT OR IGNORE INTO source_versions VALUES(?,?,?,?,?)',pin)
            record=dict(id=forecast_id,event=event,as_of=iso(as_of),made_at=iso(made_at),deadline=iso(deadline),
                        probability=float(probability),mode=mode,evidence_pins=canonical(evidence_pins),model=model)
            self.db.execute('INSERT INTO forecasts(id,event,as_of,made_at,deadline,probability,mode,evidence_pins,model,record_hash) VALUES(?,?,?,?,?,?,?,?,?,?)',
                            (*record.values(),self.record_hash(record)))
        return {'forecast_id':forecast_id,'sealed':True,'seal_kind':'local_hash_and_insert_only_API',
                'malicious_storage_owner_tamper_resistance':False,'chronology_independently_verified':False}
    def resolve(self,forecast_id,outcome,observed_at,evidence_ref):
        self.check_integrity()
        if type(outcome) is not bool:raise ValueError('resolved binary outcome required')
        nonempty(evidence_ref)
        r=self.db.execute('SELECT * FROM forecasts WHERE id=?',(forecast_id,)).fetchone()
        if r is None:raise ValueError('forecast missing')
        if instant(observed_at)<instant(r['deadline']):raise ValueError('outcome window not closed')
        record=dict(forecast_id=forecast_id,outcome=int(outcome),observed_at=iso(observed_at),evidence_ref=evidence_ref)
        with self.db:self.db.execute('INSERT INTO resolutions(forecast_id,outcome,observed_at,evidence_ref,record_hash) VALUES(?,?,?,?,?)',
                                    (*record.values(),self.record_hash(record)))
    def scores(self):
        self.check_integrity()
        out={}
        for mode in ('replay','prospective'):
            rows=self.db.execute('SELECT f.*,r.outcome FROM forecasts f JOIN resolutions r ON r.forecast_id=f.id WHERE f.mode=?',(mode,)).fetchall()
            total=self.db.execute('SELECT COUNT(*) FROM forecasts WHERE mode=?',(mode,)).fetchone()[0]
            out[mode]={'registered':total,'resolved':len(rows),'unresolved':total-len(rows),
                       'mean_brier':sum((r['probability']-r['outcome'])**2 for r in rows)/len(rows) if rows else None,
                       'event_ids':[r['id'] for r in rows]}
        out['scope']='binary declared resolved forecasts, modes not pooled; not a calibration curve, personal outcome probability or causal uplift'
        out['prospective_chronology_independently_verified']=False
        out['malicious_storage_owner_tamper_resistance']=False
        return out
