'use client';
import {GroundingPanel} from './grounding-panel';
import {checkedGrounding,readGrounding} from '../lib/grounding-client';
import type {GroundingView} from '../lib/grounding-types';


import { useEffect, useRef, useState } from 'react';
import type { Self, WorldEvent } from '../lib/world-types';
import type { StudioWorld } from '../lib/studio-types';
import {LEGACY_TOPIC,topicIdOf} from '../lib/topic-types';
import type {MaterialProvenanceV1,MaterialSourceSegment} from '../lib/material-provenance';
import type {ReplyEvidence,ReplySourceSegment,ReplyNextAction} from '../lib/reply-reliability-types';

type RequestFn = (path: string, body?: unknown, method?: string) => Promise<unknown>;
type HistoryPage = { events: WorldEvent[]; nextCursor: string | null };
type HistoryState = { key: string; rows: WorldEvent[]; cursor: string | null; loaded: boolean; loading: boolean; error: string };

function historyPage(value: unknown, selfId: string, topicId?:string): HistoryPage {
  const page = value as HistoryPage;
  if (!page || !Array.isArray(page.events) || !(page.nextCursor === null || typeof page.nextCursor === 'string') || page.events.some(event => !event || event.selfId !== selfId || topicIdOf(event)!==(topicId??LEGACY_TOPIC) || typeof event.id !== 'string' || typeof event.text !== 'string' || typeof event.createdAt !== 'string' || !['user', 'speech', 'action', 'change', 'material', 'memory', 'system'].includes(event.type))) {
    throw new Error('旧对话的归属或格式不完整；本页内容保留，请重试。');
  }
  return page;
}

/** Loaded history is a reading cache, never a model context or a replacement for the saved world. */
export function mergeChatEvents(selfId: string, loaded: WorldEvent[], current: WorldEvent[],topicId?:string): WorldEvent[] {
  const records = new Map<string, WorldEvent>();
  for (const event of [...loaded, ...current]) {
    if (event.selfId === selfId && topicIdOf(event)===(topicId??LEGACY_TOPIC) && (event.type === 'user' || event.type === 'speech' || event.type==='system'&&event.text.includes('这是系统确认'))) records.set(event.id, event);
  }
  return [...records.values()].sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

export function useChatHistory(world: StudioWorld, actor: Self, request: RequestFn,topicId?:string) {
  const key = `${world.ownerKey}:${world.generation}:${actor.id}${topicId?':topic:'+topicId:''}`;
  const activeKey = useRef(key);activeKey.current=key;
  const serial = useRef(0);
  const busy = useRef(false);
  const mounted = useRef(true);
  const [state, setState] = useState<HistoryState>({ key, rows: [], cursor: null, loaded: false, loading: false, error: '' });
  const currentState = useRef(state);
  currentState.current = state;

  async function readPage(reset: boolean) {
    const capturedKey = key;
    if (busy.current || activeKey.current !== capturedKey) return;
    const prior = currentState.current;
    if (!reset && (prior.key !== capturedKey || !prior.loaded || !prior.cursor)) return;
    const cursor = reset ? null : prior.cursor;
    const ticket = ++serial.current;
    busy.current = true;
    const valid = () => mounted.current && activeKey.current === capturedKey && serial.current === ticket;
    setState(previous => ({ ...(previous.key === capturedKey ? previous : { key: capturedKey, rows: [], cursor: null, loaded: false, loading: false, error: '' }), loading: true, error: '' }));
    try {
      const params=new URLSearchParams();if(topicId)params.set('topicId',topicId);if(cursor)params.set('cursor',cursor);const path=`/api/selves/${encodeURIComponent(actor.id)}/history${params.size?'?'+params:''}`;
      const page = historyPage(await request(path), actor.id,topicId);
      if (!valid()) return;
      setState(previous => ({ key: capturedKey, rows: reset ? page.events : [...(previous.key === capturedKey ? previous.rows : []), ...page.events], cursor: page.nextCursor, loaded: true, loading: false, error: '' }));
    } catch (error) {
      if (!valid()) return;
      setState(previous => ({ ...(previous.key === capturedKey ? previous : { key: capturedKey, rows: [], cursor: null, loaded: false, loading: false, error: '' }), loading: false, error: error instanceof Error ? error.message : '旧对话暂时无法读取；本页内容保留，请重试。' }));
    } finally {
      if (valid()) busy.current = false;
    }
  }

  useEffect(() => {
    mounted.current = true;
    activeKey.current = key;
    busy.current = false;
    serial.current++;
    setState({ key, rows: [], cursor: null, loaded: false, loading: false, error: '' });
    void readPage(true);
    return () => { mounted.current = false; busy.current = false; };
    // The latest world is merged below; it must not reset an already loaded history cursor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, request]);

  const ownState = state.key === key ? state : { key, rows: [], cursor: null, loaded: false, loading: false, error: '' };
  return {
    messages: mergeChatEvents(actor.id, ownState.rows, world.events,topicId),
    loading: ownState.loading,
    error: ownState.error,
    hasMore: Boolean(ownState.loaded && ownState.cursor),
    historyLoaded: ownState.loaded,
    loadMore: () => readPage(false),
    retry: () => readPage(!ownState.loaded),
  };
}

interface SourceDetail {
  id: string;
  type: 'material' | 'memory' | 'event' | 'unknown';
  title: string;
  text: string;
  url?: string;
  origin?: 'owner_note' | 'original_excerpt' | 'experience' | 'model_search_summary';
  readScope: string;
  historicalState: 'version_matches' | 'current_only' | 'missing';
  version?: number;
  boundVersion?: number;
  bodyProvided: boolean | null;
  availableForNextRun: boolean;
  provenance?:MaterialProvenanceV1;
}
interface SourceLedger {
  generation: number;
  selfId: string;
  eventId: string;
  provided: SourceDetail[];
  dependencies: SourceDetail[];
  modelDeclared: SourceDetail[];
  citationStatus: 'matched' | 'unknown' | 'not_applicable';
  unknown: string[];
  replyEvidence?:ReplyEvidence;
  sourceSegments?:ReplySourceSegment[];
  grounding?:GroundingView;
}
function sourceLedger(value: unknown, generation: number, selfId: string, eventId: string): SourceLedger {
  const data = value as SourceLedger;
  if (!data || data.generation !== generation || data.selfId !== selfId || data.eventId !== eventId || !['matched', 'unknown', 'not_applicable'].includes(data.citationStatus) || !Array.isArray(data.unknown) || data.unknown.some(item => typeof item !== 'string') || [data.provided, data.dependencies, data.modelDeclared].some(items => !Array.isArray(items) || items.some(item => !item || typeof item.id !== 'string' || typeof item.title !== 'string' || typeof item.text !== 'string' || typeof item.readScope !== 'string' || !['material', 'memory', 'event', 'unknown'].includes(item.type) || !['version_matches', 'current_only', 'missing'].includes(item.historicalState) || ![true, false, null].includes(item.bodyProvided) || typeof item.availableForNextRun !== 'boolean'))) {
    throw new Error('来源的归属或记录格式不完整，暂不展开；请重试。');
  }
  return data;
}
function sourceUrl(value?: string) {
  try {
    if (!value || /[\u0000-\u0020\\]/.test(value)) return null;
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) ? url.href : null;
  } catch { return null; }
}
const ORIGIN_NAMES = { owner_note: '本人确认文字', original_excerpt: '原件短摘录', experience: '经历整理', model_search_summary: '公开搜索摘要' };

function SourceGroup({ title, description, items }: { title: string; description: string; items: SourceDetail[] }) {
  return <section className="studio-source-ledger" aria-label={title}>
    <h4>{title} · {items.length}项</h4>
    <p className="studio-reading-note">{description}</p>
    {!items.length && <p>没有可重建的条目。</p>}
    {items.map(item => {
      const url = sourceUrl(item.url);
      return <details key={item.id}>
        <summary>{item.title}{item.origin ? ` · ${ORIGIN_NAMES[item.origin] || '保存文字'}` : ''}</summary>
        <p className="studio-reading-note">{item.readScope}</p>
        <p className="studio-reading-note">{item.historicalState === 'version_matches' ? '保存版本与本轮绑定一致' : item.historicalState === 'current_only' ? '仅当前版本，不能还原历史全文' : '原文不可重建'}{item.version ? ` · 当前v${item.version}` : ''}{item.boundVersion ? ` · 本轮绑定v${item.boundVersion}` : ''}</p>
        {item.type === 'material' || item.type === 'memory' ? <p className="studio-reading-note">{item.availableForNextRun ? '本次核对时仍在本分身范围内；下轮是否供给还取决于选择、态度和预算。' : '本次核对时不供给后续交流；这里保留的是历史核对，原因可能是旧资料范围、解除或撤回。'}</p> : null}
        {item.type==='material'&&item.historicalState!=='missing'&&(item.provenance?<section aria-label={'PDF页段 '+item.title}><p>PDF共{item.provenance.pageCount}页；保存了第{[...new Set(item.provenance.segments.map(segment=>segment.page))].join('、')}页的所选文字。其余页和未选范围未保存。</p><p>仅文字；图片未读取、表格未结构化。页码由本机解析标记，服务器未取得原PDF，不能核验原件真实性或生成永久原页链接。</p><ul>{item.provenance.segments.map(segment=><li key={segment.id}>第{segment.page}页 · 系统字符{segment.start+1}—{segment.end} · 选段 {segment.id}</li>)}</ul></section>:<p className="studio-reading-note">没有可核对的历史页码或图表映射；下方存留文字不等于完整原件。</p>)}
        {item.text ? <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{item.text}</p> : <p>没有可显示的原文。</p>}
        {url && <a href={url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">打开原链接</a>}
      </details>;
    })}
  </section>;
}

const NEXT_ACTIONS:Record<ReplyNextAction,{label:string;instruction:string}>={
  paste_text:{label:'粘贴可选取的文字或图注',instruction:'回到输入框，由你粘贴文字；图片和图表数值仍未读取。'},
  select_material:{label:'选择本次参考材料',instruction:'打开本次材料选择，由你核对保存文字及版本；不自动加入或发送。'},
  review_sources:{label:'查看这条回复的来源',instruction:'核对下方本次保存的原句和读取范围；有来源不等于支持结论。'},
  edit_draft:{label:'回到输入框继续写',instruction:'继续编辑当前未发送文字；不会替换草稿或自动保存新的成果。'},
  open_public_search:{label:'打开公开资料查找',instruction:'由你另填并确认公开关键词；不带入私聊，不自动查找。'}
};
const isNextAction=(value:unknown):value is ReplyNextAction=>typeof value==='string'&&Object.prototype.hasOwnProperty.call(NEXT_ACTIONS,value);
/** A world refresh can invalidate observed local scope. Current market rights are
 * not present in World, so only a fresh sources GET can authoritatively recheck
 * them; a historical Run.capability must never be used as a current grant. */
function sourceScopeFingerprint(world:StudioWorld,actor:Self){
  const rows=<T extends {id:string}>(values:T[]|undefined,project:(value:T)=>unknown)=>[...(values??[])].sort((a,b)=>a.id.localeCompare(b.id)).map(project);
  const current=world.selves?.find(value=>value.id===actor.id),trashed=world.trashedSelves?.find(value=>value.id===actor.id);
  return JSON.stringify({actor:[actor.lifecycleVersion??0,actor.trashedAt??null,Boolean(current),current?.lifecycleVersion??null,trashed?.lifecycleVersion??null,trashed?.trashedAt??null],
    workspaces:rows(world.workspaces?.filter(value=>value.selfId===actor.id),value=>[value.id,value.profileId,value.profileVersion,value.profileContextVersion??null]),
    materials:rows(world.materials?.filter(value=>value.selfId===actor.id),value=>[value.id,value.version,value.attached,value.deletion?.contentHash??null,value.deletion?.deletedAt??null]),
    memories:rows(world.memories?.filter(value=>value.selfId===actor.id),value=>[value.id,value.version,value.active,value.sourceEventId])});
}

/** This ledger displays persisted provenance only; opening it never calls the model. */
export function MessageSources(props: { world: StudioWorld; actor: Self; event: WorldEvent; request: RequestFn; disabled?:boolean; onNextAction?:(action:ReplyNextAction)=>void }) {
  const {world,actor,event,request,disabled}=props;
  const recordKey = `${world.ownerKey}:${world.generation}:${actor.id}:${event.id}`;
  const key = JSON.stringify([recordKey,event.version??null,event.text,sourceScopeFingerprint(world,actor)]);
  const currentKey = useRef(key),latest=useRef(props);currentKey.current=key;latest.current=props;
  const serial = useRef(0);
  const alive = useRef(true);
  const busy = useRef(false);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [checkedEvidence,setCheckedEvidence]=useState<{key:string;ticket:number;evidence:ReplyEvidence;view:GroundingView;segments:(ReplySourceSegment&{text?:string})[]}|null>(null);
  const open = openKey === recordKey;
  const [result, setResult] = useState<{ key: string; ledger: SourceLedger | null; loading: boolean; error: string }>({ key, ledger: null, loading: false, error: '' });
  useEffect(() => {
    alive.current = true;
    currentKey.current = key;
    serial.current++;
    busy.current = false;
    setCheckedEvidence(null);
    setResult({key,ledger:null,loading:false,error:''});
    return () => { alive.current = false; busy.current = false; };
  }, [key]);
  async function load() {
    if (busy.current || event.selfId !== actor.id) return;
    const ticket = ++serial.current, capturedKey = key;
    const valid = () => alive.current && currentKey.current === capturedKey && serial.current === ticket;
    busy.current = true;
    setResult({ key: capturedKey, ledger: null, loading: true, error: '' });
    try {
      const path = `/api/selves/${encodeURIComponent(actor.id)}/sources?generation=${world.generation}&eventId=${encodeURIComponent(event.id)}`;
      const ledger = sourceLedger(await readGrounding(request(path)), world.generation, actor.id, event.id);
      const provenanceItems=[...new Map([...ledger.provided,...ledger.dependencies,...ledger.modelDeclared].map(item=>[item.id,item])).values()];
      const savedRun=(world.runs??[]).find(run=>run.id===event.runId);
      const replyEvidence=ledger.citationStatus==='matched'?(ledger.replyEvidence??savedRun?.replyEvidence):undefined;
      const historicalSegments=ledger.sourceSegments??savedRun?.sourceSegments??[];
      let reconstructed:MaterialSourceSegment[]=[],mapped:(ReplySourceSegment&{text?:string})[]=[];
      if(provenanceItems.some(item=>item.provenance)||replyEvidence){
        const {validateMaterialProvenance,materialSourceSegments,provenanceTextHash}=await import('../lib/material-provenance');
        for(const item of provenanceItems)if(item.provenance){if(item.historicalState!=='version_matches'||!item.text)throw Error('历史页段与可核对原文不一致。');await validateMaterialProvenance(item.text,item.provenance);}
        for(const item of provenanceItems)if(item.type==='material'&&item.historicalState==='version_matches'&&item.text)reconstructed.push(...await materialSourceSegments(item.id,item.text,item.provenance));
        if(replyEvidence){
          if((replyEvidence.version!==1||replyEvidence.contract!=='blocks_v3')&&(replyEvidence.version!==2||replyEvidence.contract!=='blocks_v4')||!Array.isArray(replyEvidence.blocks)||!replyEvidence.blocks.length||replyEvidence.blocks.length>40||!Array.isArray(replyEvidence.nextActions)||replyEvidence.nextActions.length>4||new Set(replyEvidence.nextActions).size!==replyEvidence.nextActions.length||replyEvidence.nextActions.some(action=>!isNextAction(action)))throw Error('段落引用或下一步记录格式无法核对。');
          if(!Array.isArray(historicalSegments)||historicalSegments.length>80)throw Error('历史引用选段白名单格式无法核对。');
          const seen=new Set<string>();for(const segment of historicalSegments){if(!segment||typeof segment.id!=='string'||seen.has(segment.id)||typeof segment.sourceId!=='string'||typeof segment.segmentId!=='string'||!(/^[\w-]{1,100}$/).test(segment.segmentId)||segment.sourceId.length>200||Object.keys(segment).some(key=>!['id','sourceId','segmentId','page','start','end','textHash'].includes(key))||!Number.isSafeInteger(segment.start)||!Number.isSafeInteger(segment.end)||segment.start<0||segment.end<=segment.start||segment.end>120000||(segment.page!==undefined&&(!Number.isSafeInteger(segment.page)||segment.page<1||segment.page>40))||!/^[a-f0-9]{64}$/.test(segment.textHash)||segment.id!=='seg_'+(await provenanceTextHash(segment.sourceId+'\0'+segment.segmentId+'\0'+segment.textHash)).slice(0,32))throw Error('历史引用选段白名单无法核对。');seen.add(segment.id);const actual=reconstructed.find(item=>item.id===segment.id&&item.sourceId===segment.sourceId&&item.segmentId===segment.segmentId&&item.page===segment.page&&item.start===segment.start&&item.end===segment.end&&item.textHash===segment.textHash);mapped.push({id:segment.id,sourceId:segment.sourceId,segmentId:segment.segmentId,...(segment.page!==undefined?{page:segment.page}:{}),start:segment.start,end:segment.end,textHash:segment.textHash,...(actual?{text:actual.text}:{})});}
          let previous=0;for(const [index,block]of replyEvidence.blocks.entries()){if(!['paragraph','code'].includes(block.kind)||!Number.isSafeInteger(block.start)||!Number.isSafeInteger(block.end)||block.start!==(index?previous+2:0)||index&&event.text.slice(previous,block.start)!=='\n\n'||block.end<=block.start||block.end>event.text.length||!Array.isArray(block.sourceIds)||block.sourceIds.length>4||new Set(block.sourceIds).size!==block.sourceIds.length||block.sourceIds.some(id=>typeof id!=='string'||![...ledger.provided,...ledger.modelDeclared].some(source=>source.id===id))||!Array.isArray(block.segmentIds)||block.segmentIds.length>32||new Set(block.segmentIds).size!==block.segmentIds.length||block.segmentIds.some(id=>typeof id!=='string'||!historicalSegments.some(segment=>segment.id===id&&block.sourceIds.includes(segment.sourceId)))||await provenanceTextHash(event.text.slice(block.start,block.end))!==block.textHash)throw Error('段落引用与这条已保存回复不一致。');previous=block.end;}if(previous!==event.text.length)throw Error('段落引用未覆盖这条已保存回复。');
        }
      }
      const checked=await checkedGrounding(ledger.grounding??{blocks:[]},replyEvidence,event.text);
      if(valid())setCheckedEvidence(replyEvidence?{key:capturedKey,ticket,evidence:replyEvidence,view:checked.view,segments:mapped}:null);
      if (valid()) setResult({ key: capturedKey, ledger, loading: false, error: '' });
    } catch (error) {
      if (valid()) setResult({ key: capturedKey, ledger: null, loading: false, error: error instanceof Error ? error.message : '来源暂时无法核对，请重试。' });
    } finally { if (valid()) busy.current = false; }
  }
  const current = result.key === key ? result : { key, ledger: null, loading: false, error: '' };
  const ledger = current.ledger;
  const evidence=checkedEvidence?.key===key?checkedEvidence:null;
  return <div className="studio-message-sources">
    <button type="button" className="st-btn" aria-expanded={open} onClick={() => { if (event.selfId !== actor.id) return; setOpenKey(open ? null : recordKey); if (!open && !current.ledger && !current.loading) void load(); }}>核对这条回复的来源{open ? ' −' : ' ＋'}</button>
    {open && <div>
      <p className="studio-reading-note">保存记录、实际供给和模型声明引用是三件事。段落与来源的编号、范围和文字校验只验证结构及归属，不证明引用内容支持该结论。</p>
      <p className="studio-reading-note">这里显示本次核对时的状态。资料、理解或本分身授权范围刷新变化后会收起旧结果；其他设备上的权益到期、退款或授权调整须通过“刷新核对”重新读取，不代表实时撤回通知。</p>
      {current.loading && <p role="status">正在核对保存记录……</p>}
      {current.error && <p role="alert">{current.error}</p>}
      {!current.loading&&!current.error&&!ledger&&<p role="status">资料或授权范围可能已变化；当前没有可展示的核对结果。请重新核对，旧原句和下一步操作已收起。</p>}
      {ledger && <>
        <div className="studio-source-summary" aria-label="这条回复的依据概况">
          <p><strong>本轮材料正文：</strong>{ledger.provided.filter(item => item.type === 'material' && item.bodyProvided === true).length ? ledger.provided.filter(item => item.type === 'material' && item.bodyProvided === true).map(item => item.title).join('、') : '没有可重建的正文供给记录'}。</p>
          <p><strong>模型声明来源：</strong>{ledger.citationStatus === 'matched' ? `${ledger.modelDeclared.length}项` : '无法重建'}；{evidence?'已保留逐段声明，可在下方核对原句；内容支持性仍未自动核验。':'未提供逐句来源对应，有来源也不代表内容已核实。'}</p>
        </div>
        {evidence&&evidence.evidence.nextActions.length>0&&<section className="studio-reply-next-actions" aria-label="可手动继续的下一步"><h4>可手动继续</h4><p>以下只打开对应入口，由你决定补充什么。没有自动发送、保存、联网或执行工具。</p><ul>{evidence.evidence.nextActions.map(action=>{const entry=NEXT_ACTIONS[action];return <li key={action}>{props.onNextAction?<button type="button" className="st-btn" disabled={disabled} onClick={()=>{const current=latest.current;if(!alive.current||currentKey.current!==key||serial.current!==evidence.ticket||busy.current||current.disabled||current.event.selfId!==current.actor.id||!isNextAction(action))return;current.onNextAction?.(action);}}>{entry.label}</button>:<strong>{entry.label}</strong>}<p className="studio-reading-note">{entry.instruction}</p></li>;})}</ul></section>}
        {evidence&&<GroundingPanel key={key+':'+evidence.ticket} scope={key+':'+evidence.ticket} text={event.text} evidence={evidence.evidence} view={evidence.view}/>}
        {evidence&&<section className="studio-paragraph-sources" aria-label="逐段声明引用"><h4>逐段声明引用</h4><p>以下原句来自目前允许核对且版本一致的存留材料；它们是模型声明的对应，不是独立事实核验。来源被清除、撤回或历史版本未知时不重建原句。</p>{evidence.evidence.blocks.map((block,index)=><details key={index}><summary>第{index+1}段 · {block.kind==='code'?'代码原文':block.sourceIds.length?'模型声明来源'+block.sourceIds.length+'项':'未声明材料来源，作为分析或待核对文字'}</summary><p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{event.text.slice(block.start,block.end)}</p>{block.sourceIds.map(id=>{const source=[...ledger.provided,...ledger.modelDeclared,...ledger.dependencies].find(item=>item.id===id);return <p key={id}>{source?.title??'无法重建的来源'} · {source?.historicalState==='version_matches'?'保存版本可核对':'历史原文不可核对'}</p>;})}{block.segmentIds.map(id=>{const segment=evidence.segments.find(item=>item.id===id&&block.sourceIds.includes(item.sourceId));return segment?.text?<blockquote key={id}><p>{segment.page?'PDF第'+segment.page+'页 · ': '页码未记录 · '}系统字符{segment.start+1}—{segment.end}</p><p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{segment.text}</p><small>这是声明引用的存留原句；需你判断是否支持上文。</small></blockquote>:<p key={id}>{segment?.page?'历史白名单记录PDF第'+segment.page+'页；':''}这一声明选段目前无法按原版本重建；不显示替代原文或编造页码。</p>;})}</details>)}</section>}
        <SourceGroup title="本轮可重建的供给记录" description="区分正文、仅元数据和历史未知；未选择正文不能算读过全文。" items={ledger.provided}/>
        <SourceGroup title="记录关联的依赖" description="用于来源追踪与撤回抑制；关联本身不能证明本轮读过或引用。" items={ledger.dependencies}/>
        <SourceGroup title="模型声明引用" description={ledger.citationStatus === 'matched' ? '已匹配这条已执行回复的声明；声明不是独立事实核查。' : ledger.citationStatus === 'unknown' ? '无法唯一重建模型声明引用，不用依赖条目补作引用。' : '这类记录不适用模型引用核对。'} items={ledger.modelDeclared}/>
        {ledger.unknown.length > 0 && <section className="studio-reading-note" aria-label="无法重建的部分"><strong>仍然未知</strong><ul>{ledger.unknown.map((text, index) => <li key={index}>{text}</li>)}</ul></section>}
      </>}
      {!current.loading && <button type="button" className="st-btn" onClick={() => void load()}>{current.error ? '重试核对' : '刷新核对'}</button>}
    </div>}
  </div>;
}
