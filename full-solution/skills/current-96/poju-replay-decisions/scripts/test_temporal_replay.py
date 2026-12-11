from dataclasses import FrozenInstanceError
import os
import itertools
import hashlib
import sqlite3
import tempfile
import unittest
from temporal_replay import PageVersion,freeze_sources,ForecastLedger,instant
from epochal_adapter import EpochalPortal,NoRedirect

ASOF='2020-01-01T00:00:00Z'
class TemporalTests(unittest.TestCase):
    def page(self,**kwargs):
        d=dict(source_id='s',version_id='v1',published_at='2019-12-01T00:00:00Z',captured_at='2019-12-02T00:00:00Z',content='then-known',permitted=True)
        d.update(kwargs);return PageVersion(**d)
    def test_latest_prior_version_only(self):
        old=self.page();new=self.page(version_id='v2',captured_at='2019-12-31T23:00:00Z',content='updated')
        future=self.page(version_id='v3',captured_at='2020-02-01T00:00:00Z',content='outcome')
        r=freeze_sources([future,old,new],ASOF)
        self.assertEqual(r['sources'][0]['version_id'],'v2');self.assertEqual(len(r['excluded']),1)
        self.assertFalse(r['model_weight_leakage_excluded'])
    def test_later_biography_not_then_known(self):
        r=freeze_sources([self.page(published_at='2021-01-01T00:00:00Z',captured_at='2021-01-02T00:00:00Z')],ASOF)
        self.assertEqual(r['sources'],[])
    def test_unknown_capture_is_not_assumed_available(self):
        r=freeze_sources([self.page(captured_at=None)],ASOF)
        self.assertEqual(r['excluded'][0]['reason'],'chronology_unknown')
    def test_rights_false_excluded(self):
        self.assertEqual(freeze_sources([self.page(permitted=False)],ASOF)['sources'],[])
    def test_string_false_rejected(self):
        with self.assertRaises(ValueError):freeze_sources([self.page(permitted='false')],ASOF)
    def test_conflicting_version_id_rejected(self):
        with self.assertRaises(ValueError):freeze_sources([self.page(),self.page(content='changed')],ASOF)
    def test_same_timestamp_conflict_is_not_arbitrarily_selected(self):
        with self.assertRaises(ValueError):freeze_sources([self.page(),self.page(version_id='v2',content='different')],ASOF)
    def test_earlier_conflict_rejected_in_every_input_order(self):
        pages=[self.page(content='A'),self.page(version_id='v2',content='B'),self.page(version_id='v3',captured_at='2019-12-31T00:00:00Z',content='C')]
        for order in itertools.permutations(pages):
            with self.subTest(order=[p.version_id for p in order]),self.assertRaises(ValueError):freeze_sources(order,ASOF)
    def test_timezone_must_be_explicit(self):
        for v in ['2020-01-01','2020-01-01T00:00:00']:
            with self.subTest(v=v),self.assertRaises(ValueError):instant(v)
    def test_timezone_offsets_same_instant(self):
        self.assertEqual(instant(ASOF),instant('2020-01-01T09:00:00+09:00'))
    def test_future_model_knowledge_is_not_certified_away(self):
        r=freeze_sources([self.page()],ASOF)
        self.assertFalse(r['model_weight_leakage_excluded']);self.assertFalse(r['archive_completeness_verified'])

class ForecastTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.path=os.path.join(self.tmp.name,'f.db');self.l=ForecastLedger(self.path)
        self.pins=freeze_sources([PageVersion('s','v','2019-12-01T00:00:00Z','2019-12-02T00:00:00Z','body',True)],ASOF)['sources']
    def tearDown(self):self.l.close();self.tmp.cleanup()
    def data(self,**kwargs):
        d=dict(forecast_id='f',event='在2020年2月前收到邀请',as_of=ASOF,made_at=ASOF,deadline='2020-02-01T00:00:00Z',probability=.8,mode='prospective',evidence_pins=self.pins,model='declared-model')
        d.update(kwargs);return d
    def test_saved_forecast_cannot_be_overwritten(self):
        self.l.register(**self.data())
        with self.assertRaises(sqlite3.IntegrityError):self.l.register(**self.data(probability=1))
    def test_late_forecast_cannot_masquerade_as_prospective(self):
        with self.assertRaises(ValueError):self.l.register(**self.data(made_at='2020-03-01T00:00:00Z'))
    def test_replay_can_be_after_resolution_but_separate(self):
        self.l.register(**self.data(mode='replay',made_at='2026-11-26T00:00:00Z'))
        self.l.resolve('f',True,'2020-02-02T00:00:00Z','result-reference')
        r=self.l.scores();self.assertEqual(r['prospective']['resolved'],0);self.assertAlmostEqual(r['replay']['mean_brier'],.04)
    def test_unresolved_denominator_is_reported(self):
        self.l.register(**self.data());r=self.l.scores()['prospective']
        self.assertEqual(r['unresolved'],1);self.assertIsNone(r['mean_brier'])
    def test_outcome_before_window_close_is_rejected(self):
        self.l.register(**self.data())
        with self.assertRaises(ValueError):self.l.resolve('f',True,'2020-01-02T00:00:00Z','e')
    def test_outcome_cannot_be_overwritten(self):
        self.l.register(**self.data());self.l.resolve('f',True,'2020-02-02T00:00:00Z','e')
        with self.assertRaises(sqlite3.IntegrityError):self.l.resolve('f',False,'2020-02-02T00:00:00Z','e2')
    def test_string_outcome_and_bool_probability_rejected(self):
        with self.assertRaises(ValueError):self.l.register(**self.data(probability=True))
        self.l.register(**self.data())
        with self.assertRaises(ValueError):self.l.resolve('f','false','2020-02-02T00:00:00Z','e')
    def test_source_hash_mismatch_rejected(self):
        bad=[dict(self.pins[0],content='replacement')]
        with self.assertRaises(ValueError):self.l.register(**self.data(evidence_pins=bad))
    def test_cross_call_same_version_cannot_change_body(self):
        self.l.register(**self.data())
        body='replacement';pin=dict(self.pins[0],content=body,sha256=hashlib.sha256(body.encode()).hexdigest())
        with self.assertRaises(ValueError):self.l.register(**self.data(forecast_id='f2',evidence_pins=[pin]))
    def test_conflicting_pins_within_one_record_rejected(self):
        with self.assertRaises(ValueError):self.l.register(**self.data(evidence_pins=self.pins+self.pins))
    def test_direct_sql_change_is_detected_by_local_seal(self):
        self.l.register(**self.data());self.l.resolve('f',True,'2020-02-02T00:00:00Z','e')
        self.l.db.execute('UPDATE forecasts SET probability=1');self.l.db.commit()
        with self.assertRaises(ValueError):self.l.scores()
    def test_direct_resolution_change_is_detected(self):
        self.l.register(**self.data());self.l.resolve('f',True,'2020-02-02T00:00:00Z','e')
        self.l.db.execute('UPDATE resolutions SET outcome=0');self.l.db.commit()
        with self.assertRaises(ValueError):self.l.scores()
    def test_reopen_preserves_prediction(self):
        self.l.register(**self.data());self.l.close();self.l=ForecastLedger(self.path)
        self.assertEqual(self.l.scores()['prospective']['registered'],1)

class AdapterTests(unittest.TestCase):
    def test_host_fixed_asof_headers_and_endpoint(self):
        seen=[]
        def send(req,timeout):seen.append((req,timeout));return {'as_of':ASOF,'results':[]}
        portal=EpochalPortal(ASOF,'fixture-key',send)
        portal.search('historical fact',2)
        req,timeout=seen[0]
        self.assertEqual(req.full_url,'https://api.epochal.com/v1/time-portal/search')
        self.assertEqual(req.get_header('Accept-datetime'),ASOF);self.assertEqual(timeout,15)
        self.assertNotIn('fixture-key',repr(portal))
        with self.assertRaises(FrozenInstanceError):portal.as_of='2026-01-01T00:00:00Z'
    def test_http_success_with_page_error_is_not_evidence(self):
        portal=EpochalPortal(ASOF,'fixture',lambda req,t:{'status':'error','page_error':'missing'})
        with self.assertRaises(ValueError):portal.fetch('https://example.org')
    def test_failure_has_no_live_web_fallback_or_retry(self):
        calls=[]
        def send(req,t):calls.append(req.full_url);raise TimeoutError('fixture')
        with self.assertRaises(TimeoutError):EpochalPortal(ASOF,'fixture',send).search('x')
        self.assertEqual(len(calls),1)
    def test_only_read_endpoints_exposed(self):
        with self.assertRaises(ValueError):EpochalPortal(ASOF,'fixture').request('sandbox',{})
    def test_redirect_never_follows_key(self):
        r=NoRedirect().redirect_request(None,None,302,'m',{},'https://other.example')
        self.assertIsNone(r)
    def test_missing_key_rejected_before_network(self):
        with self.assertRaises(ValueError):EpochalPortal(ASOF,'')
    def test_missing_cutoff_echo_rejected(self):
        with self.assertRaises(ValueError):EpochalPortal(ASOF,'fixture',lambda req,t:{'results':[]}).search('x')
    def test_different_cutoff_echo_rejected(self):
        with self.assertRaises(ValueError):EpochalPortal(ASOF,'fixture',lambda req,t:{'as_of':'2021-01-01T00:00:00Z','results':[]}).search('x')
    def test_same_instant_offset_echo_accepted(self):
        result=EpochalPortal(ASOF,'fixture',lambda req,t:{'as_of':'2020-01-01T09:00:00+09:00','results':[]}).search('x')
        self.assertEqual(result['results'],[])
    def test_invalid_cutoff_echo_rejected(self):
        for v in [None,[],{},'2020-01-01']:
            with self.subTest(v=v),self.assertRaises(ValueError):
                EpochalPortal(ASOF,'fixture',lambda req,t:{'as_of':v,'results':[]}).search('x')

if __name__=='__main__':unittest.main()
