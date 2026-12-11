import type {Topic} from '../topic-types';
import {timeSharingAllowed,type TimePlan} from '../guidance-types';
import {manuscriptIndexItem,graph as manuscriptGraph} from './manuscripts';
import type {Manuscript} from '../manuscript-types';
import {MANUSCRIPT_CONTINUATION_HEADING} from '../manuscript-types';
import {z} from 'zod';
import type {Material,Memory,Run,Self,WorldEvent} from '../world-types';
import type {SelfWorkspace} from '../studio-types';
import {eventInProfileContext} from '../studio-types';
import type {WorkspaceIndexItem,WorkspaceIndexPage,WorkspaceRecordDetail,WorkspaceSearchType,WorkspaceMaterialDetail,RevisionBasis,RevisionTextSpan,RevisionTarget,RevisionOwnerInput} from '../workspace-index-types';
import {type Database,type Meta,ApiError,fail,list,object,parse,required,sha} from './store';
import {lifecycleHiddenSources} from './self-lifecycle';
import {capabilityBindingValid} from './capabilities';
import {HISTORY_QUOTE_HEADING,buildHistoryQuote,contextReceiptSchema,type HistoryRecallPage,type HistoryRecallItem,type ContinuityOverview} from '../continuity-types';
import {topicDraftId} from '../topic-types';
import type {Draft} from '../world-types';

interface C{db:Database;owner:string;}
interface StoredRun extends Run{_versions?:Record<string,number>;_lifecycleVersions?:Record<string,number>;_materials?:Record<string,number>;_memories?:Record<string,number>;_inputEventId?:string;_selectedMaterialIds?:string[];_workspaceVersion?:number;}
interface Row{kind:string;id:string;self_id:string;created_at:string;data:string;}
const ident=z.string().min(1).max(100).regex(/^[\w-]+$/),searchSchema=z.object({q:z.string().trim().min(1).max(100),type:z.enum(['all','selves','materials','messages','results','manuscripts']).default('all'),selfId:ident.optional(),cursor:z.string().max(1800).optional()}).strict();
const scopeNote='仅搜索当前账户已保存的分身、材料、保留稿和对话；没有联网、调用AI或把搜索结果自动加入聊天。历史记录可回看，不等于当前获准供给。';
const PAGE=20,SCAN=50;
function read<S extends z.ZodTypeAny>(schema:S,value:unknown):z.output<S>{const p=schema.safeParse(value);if(!p.success)fail(400,'workspace_index_input','搜索内容、分类或位置无效；请输入1—100字，原输入保留。');return p.data;}
function params(url:URL,allowed:string[]){const result:Record<string,string>={};for(const [key,value] of url.searchParams){if(!allowed.includes(key)||key in result)fail(400,'workspace_index_input','搜索参数无效，请重新打开；没有扩大查询范围。');result[key]=value;}return result;}
async function readMeta(c:C){return c.db.prepare('SELECT * FROM island_owners WHERE owner=?').bind(c.owner).first<Meta>();}
async function ownerKey(c:C){return(await sha('island-owner:'+c.owner)).slice(0,32);}
async function unchanged(c:C,m:Meta){const fresh=await readMeta(c);if(!fresh||fresh.generation!==m.generation||fresh.revision!==m.revision)fail(409,'workspace_index_changed','资料范围刚有变化，请重新读取结果；没有继续使用旧内容。');}
const snippet=(text:string,q='')=>{const plain=text.replace(/\s+/g,' ').trim(),at=q?plain.toLocaleLowerCase().indexOf(q.toLocaleLowerCase()):0,start=Math.max(0,at-38);return(start?'…':'')+plain.slice(start,start+180)+(plain.length>start+180?'…':'');};
function unpackCursor(raw:string|undefined,binding:string){if(!raw)return{time:'9999',id:'~',kind:'~'};try{const p=JSON.parse(atob(raw));if(!p||p.v!==1||p.binding!==binding||typeof p.time!=='string'||p.time.length>40||typeof p.id!=='string'||p.id.length>100||!['self','material','event','manuscript'].includes(p.kind)||Object.keys(p).sort().join(',')!=='binding,id,kind,time,v')throw Error();return{time:p.time,id:p.id,kind:p.kind};}catch{fail(400,'workspace_index_cursor','搜索位置已失效，请从当前范围重新搜索。');}}
function cursorFor(row:Row,binding:string){return btoa(JSON.stringify({v:1,binding,time:row.created_at,id:row.id,kind:row.kind}));}
const continuationHeading='请继续修改这份成果（原记录 ';
/** This is a pointer syntax from the built-in UI, never an authorization token.
 * Consume the complete saved body so quoted markers inside it are not new
 * selections. Manual copying/rewriting without this syntax is not prevented. */
function continuationBlocks(text:string,selfId:string,events:Map<string,WorldEvent>){
 const refs:WorldEvent[]=[],blocks:{start:number;end:number;source:WorldEvent}[]=[];let position=0,count=0,invalid=false;
 while(true){const start=text.indexOf(continuationHeading,position);if(start<0)break;if(++count>4){invalid=true;break;}
  const header=text.slice(start).match(/^请继续修改这份成果（原记录 ([\w-]{1,100})）：\n/);if(!header){invalid=true;break;}
  const source=events.get(header[1]),bodyStart=start+header[0].length;
  if(!source||source.selfId!==selfId||source.type!=='speech'||!source.text||!text.startsWith(source.text,bodyStart)){invalid=true;break;}
  const bodyEnd=bodyStart+source.text.length;if(bodyEnd<text.length&&!/^\r?\n/.test(text.slice(bodyEnd))){invalid=true;break;}
  refs.push(source);blocks.push({start,end:bodyEnd,source});position=bodyEnd;
 }
 return{refs:[...new Map(refs.map(e=>[e.id,e])).values()],blocks,invalid,hasMarker:count>0};
}
type ManuscriptBlock={start:number;end:number;source:WorldEvent;manuscript:Manuscript;revision:Manuscript['revisions'][number]};
const hasManuscriptSyntax=(text:string)=>/请继续修改这份保留稿（稿件 [\w-]{1,100}，版本 [\w-]{1,100}）。/.test(text);
function manuscriptBlocks(text:string,selfId:string,manuscripts:Map<string,Manuscript>,events:Map<string,WorldEvent>){
 const refs:ManuscriptBlock[]=[];let position=0,count=0,invalid=false;
 while(true){const start=text.indexOf(MANUSCRIPT_CONTINUATION_HEADING,position);if(start<0)break;if(++count>4){invalid=true;break;}
  const header=text.slice(start).match(/^请继续修改这份保留稿（稿件 ([\w-]{1,100})，版本 ([\w-]{1,100})）。/);if(!header){invalid=true;break;}
  const raw=manuscripts.get(header[1]);if(!raw||raw.selfId!==selfId){invalid=true;break;}const manuscript=manuscriptGraph(raw),revision=manuscript.revisions.find(r=>r.id===header[2]),source=revision?events.get(revision.sourceEventId):undefined;
  if(!revision||!source||source.selfId!==selfId||source.type!=='speech'){invalid=true;break;}
  const end=start+header[0].length;refs.push({start,end,source,manuscript,revision});position=end;
 }
 return{refs,invalid,hasMarker:count>0};
}
async function manuscriptTarget(ref:ManuscriptBlock):Promise<RevisionTarget>{const {source,revision,manuscript}=ref;if(await sha(source.text)!==revision.sourceHash||revision.content!==undefined&&await sha(revision.content)!==revision.contentHash)fail(409,'continuation_changed','保留稿正文或原来源无法核对；没有发送。');const text=revision.content??source.text;return{eventId:source.id,text,hash:await sha(text),manuscript:{manuscriptId:manuscript.id,revisionId:revision.id,editor:revision.editor??'original'}};}
function selectedHistoryBlocks(text:string,selfId:string,events:Map<string,WorldEvent>,topicId?:string){
 const refs:WorldEvent[]=[],blocks:{start:number;end:number;source:WorldEvent}[]=[];let position=0,count=0,invalid=false;
 while(true){const start=text.indexOf(HISTORY_QUOTE_HEADING,position);if(start<0)break;if(++count>4){invalid=true;break;}
  const header=text.slice(start).match(/^请参考这条已保存原话（记录 ([\w-]{1,100})）：\n/);if(!header){invalid=true;break;}
  const source=events.get(header[1]),bodyStart=start+header[0].length;
  if(!source||source.selfId!==selfId||source.type!=='user'||source.topicId!==topicId||!source.text||!text.startsWith(source.text,bodyStart)){invalid=true;break;}
  const bodyEnd=bodyStart+source.text.length;if(bodyEnd<text.length&&!/^\r?\n/.test(text.slice(bodyEnd))){invalid=true;break;}
  refs.push(source);blocks.push({start,end:bodyEnd,source});position=bodyEnd;
 }
 return{refs:[...new Map(refs.map(event=>[event.id,event])).values()],blocks,invalid,hasMarker:count>0};
}
async function access(c:C,m:Meta,options:{ignoreCapabilityBindings?:boolean;memoryOverrides?:Map<string,Memory>}={}){
 // Reuse the product's lifecycle / licensed-binding closure; it checks bounded
 // owner data first. Everything loaded below stays inside this owner/generation.
 // memoryOverrides: evaluate the closure as if these saved goals already had the
 // given versions/states (read-only "what if", used by goal-change previews).
 const hidden=await lifecycleHiddenSources(c,m,{ignoreCapabilityBindings:options.ignoreCapabilityBindings}),[selves,materials,savedMemories,workspaces,topics]=await Promise.all([list<Self>(c.db,m,'self',undefined,33),list<Material>(c.db,m,'material',undefined,2560),list<Memory>(c.db,m,'memory',undefined,3200),list<SelfWorkspace>(c.db,m,'workspace',undefined,32),list<Topic>(c.db,m,'topic',undefined,128)]);
 const memories=options.memoryOverrides?savedMemories.map(v=>options.memoryOverrides!.get(v.id)??v):savedMemories;
 const rows=(await c.db.prepare("SELECT kind,id,self_id,created_at,data FROM island_objects WHERE owner=? AND generation=? AND kind IN ('event','run','manuscript')").bind(m.owner,m.generation).all<Row>()).results;
 const actors=new Map(selves.filter(s=>!s.trashedAt).map(s=>[s.id,s])),ws=new Map(workspaces.map(w=>[w.selfId,w])),mats=new Map(materials.map(v=>[v.id,v])),mems=new Map(memories.map(v=>[v.id,v])),events=new Map<string,WorldEvent>(),runs=new Map<string,StoredRun>(),manuscripts=new Map<string,Manuscript>(),edges=new Map<string,string[]>(),continuationSeeds=new Set<string>();
 const depend=(from:string|undefined,to:string)=>{if(from)edges.set(from,[...(edges.get(from)??[]),to]);};
 for(const row of rows){if(row.kind==='event')events.set(row.id,parse<WorldEvent>(row.data));else if(row.kind==='run')runs.set(row.id,parse<StoredRun>(row.data));else manuscripts.set(row.id,parse<Manuscript>(row.data));}
 for(const v of materials)if(!v.attached)hidden.add(v.id);
 for(const v of memories){depend(v.sourceEventId,v.id);const e=events.get(v.sourceEventId);if(!v.active||!e||e.selfId!==v.selfId||!eventInProfileContext(e,ws.get(v.selfId))){hidden.add(v.id);if(!v.active)hidden.add(v.sourceEventId);}}
 const sharedTime=await object<TimePlan>(c.db,m,'time_plan','shared-time-plan'),timeScopesValid=(sharedTime?.revisions.at(-1)?.payload.allocations??[]).every(allocation=>actors.has(allocation.selfId)&&(actors.get(allocation.selfId)!.lifecycleVersion??0)===allocation.lifecycleVersion);
 for(const r of runs.values()){
  if(r.contextReceipt?.timeBudget&&(!timeScopesValid||!timeSharingAllowed(sharedTime,r)))hidden.add(r.id);
  if(!eventInProfileContext(r,ws.get(r.selfId))||r._workspaceVersion!==undefined&&r._workspaceVersion!==ws.get(r.selfId)?.version)hidden.add(r.id);
  for(const [id,v]of Object.entries(r._materials??{})){const a=mats.get(id);depend(id,r.id);if(!a||a.selfId!==r.selfId||!a.attached||a.version!==v)hidden.add(r.id);}
  for(const [id,v]of Object.entries(r._memories??{})){const a=mems.get(id);depend(id,r.id);if(!a||a.selfId!==r.selfId||!a.active||a.version!==v)hidden.add(r.id);}
  for(const id of r._selectedMaterialIds??[])depend(id,r.id);depend(r._inputEventId,r.id);
 }
 for(const e of events.values()){
  if(!eventInProfileContext(e,ws.get(e.selfId)))hidden.add(e.id);
  if(e.type!=='user')depend(e.runId??undefined,e.id);
  for(const id of e.sourceIds??[]){depend(id,e.id);const source=mats.get(id)??mems.get(id)??events.get(id);if(source&&source.selfId!==e.selfId)hidden.add(e.id);else if(!source&&!id.startsWith('cap-'))hidden.add(e.id);}
  if(e.type==='user'){
   const blocks=continuationBlocks(e.text,e.selfId,events);
   if(blocks.hasMarker){continuationSeeds.add(e.id);if(blocks.invalid||blocks.refs.some(source=>!(e.sourceIds??[]).includes(source.id)))hidden.add(e.id);for(const source of blocks.refs)depend(source.id,e.id);}
   const manuscript=manuscriptBlocks(e.text,e.selfId,manuscripts,events);
   if(manuscript.hasMarker&&hasManuscriptSyntax(e.text)){continuationSeeds.add(e.id);if(manuscript.invalid||manuscript.refs.some(ref=>!(e.sourceIds??[]).includes(ref.source.id)))hidden.add(e.id);for(const ref of manuscript.refs)depend(ref.source.id,e.id);}
   const selected=selectedHistoryBlocks(e.text,e.selfId,events,e.topicId);
   if(selected.hasMarker){continuationSeeds.add(e.id);if(selected.invalid||selected.refs.some(source=>!(e.sourceIds??[]).includes(source.id)))hidden.add(e.id);for(const source of selected.refs)depend(source.id,e.id);}
  }
 }
 const queue=[...hidden];for(let i=0;i<queue.length;i++)for(const target of edges.get(queue[i])??[])if(!hidden.has(target)){hidden.add(target);queue.push(target);}
 const continuationDependent=new Set(continuationSeeds),forward=[...continuationSeeds];for(let i=0;i<forward.length;i++)for(const target of edges.get(forward[i])??[])if(!continuationDependent.has(target)){continuationDependent.add(target);forward.push(target);}
 return{ignoreCapabilityBindings:!!options.ignoreCapabilityBindings,actors,ws,mats,mems,events,runs,manuscripts,topics:new Map(topics.map(t=>[t.id,t])),hidden,continuationHidden:new Set([...continuationDependent].filter(id=>hidden.has(id)))};
}
type Access=Awaited<ReturnType<typeof access>>;
function completedReply(e:WorldEvent,a:Access,m:Meta){const r=e.runId?a.runs.get(e.runId):undefined;if(e.type!=='speech'||!r||r.selfId!==e.selfId||r.otherSelfId||r.kind!=='talk'||r.status!=='completed'||r.generation!==m.generation||r.index<1||r.beats.length!==1||(r.topicId??null)!==(e.topicId??null))return null;const matches=r.beats.filter(b=>b.actorId===e.selfId&&(!e.actorId||e.actorId===b.actorId)&&b.line===e.text);return matches.length===1?r:null;}
async function eventItem(c:C,m:Meta,e:WorldEvent,a:Access,q=''):Promise<WorkspaceIndexItem>{
 const actor=a.actors.get(e.selfId);if(!actor)fail(404,'workspace_record_scope','这条记录不属于当前可打开的分身。');const r=e.runId?a.runs.get(e.runId):undefined,result=completedReply(e,a,m),historical=!eventInProfileContext(e,a.ws.get(e.selfId));let restriction='';
 if(e.topicId&&(!a.topics.has(e.topicId)||a.topics.get(e.topicId)!.selfId!==e.selfId))restriction='原话题归属无法核对，仅供回看；不会加入新对话。';
 else if(e.topicId&&a.topics.get(e.topicId)?.status==='archived')restriction='原话题已归档，仅供回看；请先重新打开原话题，再决定是否继续。';
 else if(historical)restriction='旧资料授权范围，仅供回看；不会直接带入当前对话。';
 else if(a.hidden.has(e.id)||r&&a.hidden.has(r.id))restriction='原来源已撤回、版本或授权已变化，仅供回看；请用新的表达重新说明。';
 else if(e.type==='speech'&&!result)restriction='无法对应一条当前已完成的单分身AI回复，仅供回看。';
 else if(r&&(r.generation!==m.generation||r.kind==='duet'||r.otherSelfId))restriction='共同对话或旧代际内容，仅供回看。';
 else if(r?.capability&&!a.ignoreCapabilityBindings&&!await capabilityBindingValid(c,m,r.capability))restriction='原方法使用权或分身授权已变化，仅供回看。';
 else if((e.sourceIds??[]).some(id=>id.startsWith('cap-'))&&!r?.capability)restriction='原方法来源无法核对，仅供回看。';
 const canContinue=!restriction&&!!result,canReference=!restriction&&e.type==='user'&&!!e.text.trim()&&buildHistoryQuote(e).length<=4000;
 if(!restriction&&e.type==='user')restriction=!e.text.trim()?'这条记录没有可选回的文字，仅供回看。':!canReference?'完整引用超过本次输入范围，仅供回看；请明确说明本次相关条件，原文没有截断。':'本人原话仅供回看；不会自动发送或变成当前理解。';
 return{...(e.topicId?{topicId:e.topicId,topicTitle:a.topics.get(e.topicId)?.title??'未能核对的旧话题'}:{}),kind:result?'result':'message',id:e.id,selfId:e.selfId,selfName:actor.name,title:e.type==='user'?'你说的话':'分身AI回复',snippet:snippet(e.text,q),createdAt:e.createdAt,version:e.version??1,eventType:e.type as 'user'|'speech',...(e.runId?{runId:e.runId}:{}),origin:e.type==='user'?'owner_message':'model_reply',historical,canContinue,...(e.type==='user'?{canReference}:{}),readOnly:!canContinue,restriction};
}
function ownerSpans(text:string,blocks:{start:number;end:number}[]):RevisionTextSpan[]{
 const spans:RevisionTextSpan[]=[];let at=0;
 for(const block of blocks){if(block.start>at&&text.slice(at,block.start).trim())spans.push({start:at,end:block.start,text:text.slice(at,block.start)});at=block.end;}
 if(at<text.length&&text.slice(at).trim())spans.push({start:at,end:text.length,text:text.slice(at)});
 return spans;
}
const REVISION_MAX_INPUTS=40,REVISION_MAX_CHARS=64000;
/** Only follow explicit, server-bound revision edges. A model-declared source
 * or arbitrary sourceIds entry never selects another conversation's text. */
async function revisionForTargets(c:C,m:Meta,selfId:string,roots:WorldEvent[],a:Access,request?:{text:string;blocks:{start:number;end:number}[]}):Promise<RevisionBasis>{
 if(!roots.length||roots.length>4)fail(413,'revision_context_limit','一次最多继续4条成果；原输入保留，请减少本次选择。');
 const rootIds=new Set(roots.map(root=>root.id)),done=new Set<string>(),visiting=new Set<string>(),ownerInputs=new Map<string,RevisionOwnerInput>(),prior=new Map<string,RevisionTarget>();let chars=request?.text.length??0;
 const charge=(text:string)=>{chars+=text.length;if(chars>REVISION_MAX_CHARS)fail(413,'revision_context_limit','这份成果关联的原始条件过多，本次没有截断或发送；请减少选择，或明确提供这次要保留的条件。');};
 const target=(e:WorldEvent):Promise<RevisionTarget>=>sha(e.text).then(hash=>({eventId:e.id,text:e.text,hash}));
 const visit=async(e:WorldEvent,depth:number,direct:boolean):Promise<void>=>{
  if(visiting.has(e.id))fail(409,'continuation_changed','这份成果的原始来源关系无法核对；原文仍可回看，请重新明确本次条件。');
  if(done.has(e.id))return;
  if(depth>=REVISION_MAX_INPUTS||done.size+visiting.size>=REVISION_MAX_INPUTS)fail(413,'revision_context_limit','这份成果的修订链超过本次核对范围，没有截断原始条件；请明确这次要保留的条件。');
  const item=await eventItem(c,m,e,a),run=completedReply(e,a,m);
  if(!item.canContinue||!run||e.text.length>3000)fail(409,'continuation_changed',item.restriction||'这份成果的原始输入无法核对；请保留原稿，重新说明这次条件。');
  const input=run._inputEventId?a.events.get(run._inputEventId):undefined;
  if(!input||input.type!=='user'||input.selfId!==selfId||input.runId!==run.id||(input.topicId??null)!==(run.topicId??null)||input.text!==run.input||input.text.length>4000||a.hidden.has(input.id)||!eventInProfileContext(input,a.ws.get(selfId)))fail(409,'continuation_changed','这份成果的原始用户输入无法在当前授权范围核对；原稿保留，请重新说明本次条件。');
  const old=continuationBlocks(input.text,selfId,a.events),oldManuscript=hasManuscriptSyntax(input.text)?manuscriptBlocks(input.text,selfId,a.manuscripts,a.events):{refs:[],invalid:false,hasMarker:false};
  if(old.invalid||oldManuscript.invalid||old.refs.some(ref=>!(input.sourceIds??[]).includes(ref.id))||oldManuscript.refs.some(ref=>!(input.sourceIds??[]).includes(ref.source.id)))fail(409,'continuation_changed','原稿中的旧成果引用没有完整来源绑定；原文保留，请重新选择本次要修改的成果。');
  visiting.add(e.id);charge(e.text);
  if(direct||rootIds.has(e.id)){for(const ref of old.refs)prior.set(ref.id,await target(ref));for(const ref of oldManuscript.refs){const selected=await manuscriptTarget(ref);charge(selected.text);prior.set(ref.source.id,selected);}if(prior.size>4)fail(413,'revision_context_limit','本次成果关联的上一稿超过4条，请减少选择后重试。');}
  for(const ref of old.refs)await visit(ref,depth+1,false);
  for(const ref of oldManuscript.refs){await manuscriptTarget(ref);await visit(ref.source,depth+1,false);}
  if(!ownerInputs.has(input.id)){
   charge(input.text);const spans=ownerSpans(input.text,[...old.blocks,...oldManuscript.refs].sort((left,right)=>left.start-right.start));
   if(spans.length){if(ownerInputs.size>=REVISION_MAX_INPUTS)fail(413,'revision_context_limit','本次需要核对的原始条件过多；原输入保留，没有截断。');ownerInputs.set(input.id,{eventId:input.id,hash:await sha(input.text),spans});}
  }
  visiting.delete(e.id);done.add(e.id);
 };
 for(const root of roots)await visit(root,0,true);
 const basis:RevisionBasis={version:1,targets:await Promise.all(roots.map(target)),ownerInputs:[...ownerInputs.values()],...(prior.size?{priorTargets:[...prior.values()]}:{}),...(request?{requestSpans:ownerSpans(request.text,request.blocks)}:{})};
 // The traversal bound includes copied intermediate drafts for safe graph work;
 // the returned-text bound counts only the separate texts actually supplied.
 const returnedChars=[...basis.targets,...(basis.priorTargets??[])].reduce((sum,item)=>sum+item.text.length,0)+basis.ownerInputs.reduce((sum,item)=>sum+item.spans.reduce((n,span)=>n+span.text.length,0),0)+(basis.requestSpans??[]).reduce((sum,span)=>sum+span.text.length,0);
 if(returnedChars>18000)fail(413,'revision_context_limit','这次改稿的原文与条件超过读取范围，没有截断或发送；请减少选择，或明确本次要保留的条件。');
 return basis;
}
/** Resolves the original user-authored spans for an explicitly selected draft.
 * No writes, model calls, material-body expansion, or memory creation occurs. */
export async function resolveRevisionContext(c:C,m:Meta,selfId:string,text:string,inputEvent?:WorldEvent):Promise<RevisionBasis|undefined>{
 if(!text.includes(continuationHeading)&&!text.includes(MANUSCRIPT_CONTINUATION_HEADING))return undefined;
 const a=await access(c,m),blocks=continuationBlocks(text,selfId,a.events),manuscript=manuscriptBlocks(text,selfId,a.manuscripts,a.events),roots=[...blocks.refs,...manuscript.refs.map(ref=>ref.source)];
 if(text.length>4000)fail(413,'revision_context_limit','本次改稿输入超过4000字，没有截断或发送。');
 const saved=inputEvent?a.events.get(inputEvent.id):undefined;
 if(blocks.invalid||manuscript.invalid||!roots.length||roots.length>4||new Set(roots.map(ref=>ref.id)).size!==roots.length||inputEvent&&(!saved||saved.selfId!==selfId||saved.type!=='user'||saved.text!==text||inputEvent.selfId!==selfId||inputEvent.type!=='user'||inputEvent.text!==text||roots.some(ref=>!(saved.sourceIds??[]).includes(ref.id)||!(inputEvent.sourceIds??[]).includes(ref.id))))fail(409,'continuation_changed','这份成果引用的原文或归属无法核对；原输入保留，请重新选择原稿。');
 const basis=await revisionForTargets(c,m,selfId,roots,a,{text,blocks:[...blocks.blocks,...manuscript.refs].sort((left,right)=>left.start-right.start)});for(const ref of manuscript.refs){const replacement=await manuscriptTarget(ref),index=basis.targets.findIndex(target=>target.eventId===ref.source.id);if(index<0)fail(409,'continuation_changed','保留稿来源无法核对。');basis.targets[index]=replacement;}
 const supplied=[...basis.targets,...(basis.priorTargets??[])].reduce((n,t)=>n+t.text.length,0)+basis.ownerInputs.reduce((n,v)=>n+v.spans.reduce((x,s)=>x+s.text.length,0),0)+(basis.requestSpans??[]).reduce((n,s)=>n+s.text.length,0);if(supplied>18000)fail(413,'revision_context_limit','当前版本和原始条件超过读取范围，没有截断或发送。');return basis;
}
/** Validate at dispatch/commit/retry, not only when a user opened the record.
 * Existing event.sourceIds is the immutable provenance binding; no new field or
 * schema is needed. Older unbound built-in copies fail closed rather than being
 * retroactively assigned a source by trusting their printed marker. */
export async function validateContinuationSources(c:C,m:Meta,selfId:string,text:string,inputEvent?:WorldEvent):Promise<string[]>{
 return(await resolveRevisionContext(c,m,selfId,text,inputEvent))?.targets.map(target=>target.eventId)??[];
}
/** Only the built-in continuation wrappers and their descendants are added to
 * the existing model exclusions; ordinary history is not reclassified here. */
/** Kept drafts of one Self that are usable now but would become "仅供回看" once these goal versions are saved. Reads only. */
export async function manuscriptsHiddenByGoalChange(c:C,m:Meta,selfId:string,next:Memory[]):Promise<{manuscriptId:string;title:string}[]>{
 if(!next.length)return[];
 const now=await access(c,m),then=await access(c,m,{memoryOverrides:new Map(next.map(x=>[x.id,x]))});
 const shut=(a:Access,eventId:string)=>{const runId=a.events.get(eventId)?.runId;return a.hidden.has(eventId)||!!runId&&a.hidden.has(runId);};
 return[...now.manuscripts.values()].filter(x=>x.selfId===selfId).sort((a,b)=>a.createdAt<b.createdAt?-1:a.createdAt>b.createdAt?1:a.id<b.id?-1:1)
  .filter(x=>{const cur=x.revisions.find(r=>r.id===x.currentRevisionId);return!!cur&&!shut(now,cur.sourceEventId)&&shut(then,cur.sourceEventId);})
  .map(x=>({manuscriptId:x.id,title:x.title}));
}

export async function continuationContextHidden(c:C,m:Meta):Promise<Set<string>>{
 const marker=await c.db.prepare("SELECT 1 AS found FROM island_objects WHERE owner=? AND generation=? AND kind='event' AND json_extract(data,'$.type')='user' AND (instr(COALESCE(json_extract(data,'$.text'),''),?)>0 OR instr(COALESCE(json_extract(data,'$.text'),''),?)>0 OR instr(COALESCE(json_extract(data,'$.text'),''),?)>0) LIMIT 1").bind(m.owner,m.generation,continuationHeading,HISTORY_QUOTE_HEADING,MANUSCRIPT_CONTINUATION_HEADING).first<{found:number}>();
 return marker?(await access(c,m)).continuationHidden:new Set<string>();
}
async function rowItem(c:C,m:Meta,row:Row,a:Access,q:string):Promise<WorkspaceIndexItem|null>{
 const actor=a.actors.get(row.kind==='self'?row.id:row.self_id);if(!actor)return null;
 if(row.kind==='self')return{kind:'self',id:actor.id,selfId:actor.id,selfName:actor.name,title:actor.name,snippet:snippet(actor.idea,q),createdAt:actor.createdAt,version:actor.version,origin:'self_workspace',historical:false,canContinue:false,readOnly:false,restriction:''};
 if(row.kind==='material'){const v=parse<Material>(row.data);return{kind:'material',id:v.id,selfId:v.selfId,selfName:actor.name,title:v.title,snippet:snippet(v.text,q),createdAt:v.createdAt,version:v.version,origin:v.origin,historical:false,canContinue:false,readOnly:!v.attached||a.hidden.has(v.id),restriction:!v.attached?'已解除材料，仅供回看；重新关联需本人确认。':a.hidden.has(v.id)?'原来源或授权已变化，当前仅供回看。':''};}
 if(row.kind==='manuscript')return manuscriptIndexItem(c,m,parse<Manuscript>(row.data),q);
 const e=parse<WorldEvent>(row.data);if(!['user','speech'].includes(e.type))return null;return eventItem(c,m,e,a,q);
}
async function page(c:C,m:Meta,url:URL,options:{selfId?:string;onlyResults?:boolean}={}):Promise<WorkspaceIndexPage>{
 const input=options.onlyResults?{q:'',type:'results' as WorkspaceSearchType,selfId:options.selfId,...read(z.object({cursor:z.string().max(1800).optional()}).strict(),params(url,['cursor']))}:read(searchSchema,params(url,['q','type','selfId','cursor']));
 if(input.selfId)await required<Self>(c.db,m,'self',input.selfId);
 const binding=await sha({owner:m.owner,generation:m.generation,selfId:input.selfId??null,type:input.type,q:input.q}),cursor=unpackCursor(input.cursor,binding),needle=input.q.toLocaleLowerCase();
 const actorJoin="JOIN island_objects s ON s.owner=i.owner AND s.generation=i.generation AND s.kind='self' AND s.id=CASE WHEN i.kind='self' THEN i.id ELSE i.self_id END";
 const speechResult="i.kind='event' AND json_extract(i.data,'$.type')='speech' AND EXISTS(SELECT 1 FROM island_objects r WHERE r.owner=i.owner AND r.generation=i.generation AND r.kind='run' AND r.id=json_extract(i.data,'$.runId') AND json_extract(r.data,'$.kind')='talk' AND json_extract(r.data,'$.status')='completed' AND json_extract(r.data,'$.otherSelfId') IS NULL)";
 const message="i.kind='event' AND json_extract(i.data,'$.type') IN ('user','speech')",selfMatch="i.kind='self' AND instr(lower(COALESCE(json_extract(i.data,'$.name'),'')||' '||COALESCE(json_extract(i.data,'$.idea'),'')),?)>0",materialMatch="i.kind='material' AND instr(lower(COALESCE(json_extract(i.data,'$.title'),'')||' '||COALESCE(json_extract(i.data,'$.text'),'')||' '||COALESCE(json_extract(i.data,'$.notes'),'')),?)>0",eventMatch="("+message+") AND instr(lower(COALESCE(json_extract(i.data,'$.text'),'')),?)>0";
 const manuscriptMatch="i.kind='manuscript' AND instr(lower(COALESCE(json_extract(i.data,'$.title'),'')),?)>0";
 let matching:string,terms:string[]=[];
 if(options.onlyResults)matching='('+speechResult+')';
 else if(input.type==='selves'){matching='('+selfMatch+')';terms=[needle];}
 else if(input.type==='manuscripts'){matching='('+manuscriptMatch+')';terms=[needle];}
 else if(input.type==='materials'){matching='('+materialMatch+')';terms=[needle];}
 else if(input.type==='messages'){matching='('+eventMatch+')';terms=[needle];}
 else if(input.type==='results'){matching='('+speechResult+") AND instr(lower(COALESCE(json_extract(i.data,'$.text'),'')),?)>0";terms=[needle];}
 else{matching='(('+selfMatch+') OR ('+materialMatch+') OR ('+eventMatch+') OR ('+manuscriptMatch+'))';terms=[needle,needle,needle,needle];}
 const values:unknown[]=[m.owner,m.generation];let selfClause='';if(input.selfId){selfClause=' AND s.id=?';values.push(input.selfId);}values.push(...terms,cursor.time,cursor.time,cursor.id,cursor.time,cursor.id,cursor.kind,SCAN+1);
 const rows=(await c.db.prepare(`SELECT i.kind,i.id,i.self_id,i.created_at,i.data FROM island_objects i ${actorJoin} WHERE i.owner=? AND i.generation=? AND json_extract(s.data,'$.trashedAt') IS NULL${selfClause} AND (${matching}) AND (i.created_at<? OR (i.created_at=? AND i.id<?) OR (i.created_at=? AND i.id=? AND i.kind<?)) ORDER BY i.created_at DESC,i.id DESC,i.kind DESC LIMIT ?`).bind(...values).all<Row>()).results;
 const a=await access(c,m),items:WorkspaceIndexItem[]=[];let consumed=0,tail:Row|undefined;
 for(const row of rows.slice(0,SCAN)){const item=await rowItem(c,m,row,a,input.q);consumed++;tail=row;if(item&&(!options.onlyResults&&input.type!=='results'||item.kind==='result'))items.push(item);if(items.length===PAGE)break;}
 const hasMore=rows.length>consumed;await unchanged(c,m);return{ownerKey:await ownerKey(c),generation:m.generation,selfId:input.selfId??null,items,nextCursor:hasMore&&tail?cursorFor(tail,binding):null,hasMore,scopeNote};
}
export async function workspaceSearch(c:C,url:URL):Promise<WorkspaceIndexPage>{const m=await readMeta(c);if(!m){read(searchSchema,params(url,['q','type','selfId','cursor']));if(url.searchParams.has('selfId')||url.searchParams.has('cursor'))fail(404,'not_found','尚未保存这个分身或搜索范围。');return{ownerKey:await ownerKey(c),generation:1,selfId:null,items:[],nextCursor:null,hasMore:false,scopeNote};}return page(c,m,url);}
export async function workspaceResults(c:C,selfId:string,url:URL):Promise<WorkspaceIndexPage>{read(ident,selfId);const m=await readMeta(c);if(!m)fail(404,'not_found','这个分身不存在，或不属于当前账户。');return page(c,m,url,{selfId,onlyResults:true});}
/** ignoreCapabilityBindings: classify a record as if its method were still usable (read-only use, to split rights). */
export async function workspaceRecord(c:C,selfId:string,eventId:string,url:URL,options:{ignoreCapabilityBindings?:boolean}={}):Promise<WorkspaceRecordDetail>{
 read(ident,selfId);read(ident,eventId);if([...url.searchParams].length)fail(400,'workspace_index_input','记录链接参数无效，请重新打开。');const m=await readMeta(c);if(!m)fail(404,'not_found','这条记录不存在，或不属于当前账户。');await required<Self>(c.db,m,'self',selfId);const e=await object<WorldEvent>(c.db,m,'event',eventId);if(!e||e.selfId!==selfId||!['user','speech'].includes(e.type))fail(404,'workspace_record_scope','这条原文不属于当前分身可回看的消息。');const a=await access(c,m,options);let record=await eventItem(c,m,e,a),revision:RevisionBasis|undefined;
 if(record.canContinue)try{revision=await revisionForTargets(c,m,selfId,[e],a);}catch(error){if(!(error instanceof ApiError)||!['continuation_changed','revision_context_limit'].includes(error.code))throw error;record={...record,canContinue:false,readOnly:true,restriction:error.message};}
 await unchanged(c,m);return{ownerKey:await ownerKey(c),generation:m.generation,selfId,event:e,record,...(revision?{revision}:{})};
}
export async function workspaceMaterial(c:C,selfId:string,materialId:string,url:URL):Promise<WorkspaceMaterialDetail>{
 read(ident,selfId);read(ident,materialId);if([...url.searchParams].length)fail(400,'workspace_index_input','材料链接参数无效，请从检索结果重新打开。');
 const m=await readMeta(c);if(!m)fail(404,'not_found','这份材料不存在，或不属于当前账户。');await required<Self>(c.db,m,'self',selfId);
 const material=await object<Material>(c.db,m,'material',materialId);if(!material||material.selfId!==selfId)fail(404,'workspace_material_scope','这份材料不属于当前分身。');
 await unchanged(c,m);return{ownerKey:await ownerKey(c),generation:m.generation,selfId,material};
}

/** A quoted old user message is a one-turn explicit selection, not a memory.
 * IDs printed in text are pointers only. Every read/dispatch/commit rechecks the
 * original bytes, current topic/profile/lifecycle and transitive source scope. */
export async function resolveHistorySelection(c:C,m:Meta,selfId:string,text:string,topicId?:string,inputEvent?:WorldEvent):Promise<{sourceIds:string[];ownerInputs:{id:string;type:'user';text:string;hash:string;createdAt:string}[]}>{
 if(!text.includes(HISTORY_QUOTE_HEADING))return{sourceIds:[],ownerInputs:[]};
 const a=await access(c,m),actor=await required<Self>(c.db,m,'self',selfId),selected=selectedHistoryBlocks(text,selfId,a.events,topicId);
 if(text.length>4000||selected.invalid||!selected.refs.length||selected.refs.length>4)fail(409,'history_selection_changed','引用的原话、完整文字或话题无法核对；没有自动读取其他聊天，请重新选择。');
 if(topicId){const topic=a.topics.get(topicId);if(!topic||topic.selfId!==selfId||topic.status!=='active')fail(409,'history_selection_changed','原话所属话题已归档或不可用，没有重新供给。');}
 if(inputEvent){const saved=a.events.get(inputEvent.id);if(!saved||saved.selfId!==selfId||saved.type!=='user'||saved.text!==text||saved.topicId!==topicId||inputEvent.text!==text||selected.refs.some(event=>!(saved.sourceIds??[]).includes(event.id)||!(inputEvent.sourceIds??[]).includes(event.id)))fail(409,'history_selection_changed','原请求没有完整绑定这次选择的原话，旧请求不会复活来源。');}
 const inputs=[];
 for(const event of selected.refs){const item=await eventItem(c,m,event,a);if(!item.canReference||!a.actors.has(actor.id))fail(409,'history_selection_changed',item.restriction||'这条原话的资料、方法或来源范围已变化；原文仍可回看，请重新说明本次条件。');inputs.push({id:event.id,type:'user' as const,text:event.text,hash:await sha(event.text),createdAt:event.createdAt});}
 return{sourceIds:inputs.map(event=>event.id),ownerInputs:inputs};
}

export async function historyRecall(c:C,selfId:string,url:URL):Promise<HistoryRecallPage>{
 read(ident,selfId);const query=read(z.object({q:z.string().trim().max(100).default(''),topicId:ident.optional(),cursor:z.string().max(1800).optional()}).strict(),params(url,['q','topicId','cursor'])),m=await readMeta(c);
 if(!m)fail(404,'not_found','当前分身不存在，或不属于这个账户。');await required<Self>(c.db,{...m,requestLifecycle:c.db.requestLifecycle},'self',selfId);
 const a=await access(c,m);if(query.topicId){const topic=a.topics.get(query.topicId);if(!topic||topic.selfId!==selfId)fail(404,'history_selection_scope','这个话题不属于当前分身。');}
 const binding=await sha({owner:m.owner,generation:m.generation,selfId,topicId:query.topicId??null,q:query.q,kind:'owner-recall'});let before={time:'9999',id:'~'};
 if(query.cursor)try{const value=JSON.parse(atob(query.cursor));if(!value||value.version!==1||value.binding!==binding||typeof value.time!=='string'||value.time.length>40||typeof value.id!=='string'||!/^\w[\w-]{0,99}$/.test(value.id)||Object.keys(value).sort().join(',')!=='binding,id,time,version')throw Error();before={time:value.time,id:value.id};}catch{fail(400,'history_selection_cursor','原话检索位置已改变，请从当前话题重新读取。');}
 const rows=(await c.db.prepare(`SELECT data FROM island_objects WHERE owner=? AND generation=? AND kind='event' AND self_id=? AND json_extract(data,'$.type')='user' AND ${query.topicId?"json_extract(data,'$.topicId')=?":"json_extract(data,'$.topicId') IS NULL"} AND instr(lower(COALESCE(json_extract(data,'$.text'),'')),?)>0 AND (created_at<? OR (created_at=? AND id<?)) ORDER BY created_at DESC,id DESC LIMIT 21`).bind(m.owner,m.generation,selfId,...(query.topicId?[query.topicId]:[]),query.q.toLocaleLowerCase(),before.time,before.time,before.id).all<{data:string}>()).results.map(row=>parse<WorldEvent>(row.data));
 const items:HistoryRecallItem[]=await Promise.all(rows.slice(0,20).map(async event=>{const item=await eventItem(c,m,event,a);return{id:event.id,selfId:event.selfId,...(event.topicId?{topicId:event.topicId}:{}),hash:await sha(event.text),text:event.text,createdAt:event.createdAt,canUse:item.canReference===true,restriction:item.canReference?'':item.restriction};}));
 const tail=rows[Math.min(rows.length,20)-1],hasMore=rows.length>20;await unchanged(c,m);
 return{ownerKey:await ownerKey(c),generation:m.generation,selfId,...(query.topicId?{topicId:query.topicId}:{}),items,hasMore,nextCursor:hasMore?btoa(JSON.stringify({version:1,binding,time:tail.createdAt,id:tail.id})):null,scopeNote:'只找当前话题中已保存的本人原话；找到不代表本轮AI已读。明确加入后仍会核对原文、范围和读取预算，不自动发送。'};
}

/** Read-only return visit projection. Drafts/manuscripts/runs remain the sole
 * durable truth; the card never creates a new task, memory or preferred method. */
export async function continuityOverview(c:C,selfId:string,url:URL):Promise<ContinuityOverview>{
 read(ident,selfId);const query=read(z.object({topicId:ident.optional()}).strict(),params(url,['topicId'])),m=await readMeta(c);if(!m)fail(404,'not_found','当前分身不存在，或不属于这个账户。');
 const actor=await required<Self>(c.db,{...m,requestLifecycle:c.db.requestLifecycle},'self',selfId),a=await access(c,m),workspace=a.ws.get(selfId);
 if(query.topicId){const topic=a.topics.get(query.topicId);if(!topic||topic.selfId!==selfId)fail(404,'history_selection_scope','这个话题不属于当前分身。');}
 const draft=await object<Draft>(c.db,m,'draft',topicDraftId(selfId,query.topicId)),all=await list<Manuscript>(c.db,m,'manuscript',selfId,33),items:WorkspaceIndexItem[]=[];
 for(const manuscript of all.sort((left,right)=>right.updatedAt.localeCompare(left.updatedAt)||right.id.localeCompare(left.id))){const revision=manuscript.revisions.find(value=>value.id===manuscript.currentRevisionId),source=revision?a.events.get(revision.sourceEventId):undefined;if(!source||source.topicId!==query.topicId)continue;items.push(await manuscriptIndexItem(c,m,manuscript));if(items.length===3)break;}
 const run=[...a.runs.values()].filter(run=>run.selfId===selfId&&run.topicId===query.topicId&&run.kind==='talk'&&!run.otherSelfId&&run.status==='completed').sort((left,right)=>right.createdAt.localeCompare(left.createdAt)||right.id.localeCompare(left.id))[0];
 const parsed=contextReceiptSchema.safeParse((run as (StoredRun&{contextReceipt?:unknown})|undefined)?.contextReceipt);
 const reply=run?[...a.events.values()].find(event=>event.runId===run.id&&event.type==='speech'&&event.selfId===selfId&&event.topicId===query.topicId):undefined,replyItem=reply?await eventItem(c,m,reply,a):null;
 const profile=workspace?.profileId?await object<{id:string;version:number}>(c.db,m,'profile',workspace.profileId):null;
 await unchanged(c,m);return{ownerKey:await ownerKey(c),generation:m.generation,selfId,...(query.topicId?{topicId:query.topicId}:{}),lifecycleVersion:actor.lifecycleVersion??0,profileContextVersion:workspace?.profileContextVersion??1,profile:profile&&workspace?.profileVersion?{id:profile.id,authorizedVersion:workspace.profileVersion,latestVersion:profile.version}:null,draft:draft?.selfId===selfId&&draft.topicId===query.topicId?draft:null,manuscripts:items,lastRun:run?{id:run.id,createdAt:run.createdAt,receipt:parsed.success?parsed.data:null,...(reply?{eventId:reply.id}:{}),canContinue:replyItem?.canContinue===true,restriction:replyItem?.restriction??'原回复无法核对，仅保留读取记录。'}:null,scopeNote:'这里只显示已经保存的原记录；回访不会自动发送、执行方法或更新长期理解。上轮读取清单只说明当时供给，不保证本轮仍可用或模型理解正确。'};
}
