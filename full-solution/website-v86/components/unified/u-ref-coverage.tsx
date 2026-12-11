'use client';

import {useState,type ReactNode} from 'react';
import {ArrowUpRight,Search} from 'lucide-react';
import {fmtNum,t} from '../poju/poju-i18n';
import {OWNERSHIPS,type Ownership} from '../../lib/unified/ref-library';
import type {CoverageDetail,CoveragePage,IdentitySource,RosterScopeView,SchoolCoverageView} from '../../lib/unified/ref-coverage';
import {useU} from './u-api';
import {Empty,ErrorBox,Loading} from './u-kit';
import './u-ref-coverage.css';

const PATH='#/library/coverage';
const ownership:Record<Ownership,string>={national:'国立',public:'公立',private:'私立'};
const appLink=(kind:string,id:string)=>`#/japan/ref/${kind}/${encodeURIComponent(id)}`;
const Source=({url,children}:{url:string;children:ReactNode})=><a href={url} target="_blank" rel="noopener noreferrer">{children}<ArrowUpRight size={13} aria-hidden="true"/></a>;

function IdentitySources({sources}:{sources:IdentitySource[]}){
 return <ul className="urc-sources">{sources.map(source=><li key={source.id}>
  <Source url={source.url}><span lang="ja">{source.title}</span></Source>
  <p lang="ja">{source.scope} · <time dateTime={source.asOf}>{source.asOf}</time></p>
 </li>)}</ul>;
}

function Metrics({facts}:{facts:{label:string;value:string;note?:string}[]}){
 return <dl className="urc-metrics">{facts.map(({label,value,note})=><div key={label}>
  <dt>{label}</dt><dd>{value}{note?<small>{note}</small>:null}</dd>
 </div>)}</dl>;
}

function SchoolLine({school}:{school:SchoolCoverageView}){
 const hasComparison=school.identity!==null;
 return <li className="urc-school">
  <div>
   <h2><a href={`${PATH}/${school.code}`} lang="ja">{school.name}</a></h2>
   <p className="urc-muted"><code>{school.code}</code> · <span lang="ja">{school.prefecture}</span> · {t(ownership[school.ownership])}</p>
   <p className="urc-muted">{school.successor?t('已有继承院校'):hasComparison?t('在校方或机构名录中核对到身份'):t('学校身份等待交叉核对')}</p>
  </div>
  <dl className="urc-school-counts">
   <div><dt>{t('研究室资料卡')}</dt><dd>{fmtNum(school.labs)}</dd></div>
   <div><dt>{t('导师资料卡')}</dt><dd>{fmtNum(school.faculty)}</dd></div>
   <div><dt>{t('已核名单范围')}</dt><dd>{fmtNum(school.checkedScopes)}</dd></div>
  </dl>
 </li>;
}

function Overview({page}:{page:CoveragePage}){
 const totals=page.totals;
 return <>
  <Metrics facts={[
   {label:t('站内院校记录'),value:fmtNum(totals.schools),note:t('已交叉核对 {n} 所',{n:fmtNum(totals.verifiedIdentities)})},
   {label:t('研究室资料卡'),value:fmtNum(totals.labs),note:t('分布在 {n} 所学校',{n:fmtNum(totals.schoolsWithLabs)})},
   {label:t('导师资料卡'),value:fmtNum(totals.faculty),note:t('分布在 {n} 所学校',{n:fmtNum(totals.schoolsWithFaculty)})},
  ]}/>
  <section className="urc-batch" aria-label={t('最新核对批次')}>
   {page.release.supplements?.filter(release=>release.state==='published').map(release=><p key={release.id}>{t('教员补全批次新增 {n} 位，已有记录保持原版。',{n:fmtNum(release.faculty)})}</p>)}
   {page.release.state==='published'?<p>{t('本批新增 {labs} 个研究室、{faculty} 位导师。',{labs:fmtNum(page.release.labs),faculty:fmtNum(page.release.faculty)})}</p>:null}
   {page.release.state==='waiting'?<p>{t('增量目录正在等待基础院校名录对齐。')}</p>:null}
   {page.release.state==='reverted'?<p>{t('新增目录已撤回，原记录和历史引用可查。')}</p>:null}
   <p className="urc-muted">{t('已核对 {schools} 所学校的 {scopes} 个名单范围。分母对应各名单公布的范围。',{schools:fmtNum(totals.scopedSchools),scopes:fmtNum(totals.scopes)})}</p>
  </section>
  <div className="u-actions"><a className="pj-btn" href="/api/v2/ref/coverage/export" download>{t('下载逐校覆盖表')}</a>{page.canCurate?<a className="pj-btn primary" href="#/library/rosters">{t('补全官方名录')}</a>:null}</div>
  <details className="urc-information">
   <summary>{t('查看身份来源与统计口径')}</summary>
   {page.registry?<>
    <p>{t('文部科学省学校代码快照包含 {registered} 条仍登记及 {ceased} 条登记终止的大学代码。',{registered:fmtNum(page.registry.registered),ceased:fmtNum(page.registry.ceased)})} <Source url={page.registry.dataUrl}>{t('下载学校代码原表')}</Source></p>
    {page.registry.history.length?<details>
     <summary>{t('登记终止的院校代码')}</summary>
     <ul className="urc-entry-list">{page.registry.history.map(row=><li key={row.code}>
      <span><span lang="ja">{row.name}</span> · <code>{row.code}</code> · <time dateTime={row.ceasedOn}>{row.ceasedOn}</time></span>
      {row.successorCode&&row.successorName?<a href={`${PATH}/${row.successorCode}`} lang="ja">{row.successorName}</a>:null}
     </li>)}</ul>
    </details>:null}
   </>:null}
   {page.officialTotal?<p>{t('同年度文部科学省学校基本调查统计 {n} 所大学。该项采用调查口径。',{n:fmtNum(page.officialTotal.total)})} <Source url={page.officialTotal.source.url}>{t('查看调查原表')}</Source></p>:null}
   {page.identitySources.length?<IdentitySources sources={page.identitySources}/>:null}
  </details>
 </>;
}

function ScopeDetail({scope}:{scope:RosterScopeView}){
 return <details className="urc-scope">
  <summary>
   <span><span className="urc-muted">{t(scope.kind==='lab'?'研究室名单':'导师名单')}</span><strong lang="ja">{scope.unit}</strong></span>
   <span className="urc-scope-count">{scope.expected===null?t('已收录 {n} 项 · 总数待核',{n:fmtNum(scope.available)}):
    t('已收录 {a} / {b}',{a:fmtNum(scope.available),b:fmtNum(scope.expected)})}</span>
  </summary>
  <p className="urc-muted"><Source url={scope.source.url}><span lang="ja">{scope.source.title}</span></Source> · <time dateTime={scope.source.checkedOn}>{t('核对于 {d}',{d:scope.source.checkedOn})}</time></p>
  {scope.missing!==null&&scope.missing>0?<p className="urc-muted">{t('该名单范围还有 {n} 项待补或待确认关联。',{n:fmtNum(scope.missing)})}</p>:null}
  <ul className="urc-entry-list">{scope.entries.map(entry=><li key={entry.refId??entry.name}>
   <span lang="ja">{entry.name}{entry.role?' · '+entry.role:''}</span>
   {entry.available&&entry.refId?<a href={appLink(scope.kind==='lab'?'jp_lab':'jp_faculty',entry.refId)}>{t('查看资料与准备入口')}</a>:
    <span className="urc-muted">{t('待核')}</span>}
  </li>)}</ul>
 </details>;
}

function SchoolDetail({data}:{data:CoverageDetail}){
 const {school,scopes,identitySources}=data;
 const registered=school.identity?.registration;
 return <>
  <p className="urc-muted"><code>{school.code}</code> · <span lang="ja">{school.prefecture}</span> · {t(ownership[school.ownership])}</p>
  {school.successor?<p>{t('已有继承院校')} · <a href={`${PATH}/${school.successor.code}`} lang="ja">{school.successor.name}</a></p>:null}
  {school.identity?.officialName&&school.identity.officialName!==school.name?<p className="urc-muted">{t('当前名录校名')} · <span lang="ja">{school.identity.officialName}</span></p>:null}
  {registered?.ceasedOn?<p className="urc-muted">{t('代码登记终止日期')} · <time dateTime={registered.ceasedOn}>{registered.ceasedOn}</time></p>:null}
  <div className="urc-school-actions">
   {!school.successor&&!registered?.ceasedOn?<a className="pj-btn primary" href={appLink('jp_school',school.code)}>{t('查看资料与准备入口')}</a>:null}
  </div>
  <p className="urc-muted"><b>{t('校方来源')}</b> · {school.site?<Source url={school.site}>{t('学校官网')}</Source>:t('原文入口待核')}</p>
  <Metrics facts={[
   {label:t('研究室资料卡'),value:fmtNum(school.labs),note:t('{n} 个核到校方详情页',{n:fmtNum(school.labDetails)})},
   {label:t('导师资料卡'),value:fmtNum(school.faculty)},
   {label:t('研究目录'),value:fmtNum(school.directories)},
  ]}/>
  <section className="urc-section" aria-labelledby="coverage-school-scopes">
   <h2 id="coverage-school-scopes">{t('校方名单范围')}</h2>
   {scopes.length?<><p className="urc-muted">{t('已收录数量随目录变动。全校总数仍需逐院系核对。')}</p>{scopes.map(scope=><ScopeDetail scope={scope} key={scope.id}/>)}</>:
    <p className="urc-information">{t('这所学校的院系名单范围尚待核对。上方显示目前可用的记录。')}</p>}
  </section>
  {identitySources.length?<details className="urc-information"><summary>{t('学校身份来源')}</summary><IdentitySources sources={identitySources}/></details>:null}
 </>;
}

export function CatalogueCoverage({schoolCode}:{schoolCode?:string}){
 const [name,setName]=useState(''),[own,setOwn]=useState(''),[mode,setMode]=useState('all');
 const [filters,setFilters]=useState({q:'',own:'',mode:'all'}),[offset,setOffset]=useState(0);
 const query=new URLSearchParams({q:filters.q,mode:filters.mode,offset:String(offset)});
 if(filters.own)query.set('own',filters.own);
 const overview=useU<CoveragePage>(schoolCode?null:`/ref/coverage?${query}`);
 const detail=useU<CoverageDetail>(schoolCode?`/ref/coverage/${encodeURIComponent(schoolCode)}`:null);
 const page=overview.data,record=detail.data?.school.code===schoolCode?detail.data:null;
 const request=schoolCode?detail:overview;
 return <div className="pj-page us-page urc-page">
  <nav className="urc-back" aria-label={t('目录导航')}><a href="#/library/objects">{t('学校与导师')}</a>{schoolCode?<> <span aria-hidden="true">/</span> <a href={PATH}>{t('全国目录覆盖')}</a></>:null}</nav>
  <header className="urc-heading"><h1 lang={record?'ja':undefined}>{record?.school.name??t('全国目录覆盖')}</h1>
   {!schoolCode?<p>{t('按学校看研究室、导师和已核对的官方名单。')}</p>:null}</header>
  <ErrorBox error={request.error} onRetry={request.reload}/>
  {schoolCode?record?<SchoolDetail data={record}/>:!detail.error?<Loading/>:null:<>
   {page?<Overview page={page}/>:!overview.error?<Loading/>:null}
   <form className="urc-filters" onSubmit={event=>{event.preventDefault();setOffset(0);setFilters({q:name.trim(),own,mode});}}>
    <label><span>{t('校名或学校代码')}</span><input type="search" value={name} maxLength={100} onChange={event=>setName(event.target.value)}/></label>
    <label><span>{t('办学类型')}</span><select value={own} onChange={event=>setOwn(event.target.value)}>
     <option value="">{t('全部')}</option>{OWNERSHIPS.map(value=><option key={value} value={value}>{t(ownership[value])}</option>)}
    </select></label>
    <label><span>{t('校方名单范围')}</span><select value={mode} onChange={event=>setMode(event.target.value)}>
     <option value="all">{t('全部')}</option><option value="scoped">{t('已有核对范围')}</option><option value="missing">{t('范围待核对')}</option>
    </select></label>
    <button className="pj-btn primary"><Search size={16} aria-hidden="true"/>{t('查找')}</button>
   </form>
   {page?.rows.length?<>
    <p role="status" className="urc-muted">{t('第 {a}–{b} 条，共 {n} 条',{a:fmtNum(page.offset+1),b:fmtNum(page.offset+page.rows.length),n:fmtNum(page.total)})}</p>
    <ul className="urc-schools">{page.rows.map(school=><SchoolLine key={school.code} school={school}/>)}</ul>
    {page.total>page.limit?<div className="urc-paging"><button type="button" className="pj-btn" disabled={page.offset===0||overview.loading} onClick={()=>setOffset(Math.max(0,page.offset-page.limit))}>{t('上一页')}</button>
     <button type="button" className="pj-btn" disabled={page.offset+page.rows.length>=page.total||overview.loading} onClick={()=>setOffset(page.offset+page.limit)}>{t('下一页')}</button></div>:null}
   </>:page?<Empty title={t('没有找到')}/>:null}
  </>}
 </div>;
}
