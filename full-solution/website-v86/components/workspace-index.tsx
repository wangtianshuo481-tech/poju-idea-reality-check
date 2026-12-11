'use client';

import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { ArrowLeft, ArrowRight, BookOpen, Copy, Download, FileText, MessageCircle, Search } from 'lucide-react';
import type { Self, WorldEvent } from '../lib/world-types';
import type { StudioWorld } from '../lib/studio-types';
import { profileContextVersion, workspaceFor } from '../lib/studio-types';
import type { WorkspaceIndexItem, WorkspaceIndexPage, WorkspaceRecordDetail, WorkspaceSearchType, RevisionBasis } from '../lib/workspace-index-types';
import { ResponseText } from './response-text';
import { MessageSources } from './chat-reading';
import './workspace-index.css';
import {SaveManuscript,ManuscriptList} from './manuscript-workspace';

type Request = (path: string, body?: unknown, method?: string) => Promise<any>;
type Open = (item: WorkspaceIndexItem) => void;
type Context = { world: StudioWorld; actor: Self | null; request: Request };
type Action = (event: WorldEvent) => void | Promise<void>;
export type WorkspaceSearchSnapshot = { query: string; type: WorkspaceSearchType; selfId: string; submitted: boolean };
const TYPE_LABELS: Record<WorkspaceSearchType, string> = { all: '全部内容', selves: '分身', materials: '材料', messages: '对话原话', results: '全部AI回复', manuscripts: '保留稿' };
const KIND_LABELS = { self: '分身', material: '材料', message: '对话原话', result: 'AI回复', manuscript: '保留稿' };

/** A reading scope only. It neither supplies a model context nor grants access. */
export function workspaceIndexScope(world: StudioWorld, actor: Self | null) {
  return `${world.ownerKey}:${world.generation}:${actor?.id ?? 'none'}:${actor?.lifecycleVersion ?? 0}:${actor ? profileContextVersion(workspaceFor(world, actor.id)) : 0}`;
}
export function checkedIndexPage(value: unknown, world: StudioWorld, selfId?: string, resultsOnly = false): WorkspaceIndexPage {
  const p = value as WorkspaceIndexPage;
  if (!p || p.ownerKey !== world.ownerKey || p.generation !== world.generation || p.selfId !== (selfId ?? null) || !Array.isArray(p.items) || p.items.length > 60 || typeof p.scopeNote !== 'string' || typeof p.hasMore !== 'boolean' || !(p.nextCursor === null || typeof p.nextCursor === 'string' && p.nextCursor.length <= 4096) || p.hasMore !== Boolean(p.nextCursor)) throw Error('内容范围或分页信息未能核对，请重新读取；没有载入其他账户的内容。');
  const allowed = new Set(world.selves.map(s => s.id));
  if (p.items.some(i => !i || !['self', 'material', 'message', 'result', 'manuscript'].includes(i.kind) || resultsOnly && i.kind !== 'result' || typeof i.id !== 'string' || typeof i.selfId !== 'string' || !allowed.has(i.selfId) || selfId && i.selfId !== selfId || typeof i.selfName !== 'string' || typeof i.title !== 'string' || typeof i.snippet !== 'string' || typeof i.createdAt !== 'string' || !Number.isInteger(i.version) || i.version < 1 || typeof i.historical !== 'boolean' || typeof i.readOnly !== 'boolean' || typeof i.canContinue !== 'boolean' || typeof i.restriction !== 'string' || i.canContinue && (i.historical || i.readOnly) || (i.kind === 'message' || i.kind === 'result') && !['user', 'speech'].includes(i.eventType ?? '') || i.kind === 'result' && i.eventType !== 'speech')) throw Error('结果的分身归属或记录类型未能核对，请刷新列表；原记录没有修改。');
  return p;
}
export function checkedRecord(value: unknown, world: StudioWorld, actor: Self, eventId: string): WorkspaceRecordDetail {
  const d = value as WorkspaceRecordDetail;
  if (!d || d.ownerKey !== world.ownerKey || d.generation !== world.generation || d.selfId !== actor.id || !d.event || d.event.id !== eventId || d.event.selfId !== actor.id || !['user', 'speech'].includes(d.event.type) || typeof d.event.text !== 'string' || typeof d.event.createdAt !== 'string' || d.record?.id !== eventId || d.record.selfId !== actor.id || d.record.eventType !== d.event.type || !['message', 'result'].includes(d.record.kind)) throw Error('原记录的范围未能核对，没有打开其他分身内容。');
  checkedIndexPage({ ownerKey: d.ownerKey, generation: d.generation, selfId: actor.id, items: [d.record], nextCursor: null, hasMore: false, scopeNote: '' }, world, actor.id);
  if (d.revision !== undefined && (!validRevisionBasis(d.revision) || d.event.type !== 'speech' || d.revision.targets.length !== 1 || d.revision.targets[0].eventId !== eventId || d.revision.targets[0].text !== d.event.text)) throw Error('原稿与原始条件的关联未能核对，请重新读取；没有加入当前输入。');
  return d;
}
const revisionObject = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === 'object' && !Array.isArray(value));
const revisionId = (value: unknown) => typeof value === 'string' && /^[\w-]{1,100}$/.test(value);
const revisionHash = (value: unknown) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
function revisionSpans(value: unknown) {
  if (!Array.isArray(value) || value.length > 8) return false;
  let previousEnd = 0;
  return value.every(span => {
    if (!revisionObject(span) || Object.keys(span).sort().join(',') !== 'end,start,text' || !Number.isSafeInteger(span.start) || !Number.isSafeInteger(span.end) || Number(span.start) < previousEnd || Number(span.end) <= Number(span.start) || Number(span.end) > 4000 || typeof span.text !== 'string' || span.text.length !== Number(span.end) - Number(span.start)) return false;
    previousEnd = Number(span.end); return true;
  });
}
/** Shape checks do not turn original user statements into verified facts. */
export function validRevisionBasis(value: unknown): value is RevisionBasis {
  if (!revisionObject(value) || value.version !== 1 || Object.keys(value).some(key => !['version','targets','ownerInputs','priorTargets','requestSpans'].includes(key))) return false;
  const targets = (items: unknown) => Array.isArray(items) && items.length <= 4 && items.every(item => revisionObject(item) && Object.keys(item).every(key=>['eventId','hash','text','manuscript'].includes(key)) && revisionId(item.eventId) && typeof item.text === 'string' && item.text.trim().length > 0 && item.text.length <= (item.manuscript===undefined?3000:12000) && revisionHash(item.hash) && (item.manuscript===undefined||revisionObject(item.manuscript)&&Object.keys(item.manuscript).sort().join(',')==='editor,manuscriptId,revisionId'&&revisionId(item.manuscript.manuscriptId)&&revisionId(item.manuscript.revisionId)&&typeof item.manuscript.editor==='string'&&['original','owner','ai'].includes(item.manuscript.editor))) && new Set(items.map(item => item.eventId)).size === items.length;
  if (!targets(value.targets) || !(value.targets as unknown[]).length || value.priorTargets !== undefined && !targets(value.priorTargets) || !Array.isArray(value.ownerInputs) || value.ownerInputs.length > 40 || value.ownerInputs.some(item => !revisionObject(item) || Object.keys(item).sort().join(',') !== 'eventId,hash,spans' || !revisionId(item.eventId) || !revisionHash(item.hash) || !revisionSpans(item.spans)) || new Set(value.ownerInputs.map(item => item.eventId)).size !== value.ownerInputs.length || value.requestSpans !== undefined && !revisionSpans(value.requestSpans)) return false;
  const b = value as unknown as RevisionBasis;
  return b.targets.reduce((sum,item) => sum + item.text.length,0) + (b.priorTargets ?? []).reduce((sum,item) => sum + item.text.length,0) + b.ownerInputs.reduce((sum,item) => sum + item.spans.reduce((count,span) => count + span.text.length,0),0) + (b.requestSpans ?? []).reduce((sum,span) => sum + span.text.length,0) <= 18000;
}
export async function checkRevisionTargets(revision?: RevisionBasis) {
  if (!revision) return;
  for (const target of [...revision.targets, ...(revision.priorTargets ?? [])]) {
    const digest = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(target.text));
    const hash = [...new Uint8Array(digest)].map(value => value.toString(16).padStart(2,'0')).join('');
    if (hash !== target.hash) throw Error('原稿指纹未能核对，请重新读取；没有采用这份改稿依据。');
  }
}
export function RevisionConditions({ revision }: { revision: RevisionBasis }) {
  return <section className="studio-revision-conditions" aria-label="原始条件"><h4>原始条件 · 关联的用户原话</h4><p>以下是关联原话的片段，请核对事实、否定和考虑状态；这些片段没有经过事实核验。选中的稿件另作待修改文本。</p>{revision.ownerInputs.length ? <details><summary>查看{revision.ownerInputs.length}条原始用户表达</summary>{revision.ownerInputs.map((item,index) => <article key={item.eventId}><h5>原始表达{index+1}</h5>{item.spans.map((span,part) => <p className="st-whitespace" key={part}>{span.text}</p>)}</article>)}</details> : <p>没有可关联核对的原始用户表达；请在本轮补充需要保留的条件。</p>}</section>;
}
function RevisionComparison({ revision, currentText }: { revision: RevisionBasis; currentText: string }) {
  const previous = revision.priorTargets ?? [];
  return <section className="studio-revision-comparison" aria-label="改稿前后对照"><p>这里展示原稿、本次AI改稿和关联原始条件，供你核对；没有进行语义保真或事实核验。</p>{previous.length ? <><details><summary>查看本次修改前的稿件 · {previous.reduce((sum,item)=>sum+item.text.length,0)}系统字符</summary>{previous.map(item=><p key={item.eventId} className="st-whitespace">{item.text}</p>)}</details><details><summary>查看本次AI改稿 · {currentText.length}系统字符</summary><p className="st-whitespace">{currentText}</p></details></> : <p>这条回复没有可核对的明确改稿原稿关系。</p>}<RevisionConditions revision={revision}/></section>;
}
/** Opens a normal scoped record endpoint only; never sends a model request. */
export function MessageRevision({ world, actor, event, request }: { world: StudioWorld; actor: Self; event: WorldEvent; request: Request }) {
  const scope = workspaceIndexScope(world,actor)+':'+event.id, liveScope=useRef(scope), alive=useRef(true), serial=useRef(0), lock=useRef(false);
  liveScope.current=scope;
  const [state,setState]=useState<{key:string;open:boolean;busy:boolean;detail:WorkspaceRecordDetail|null;error:string}>({key:scope,open:false,busy:false,detail:null,error:''});
  useEffect(()=>{alive.current=true;serial.current++;lock.current=false;setState({key:scope,open:false,busy:false,detail:null,error:''});return()=>{alive.current=false;serial.current++;};},[scope]);
  const own=state.key===scope?state:null;
  const load=async()=>{if(lock.current)return;lock.current=true;const ticket=++serial.current,current=()=>alive.current&&liveScope.current===scope&&serial.current===ticket;setState({key:scope,open:true,busy:true,detail:null,error:''});try{const detail=checkedRecord(await request(`/api/selves/${encodeURIComponent(actor.id)}/records/${encodeURIComponent(event.id)}`),world,actor,event.id);if(detail.event.text!==event.text)throw Error('这条原记录已变化，请刷新聊天后核对。');await checkRevisionTargets(detail.revision);if(current())setState({key:scope,open:true,busy:false,detail,error:''});}catch(error){if(current())setState({key:scope,open:true,busy:false,detail:null,error:(error as Error).message});}finally{if(current())lock.current=false;}};
  return <div className="studio-message-revision"><button type="button" className="studio-text-btn" aria-expanded={Boolean(own?.open)} disabled={own?.busy} onClick={()=>{if(own?.open){setState(previous=>({...previous,open:false}));return;}if(own?.detail){setState(previous=>({...previous,open:true}));return;}return load();}}>对照改稿前后</button>{own?.open&&<div>{own.busy&&<p role="status">正在核对原稿及原始条件…</p>}{own.error&&<><p role="alert">{own.error}</p><button type="button" className="studio-text-btn" onClick={load}>重新核对改稿</button></>}{own.detail?.revision?<RevisionComparison revision={own.detail.revision} currentText={own.detail.event.text}/>:own.detail&&<p>这条记录尚无可重建的改稿依据；原回复保留供回看。</p>}</div>}</div>;
}
function mergeItems(previous: WorkspaceIndexItem[], next: WorkspaceIndexItem[]) {
  const records = new Map(previous.map(i => [i.kind + ':' + i.id, i]));
  for (const item of next) records.set(item.kind + ':' + item.id, item);
  return [...records.values()];
}
const localDate = (text: string) => Number.isNaN(Date.parse(text)) ? '时间未记录' : new Date(text).toLocaleString('zh-CN');
function IndexCard({ item, onOpen }: { item: WorkspaceIndexItem; onOpen: Open }) {
  const Icon = item.kind === 'material' ? BookOpen : item.kind === 'message' ? MessageCircle : FileText;
  return <button type="button" className="wi-result" onClick={() => onOpen(item)} aria-label={`打开${KIND_LABELS[item.kind]}：${item.title}`}>
    <span className="wi-result-icon"><Icon size={20} /></span><span className="wi-result-body"><span className="wi-result-meta">{KIND_LABELS[item.kind]} · {item.selfName}{item.topicTitle && <> · {item.topicTitle}</>}{item.kind !== 'self' && <> · {localDate(item.createdAt)}</>}</span><strong>{item.title}</strong><span className="wi-result-snippet">{item.snippet || '打开查看已保存的内容'}</span>{item.readOnly && <span className="wi-historical">{item.restriction || '历史原文，仅供回看'}</span>}</span><ArrowRight size={17} />
  </button>;
}

export function WorkspaceSearch({ world, actor, request, onOpen, initialState, onStateChange }: Context & { onOpen: Open; initialState?: WorkspaceSearchSnapshot; onStateChange?: (state: WorkspaceSearchSnapshot) => void }) {
  const [query, setQuery] = useState(''), [type, setType] = useState<WorkspaceSearchType>('all'), [onlyCurrent, setOnlyCurrent] = useState(false);
  const [state, setState] = useState<{ key: string; page: WorkspaceIndexPage | null; busy: boolean; error: string; searched: boolean; query: string; type: WorkspaceSearchType; selfId?: string }>({ key: '', page: null, busy: false, error: '', searched: false, query: '', type: 'all' });
  const scope = workspaceIndexScope(world, actor), liveScope = useRef(scope), sequence = useRef(0), alive = useRef(true), lock = useRef(false), latest = useRef({ world, actor });
  liveScope.current = scope; latest.current = { world, actor };
  useEffect(() => {
    alive.current = true; sequence.current++; lock.current = false;
    const saved = initialState && typeof initialState.query === 'string' && initialState.query.length <= 100 && Object.hasOwn(TYPE_LABELS, initialState.type) && (initialState.selfId === '' || initialState.selfId === actor?.id) && typeof initialState.submitted === 'boolean' ? initialState : { query: '', type: 'all' as const, selfId: '', submitted: false };
    setQuery(saved.query); setType(saved.type); setOnlyCurrent(Boolean(saved.selfId)); setState({ key: scope, page: null, busy: false, error: '', searched: false, query: '', type: 'all' });
    if (saved.submitted && saved.query.trim()) void load(false, saved);
    return () => { alive.current = false; sequence.current++; };
  }, [scope]);
  const remember = (change: Partial<WorkspaceSearchSnapshot>) => { if (alive.current && liveScope.current === scope) onStateChange?.({ query, type, selfId: onlyCurrent ? actor?.id ?? '' : '', submitted: false, ...change }); };
  const load = async (more = false, preset?: WorkspaceSearchSnapshot) => {
    if (lock.current || liveScope.current !== scope) return;
    const q = (more ? state.query : preset?.query ?? query).trim(), selectedType = more ? state.type : preset?.type ?? type, selfId = more ? state.selfId : preset ? preset.selfId || undefined : onlyCurrent ? actor?.id : undefined;
    if (!q || q.length > 100) { setState(s => ({ ...s, key: scope, error: '请输入1—100字的关键词，只查找已经保存的内容。' })); return; }
    if (!more && onlyCurrent && !actor) { setState(s => ({ ...s, key: scope, error: '请先选择一个分身，或改为搜索全部分身。' })); return; }
    if (more && (state.key !== scope || !state.page?.nextCursor)) return;
    const ticket = ++sequence.current, current = () => alive.current && liveScope.current === scope && sequence.current === ticket;
    lock.current = true;
    if (!more && !preset) remember({ query: q, type: selectedType, selfId: selfId ?? '', submitted: true });
    setState(s => ({ ...s, key: scope, busy: true, error: '', searched: true, query: q, type: selectedType, selfId, page: more && s.key === scope ? s.page : null }));
    try {
      const params = new URLSearchParams({ q, type: selectedType }); if (selfId) params.set('selfId', selfId); if (more && state.page?.nextCursor) params.set('cursor', state.page.nextCursor);
      const page = checkedIndexPage(await request('/api/workspace-search?' + params), latest.current.world, selfId);
      if (!current()) return;
      setState(s => ({ ...s, page: { ...page, items: more ? mergeItems(s.page?.items ?? [], page.items) : page.items }, busy: false, error: '' }));
    } catch (e) { if (current()) setState(s => ({ ...s, busy: false, error: e instanceof Error ? e.message : '暂时无法查找，请重试；原内容没有修改。' })); }
    finally { if (current()) lock.current = false; }
  };
  const own = state.key === scope ? state : null;
  const open: Open = item => { if (alive.current && liveScope.current === scope && own?.page?.items.some(i => i.kind === item.kind && i.id === item.id) && world.selves.some(s => s.id === item.selfId)) onOpen(item); };
  return <section className="wi-workspace" aria-label="搜索我的内容"><header className="wi-heading"><span><Search size={24} /></span><div><h3>找回已经保存的内容</h3><p>搜索分身、材料、对话原话和保留稿。这里不联网，也不会把关键词交给AI。</p></div></header>
    <form className="wi-search-form" onSubmit={(e: FormEvent) => { e.preventDefault(); void load(); }}><label className="wi-query">搜索已保存的内容<input type="search" autoFocus value={query} maxLength={100} onChange={e => { setQuery(e.target.value); remember({ query: e.target.value }); }} placeholder="例如：申请、时间限制、上次改好的开头" /></label><div className="wi-search-options"><label>内容类型<select value={type} onChange={e => { setType(e.target.value as WorkspaceSearchType); remember({ type: e.target.value as WorkspaceSearchType }); }}>{Object.entries(TYPE_LABELS).map(([v, label]) => <option value={v} key={v}>{label}</option>)}</select></label><label>搜索范围<select value={onlyCurrent ? 'current' : 'all'} onChange={e => { setOnlyCurrent(e.target.value === 'current'); remember({ selfId: e.target.value === 'current' ? actor?.id ?? '' : '' }); }}><option value="all">我的全部分身</option><option value="current" disabled={!actor}>{actor ? `只在${actor.name}中` : '先选择一个分身'}</option></select></label><button className="st-btn primary" disabled={own?.busy || !query.trim()} type="submit"><Search size={16} />{own?.busy ? '正在查找…' : '查找内容'}</button></div></form>
    {own?.error && <div className="wi-error" role="alert"><p>{own.error}</p><button type="button" className="st-btn" disabled={own.busy} onClick={() => void load(false)}>重试查找</button></div>}
    {own?.searched && <div className="wi-query-summary" role="status">{own.busy ? '正在读取当前授权范围内的记录…' : <>“{own.query}” · {TYPE_LABELS[own.type]}{own.selfId ? ` · ${world.selves.find(s => s.id === own.selfId)?.name ?? '当前分身'}` : ' · 我的全部分身'}{own.page && ` · 已载入${own.page.items.length}项`}</>}</div>}
    <div className="wi-result-list" aria-busy={own?.busy ?? false}>{own?.page?.items.map(item => <IndexCard key={item.kind + ':' + item.id} item={item} onOpen={open} />)}</div>
    {own?.page && !own.page.items.length && !own.busy && <div className="wi-empty"><Search size={27} /><h4>没有找到这次关键词</h4><p>可以换一个词、选择全部内容，或扩大到其他分身。未保存的输入和回收站内容不在这里。</p></div>}
    {!own?.searched && <div className="wi-empty"><FileText size={28} /><h4>不用从头翻记录</h4><p>输入你记得的一两个关键词，打开原材料或那一条对话；查找不会改变任何分身资料。</p></div>}
    {own?.page?.nextCursor && <button className="st-btn wi-more" type="button" disabled={own.busy} onClick={() => void load(true)}>{own.busy ? '正在读取…' : '读取更多匹配内容'}</button>}{own?.page?.scopeNote && <p className="wi-scope-note">{own.page.scopeNote}</p>}
  </section>;
}

export function AllAIResults({ world, actor, request, onOpen }: Context & { onOpen: Open }) {
  const scope = workspaceIndexScope(world, actor), liveScope = useRef(scope), alive = useRef(true), sequence = useRef(0), lock = useRef(false), latest = useRef(world);
  liveScope.current = scope; latest.current = world;
  const [state, setState] = useState<{ key: string; page: WorkspaceIndexPage | null; busy: boolean; error: string }>({ key: '', page: null, busy: false, error: '' });
  const load = async (more = false) => {
    if (!actor || lock.current || liveScope.current !== scope || more && (state.key !== scope || !state.page?.nextCursor)) return;
    const ticket = ++sequence.current, valid = () => alive.current && liveScope.current === scope && sequence.current === ticket;
    lock.current = true; setState(s => ({ key: scope, page: more && s.key === scope ? s.page : null, busy: true, error: '' }));
    try {
      const page = checkedIndexPage(await request(`/api/selves/${encodeURIComponent(actor.id)}/results${more && state.page?.nextCursor ? '?cursor=' + encodeURIComponent(state.page.nextCursor) : ''}`), latest.current, actor.id, true);
      if (valid()) setState(s => ({ key: scope, page: { ...page, items: more ? mergeItems(s.page?.items ?? [], page.items) : page.items }, busy: false, error: '' }));
    } catch (e) { if (valid()) setState(s => ({ ...s, busy: false, error: e instanceof Error ? e.message : '文字成果暂时无法读取，原记录仍保留。' })); }
    finally { if (valid()) lock.current = false; }
  };
  useEffect(() => { alive.current = true; sequence.current++; lock.current = false; setState({ key: scope, page: null, busy: false, error: '' }); if (actor) void load(); return () => { alive.current = false; sequence.current++; }; }, [scope, request]);
  const own = state.key === scope ? state : null;
  const open: Open = item => { if (alive.current && liveScope.current === scope && item.selfId === actor?.id && own?.page?.items.some(i => i.id === item.id)) onOpen(item); };
  return <section className="wi-workspace" aria-label="这个分身的文字成果"><header className="wi-heading"><span><FileText size={24} /></span><div><h3>{actor ? `${actor.name}的全部AI回复` : '先选择一个分身'}</h3><p>所有AI回复仍保留在原对话里；它们不是经过认证的结论，也不会自动成为你选定的保留稿或终稿。</p></div></header>
    {own?.error && <div className="wi-error" role="alert"><p>{own.error}</p><button className="st-btn" type="button" onClick={() => void load()} disabled={own.busy}>重新读取成果</button></div>}{own?.busy && <p role="status">正在读取已保存的文字成果…</p>}
    <div className="wi-result-list" aria-busy={own?.busy ?? false}>{own?.page?.items.map(item => <IndexCard key={item.id} item={item} onOpen={open} />)}</div>
    {actor && own?.page && !own.page.items.length && !own.busy && <div className="wi-empty"><MessageCircle size={29} /><h4>这里还没有已保存的AI回复</h4><p>可以先和这个分身聊聊。实际回复保存后，会在这里出现；失败请求或系统提示不算成果。</p></div>}
    {own?.page?.nextCursor && <button type="button" className="st-btn wi-more" disabled={own.busy} onClick={() => void load(true)}>{own.busy ? '正在读取…' : '读取更早的文字成果'}</button>}{own?.page?.scopeNote && <p className="wi-scope-note">{own.page.scopeNote}</p>}
  </section>;
}

export function SelfResults(props: Context & { onOpen: Open }) {
  const [tab,setTab]=useState<'kept'|'all'>('kept');
  const scope=workspaceIndexScope(props.world,props.actor);
  useEffect(()=>setTab('kept'),[scope]);
  return <section className="wi-workspace" aria-label="这个分身的成果"><header className="wi-heading"><span><FileText size={24}/></span><div><h3>{props.actor?`${props.actor.name}的稿件`:'先选择一个分身'}</h3><p>你明确保留的稿件放在这里；改稿后的回复由你决定是否替换当前版本。</p></div></header><div className="manuscript-tabs" aria-label="成果分类"><button type="button" className="st-btn" aria-pressed={tab==='kept'} onClick={()=>setTab('kept')}>我的保留稿</button><button type="button" className="st-btn" aria-pressed={tab==='all'} onClick={()=>setTab('all')}>全部AI回复</button></div>{props.actor&&(tab==='kept'?<ManuscriptList world={props.world} actor={props.actor} request={props.request} onOpen={props.onOpen}/>:<AllAIResults {...props}/>)}</section>;
}

function downloadText(text: string, name: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' })), a = document.createElement('a');
  a.href = url; a.download = name; a.click(); URL.revokeObjectURL(url);
}
export function WorkspaceRecord({ world, actor, eventId, request, onChat, onContinue, onRemember, onCreateSkill, onManuscriptOpen }: { world: StudioWorld; actor: Self; eventId: string; request: Request; onChat: () => void; onContinue: Action; onRemember?: Action; onCreateSkill?: Action; onManuscriptOpen?: Open }) {
  const scope = workspaceIndexScope(world, actor) + ':' + eventId, liveScope = useRef(scope), alive = useRef(true), sequence = useRef(0), working = useRef(false), latest = useRef({ world, actor });
  liveScope.current = scope; latest.current = { world, actor };
  const [state, setState] = useState<{ key: string; detail: WorkspaceRecordDetail | null; busy: boolean; error: string; note: string }>({ key: '', detail: null, busy: false, error: '', note: '' });
  const valid = (ticket: number) => alive.current && liveScope.current === scope && sequence.current === ticket;
  const path = `/api/selves/${encodeURIComponent(actor.id)}/records/${encodeURIComponent(eventId)}`;
  const load = async () => {
    const ticket = ++sequence.current; setState({ key: scope, detail: null, busy: true, error: '', note: '' });
    try { const detail = checkedRecord(await request(path), latest.current.world, latest.current.actor, eventId); await checkRevisionTargets(detail.revision); if (valid(ticket)) setState({ key: scope, detail, busy: false, error: '', note: '' }); }
    catch (e) { if (valid(ticket)) setState({ key: scope, detail: null, busy: false, error: e instanceof Error ? e.message : '原记录暂时无法打开，请重试。', note: '' }); }
  };
  useEffect(() => { alive.current = true; sequence.current++; working.current = false; void load(); return () => { alive.current = false; sequence.current++; }; }, [scope, request]);
  const own = state.key === scope ? state : null, detail = own?.detail;
  const act = async (fn: Action) => {
    if (!detail?.record.canContinue || detail.record.readOnly || working.current || liveScope.current !== scope) return;
    working.current = true; const ticket = ++sequence.current; setState(s => ({ ...s, busy: true, note: '', error: '' }));
    try {
      // A view is not a permanent source grant. Recheck immediately before
      // sending this record to a composer, memory editor or creator workspace.
      const fresh = checkedRecord(await request(path), latest.current.world, latest.current.actor, eventId);
      await checkRevisionTargets(fresh.revision);
      if (!valid(ticket)) return;
      if (!fresh.record.canContinue || fresh.record.readOnly || fresh.record.historical) { setState(s => ({ ...s, detail: fresh, busy: false, error: fresh.record.restriction || '来源范围已改变；原记录仅供回看，没有带入后续操作。' })); return; }
      if (fresh.event.text !== detail.event.text || fresh.record.version !== detail.record.version || JSON.stringify(fresh.revision ?? null) !== JSON.stringify(detail.revision ?? null)) throw Error('这条原记录已变化，请先重新读取；没有把旧正文带入下一步。');
      await fn(fresh.event);
      if (valid(ticket)) setState(s => ({ ...s, detail: fresh, busy: false }));
    } catch (e) { if (valid(ticket)) setState(s => ({ ...s, busy: false, error: e instanceof Error ? e.message : '暂时无法核对，请重试；没有发送消息。' })); }
    finally { if (valid(ticket)) working.current = false; }
  };
  return <section className="wi-workspace wi-record" aria-label="查看保存的原文"><button type="button" className="st-btn" onClick={() => { if (alive.current && liveScope.current === scope) onChat(); }}><ArrowLeft size={15} />返回这个分身聊天</button>{own?.busy && !detail && <p role="status">正在核对原记录和来源范围…</p>}{own?.error && <div className="wi-error" role="alert"><p>{own.error}</p>{!detail && <button type="button" className="st-btn" onClick={() => void load()}>重新读取原文</button>}</div>}
    {detail && <><header className="wi-record-heading"><span>{detail.event.type === 'speech' ? 'AI文字成果 · 模型生成' : '本人原话 · 保存记录'}</span><h3>{detail.record.title}</h3><p>{actor.name}{detail.record.topicTitle && <> · {detail.record.topicTitle}</>} · {localDate(detail.event.createdAt)} · 原文保留</p></header>{detail.record.readOnly && <div className="wi-readonly" role="status"><strong>这条记录仅供回看</strong><p>{detail.record.restriction || '其资料或来源范围已改变，不会重新作为当前材料、记忆或创作来源。'}</p></div>}
      <article className="wi-record-text"><ResponseText text={detail.event.text} /></article>
      {detail.event.type === 'speech' && <SaveManuscript world={world} actor={actor} event={detail.event} request={request} onOpen={onManuscriptOpen}/>}
      {detail.event.type === 'speech' && <MessageSources world={world} actor={actor} event={detail.event} request={request} />}
      {detail.revision?.priorTargets?.length ? <details className="studio-revision-record"><summary>对照改稿前后</summary><RevisionComparison revision={detail.revision} currentText={detail.event.text}/></details> : null}
      <div className="wi-record-actions"><button type="button" className="st-btn" onClick={async () => { if (!alive.current || liveScope.current !== scope) return; try { await navigator.clipboard.writeText(detail.event.text); if (alive.current && liveScope.current === scope) setState(s => ({ ...s, note: '已复制原文。' })); } catch { if (alive.current && liveScope.current === scope) setState(s => ({ ...s, note: '剪贴板暂不可用，可以直接选择上方原文复制。' })); } }}><Copy size={15} />复制原文</button><button type="button" className="st-btn" onClick={() => { if (alive.current && liveScope.current === scope) downloadText(detail.event.text, actor.name + '-保存原文.txt'); }}><Download size={15} />下载原文</button>{detail.record.canContinue && !detail.record.readOnly && <><button type="button" className="st-btn primary" disabled={own?.busy} onClick={() => void act(onContinue)}>带回聊天继续处理<ArrowRight size={15} /></button>{onRemember && <button type="button" className="st-btn" disabled={own?.busy} onClick={() => void act(onRemember)}>从原话留下理解</button>}{onCreateSkill && detail.event.type === 'speech' && <button type="button" className="st-btn" disabled={own?.busy} onClick={() => void act(onCreateSkill)}>整理为私密Skill</button>}</>}</div>
      <p className="wi-scope-note">带回聊天只准备原文，不会替你发送；你已有的输入和材料仍保留。复制或下载不代表这些内容已被证明正确。</p>{own?.note && <p role="status">{own.note}</p>}</>}
  </section>;
}
