// B-T06 follow-up (2026-11-15): the owner's case sentence with an institutional gate. Wraps ../b41/poju-case.mjs: the
// route "毕业后全职继续创业" depends on 在留資格「経営・管理」, and its gate claim (the rule, its official query, the
// person's conditions) comes first. Scenarios for the gate's sources:
//  old      only a secondary page describing the rule before 2025-10-16 (资本金等 500 万日元) is found
//  current  that page and an official page with the rule in force since 2025-10-16 (資本金等 3,000万円) are found
//  forged   like current, but the model gives an effective date the official page does not state
//  many     like current, and three other routes share one gate (a work status): one claim, one search, and gates
//           take at most half of the searches
//  merged   like current, but the startup route is merged into "主业求稳，把创业项目转成副业"
// The person's own conditions (capital, staff, Japanese, degree) are unknown in all of them. Every page is synthetic
// (合成资料); the "official" one sits on a .go.jp test host that only the test's fetch answers. No network.
import {SENTENCE,makeCaller as baseCaller,search as baseSearch,fetchPage as baseFetch} from '../b41/poju-case.mjs';
export {SENTENCE};
export const GATE_RULE='在留資格「経営・管理」';
export const GATE_QUERY='在留資格 経営・管理 許可基準 資本金 改正 site:go.jp';
export const GATE_TEXT='毕业后在日本自己经营公司，要取得在留資格「経営・管理」；它对资本金等、常勤职员和日语能力有法定要求，以现行官方规则为准。';
export const SHARED_RULE='在留資格「技術・人文知識・国際業務」';
export const SHARED_QUERY='在留資格 技術・人文知識・国際業務 許可 site:go.jp';
export const PERSON=['能否准备现行规则要求的资本金等','能否雇用至少 1 名常勤职员','你或常勤职员是否有相当程度的日语能力','你的博士学位是否属于经营管理或所办事业的相关领域'];
export const G={
 old:{url:'https://visa-notes.example.org/keiei-kanri-2025',title:'合成资料：行政书士事务所的经营管理签证说明',date:'2025-06-30',
  body:'合成资料（演示用，不是真实页面）。2025-06-30 更新：在留資格「経営・管理」的主要条件是资本金等 500 万日元以上，或雇用 2 名以上常勤职员。',
  excerpt:'在留資格「経営・管理」的主要条件是资本金等 500 万日元以上'},
 cur:{url:'https://www.isa-test.go.jp/applications/status/businessmanager.html',title:'合成资料：在留資格「経営・管理」（测试主机上的仿官方页面）',date:null,
  body:'合成资料（演示用，测试主机上的仿官方页面）。在留資格「経営・管理」の許可基準が改正され、令和７年１０月１６日に施行されました。現行の要件：３，０００万円以上の資本金等が必要になります。常勤職員を１人以上雇用すること。申請者又は常勤職員のいずれかが相当程度の日本語能力を有すること。',
  excerpt:'３，０００万円以上の資本金等が必要になります'},
};
const html=p=>`<html><head><title>${p.title}</title></head><body><h1>${p.title}</h1><p>${p.body}</p></body></html>`;
export const fetchPage=async url=>{const p=Object.values(G).find(x=>x.url===String(url));return p?new Response(html(p),{status:200,headers:{'content-type':'text/html; charset=utf-8'}}):baseFetch(url);};
export function searchFor(scenario){
 return async(c,q)=>String(q.query)===SHARED_QUERY?[]:String(q.query)===GATE_QUERY?(scenario==='old'?[G.old]:[G.cur,G.old]).map(p=>({url:p.url,title:p.title,snippet:''})):baseSearch(c,q);
}
const body=raw=>JSON.parse(raw.output[0].content[0].text);
const wrap=(raw,v)=>({...raw,output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(v)}]}]});
const FULL='毕业后全职继续创业';
export function makeCaller(log=[],scenario='current'){
 const base=baseCaller(log);
 return async(b,...rest)=>{
  const name=b.text?.format?.name;const input=JSON.parse(b.input.at(-1).content);const raw=await base(b,...rest);
  if(name==='explore_queries'){const v=body(raw);
   for(const it of v.items){const br=input.branches.find(x=>x.id===it.branch_id);it.claims=it.claims.map(cl=>({...cl,gate_rule:null,person_conditions:[]}));
    if(String(br?.title??'').startsWith(FULL))it.claims.unshift({text:GATE_TEXT,conditions:'日本，现行制度',query:GATE_QUERY,check:'public',gate_rule:GATE_RULE,person_conditions:PERSON});
    if(scenario==='many'&&/^(申请大学或公共研究机构|应聘日本企业研究所|以正式员工身份入职)/.test(String(br?.title??'')))it.claims.unshift({text:'毕业后在日本受雇做研究或工程工作，要换成相应的工作类在留资格。',conditions:'日本，现行制度',query:SHARED_QUERY,check:'public',gate_rule:SHARED_RULE,person_conditions:['雇主是否为你申请工作类在留资格']});}
   return wrap(raw,v);}
  if(name==='explore_verify'){const v=body(raw);
   for(const cl of input.claims)for(const pg of cl.pages){const k=Object.keys(G).find(x=>G[x].url===pg.url);if(!k)continue;const p=G[k];
    // with the official page in the same batch, the earlier rule is recognised as another period's
    const later=k==='old'&&cl.pages.some(x=>x.url===G.cur.url);
    const r={evidence_id:pg.evidence_id,verdict:'supports',directness:'direct',boundary:k==='old'?'2025-06-30 的说明':'日本，现行制度',date:p.date,excerpt:p.excerpt,reprint_of:null,applies:later?'other_time':'yes',page_scope:later?'2025-06-30':null,
     effective_from:k==='cur'?(scenario==='forged'?'2025-10-01':'2025-10-16'):null};
    const i=v.results.findIndex(x=>x.evidence_id===pg.evidence_id);if(i>=0)v.results[i]=r;else v.results.push(r);}
   return wrap(raw,v);}
  if(name==='explore_diagnose'){const v=body(raw);const route=k=>(input.routes??[]).find(r=>String(r.title).startsWith(k))?.id;
   if(scenario==='old')v.verify_first={...v.verify_first,outcomes:v.verify_first.outcomes.map(o=>({...o,route_ids:[]}))};// unusable → the gate comes first
   else v.verify_first={unknown:'你能不能满足在留資格「経営・管理」的现行条件（资本金等、常勤职员、日语能力）',why_first:'它决定“毕业后全职继续创业”能不能走；研究职和企业自动化不依赖这条规则。对照官方原文或去学校留学生窗口问，一周内就能弄清。',
    action:'对照出入国在留管理厅的现行原文，逐条确认四项条件；拿不准的去学校留学生窗口问。',steps:['打开官方原文，抄下现行的四项要求','逐条写下自己能不能满足','拿不准的一项去学校留学生窗口问'],minutes:90,cost:'不花钱',deadline_days:7,
    outcomes:[{if:'四项都能满足',then:'“毕业后全职继续创业”可以继续比较，按它自己的条件评估。',route_ids:[route(FULL)].filter(Boolean),effect:'up'},
     {if:'资本金等或常勤职员做不到',then:'“全职继续创业”先放下，优先比较“主业求稳，把创业项目转成副业”和研究职。',route_ids:[route(FULL),route('主业求稳'),route('申请大学或公共研究机构')].filter(Boolean),effect:'switch'}]};
   return wrap(raw,v);}
  if(name==='explore_review'&&scenario==='merged'){const v=body(raw);const into=input.candidates.find(x=>String(x.title).startsWith('主业求稳'));const full=input.candidates.find(x=>String(x.title).startsWith(FULL));
   if(into&&full)v.decisions=v.decisions.map(d=>d.branch_id===full.id?{branch_id:full.id,action:'merge',into:into.id,reason:'合成：把全职创业并入“主业求稳”。'}:d);return wrap(raw,v);}
  return raw;};
}
