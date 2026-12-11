'use client';
// One task, one current draft. Conversation and the draft share one input; materials, guidance, background and
// versions open in a drawer only when needed. No fixed seven-step flow: writing goes straight to a draft,
// exploring stays a conversation, new information revises the same draft through the existing feedback proposal.
import {Fragment,useCallback,useEffect,useRef,useState} from 'react';
import {PRODUCT_NAME} from '../../lib/product-brand';
import type {FormEvent,ReactNode} from 'react';
import type {StudioWorld} from '../../lib/studio-types';
import {temporaryTaskSchema} from '../../lib/temporary-task-types';
import {DocumentInput} from '../studio-app';
import {ResponseText} from '../response-text';
import {TemporaryTaskMaterials} from '../temporary-task-materials';
import {TaskMethodPicker} from '../task-method-picker';
import {PojuDraft,joinList,gap,type Upstream,type Capacity} from './poju-draft';
import {diffSections,statedWeeklyHours,fixedCommitments,changedCommitments,missingCommitments,hasSchedule} from './poju-sections';
import {DIAGNOSIS_LABELS} from '../../lib/task-navigator-types';
import {placeOwnerLines,sectionRanges,isExpressionEdit} from '../../lib/task-navigator-types';
import {opId,local,homeIntent,looksLikeUpdate,looksLikeDraft,looksLikeDerive,looksLikeRemark,looksLikeReviewAndScript,looksLikeRevise,looksLikeDiagnose,deliverKindOf,scriptSelection,DELIVER_PREFIX,installPlatform,installedMethods,applyTaskMethod,assignmentState,type Request} from './poju-api';
import {SelfPicker,installSelf} from './poju-self-picker';
import {About} from './poju-about';
import {RuleCheckPanel,WorkList,RULE_REVISE_TEXT,SELF_REVISE_TEXT} from './poju-rules';
import {PojuOffice} from './poju-office';
import {revisedBy} from './poju-office-model';
import {t,tx,keep,locale} from './poju-i18n';
import {fill} from '../../lib/i18n/core';

type Drawer=null|'materials'|'guidance'|'about'|'versions'|'rules';
type Mode='chat'|'draft'|'update'|'derive'|'fix';

// Interface languages (2026-11-11): notices (error, info, busy labels, the consent action) keep the Chinese source the code
// writes (with fill() for values) and are translated where shown with tx(), so messages from the drawers' components and
// from the server (already in the page language, or stored in Chinese) are handled alike. Requests sent to the AI on
// the owner's behalf are written in the page language with t().
/** A translated sentence with elements in it: each {name} in the text is replaced by parts[name]. */
function rich(text:string,parts:Record<string,ReactNode>){return text.split(/(\{\w+\})/).map((p,i)=>{const m=/^\{(\w+)\}$/.exec(p);return m&&m[1] in parts?<Fragment key={i}>{parts[m[1]]}</Fragment>:p;});}
/** The default title of a task the owner has not named. */
const titleOf=(s:string)=>s===keep('新的任务')?t('新的任务'):s;
/** The owner's request as shown in the conversation: a request the server wrapped shows the owner's own words; a
 *  wrapper with no words of the owner's (based on a version, a material kept as the original) is shown translated. */
function shownAsk(text:string){const s=text.replace(DELIVER_PREFIX,'').replace(/请继续处理这份任务成果（成果 [\w-]{1,100}，版本 [\w-]{1,100}）。/g,'').replace(/。。$/,'。');return !s?t('请写一份初稿。'):/^(请基于《|把资料《)/.test(s)?tx(s):s;}

export function PojuWorkspace({world,taskId,request,onChanged}:{world:StudioWorld;taskId:string;request:Request;onChanged:()=>void}){
 const activeKey=`poju:active:${world.ownerKey}:${world.generation}:${taskId}`;
 const [task,setTask]=useState<any>(null),[artifacts,setArtifacts]=useState<any[]>([]),[activeId,setActiveId]=useState<string|null>(()=>local.get<string>(activeKey));
 useEffect(()=>{local.set(activeKey,activeId);},[activeKey,activeId]);
 const [error,setError]=useState(''),[info,setInfo]=useState(''),[busy,setBusy]=useState<string>(''),[drawer,setDrawer]=useState<Drawer>(null),[view,setView]=useState<'chat'|'draft'|'office'>(()=>local.get<string>(`poju:view:${world.ownerKey}:${world.generation}:${taskId}`)==='office'?'office':'draft');
 useEffect(()=>{local.set(`poju:view:${world.ownerKey}:${world.generation}:${taskId}`,view==='office'?'office':null);},[view,world.ownerKey,world.generation,taskId]);
 const inputKey=`poju:input:${world.ownerKey}:${world.generation}:${taskId}`;
 const [text,setText]=useState(''),[mode,setMode]=useState<Mode|null>(null),[blocked,setBlocked]=useState(false);
 // 2026-11-08: a request that would send a draft written with another self waits here for the owner's confirmation.
 const [consent,setConsent]=useState<{items:any[];action:string;go:(()=>void)|null}|null>(null);
 const [methodLabel,setMethodLabel]=useState(''),[methods,setMethods]=useState<{methodId:string;name:string;pack:string}[]>([]),[deriveMethod,setDeriveMethod]=useState('');const taskRef=useRef<any>(null),drawerReturn=useRef<HTMLElement|null>(null),alive=useRef(true);
 const gen=world.generation;

 const accept=useCallback(async(value:any)=>{const raw=value?.task??value;const p=temporaryTaskSchema.safeParse(raw);if(!p.success||p.data.id!==taskId)throw Error('事项内容无法核对，没有载入。');const cur=taskRef.current;if(cur&&p.data.version<cur.version)return;taskRef.current=p.data;setTask(p.data);},[taskId]);
 const loadArtifacts=useCallback(async()=>{const v=await request(`/api/temporary-tasks/${taskId}/artifacts`);const items=(v.items??[]) as any[];setArtifacts(items);return items;},[request,taskId]);
 const load=useCallback(async()=>{try{const v=await request(`/api/temporary-tasks/${taskId}`);await accept(v);await loadArtifacts();setError('');}catch(e:any){setError(e.status===404?'没有找到这件事，可能已删除。':e.message);}},[request,taskId,accept,loadArtifacts]);
 useEffect(()=>{alive.current=true;void load();const t=local.get<string>(inputKey);if(t)setText(t);return()=>{alive.current=false;};},[load,inputKey]);
 useEffect(()=>{local.set(inputKey,text);},[inputKey,text]);
 // While a reply is still being written, check again (no resend).
 useEffect(()=>{if(task?.run?.status!=='planning')return;let n=0;const t=setInterval(()=>{if(n++>40){clearInterval(t);setInfo('自动刷新已暂停，可手动刷新；不会重发。');return;}void load();},2500);return()=>clearInterval(t);},[task?.run?.status,load]);

 const teamRunning=(task?.navigator?.runs??[]).some((r:any)=>r.kind==='team'&&r.status==='planning');
 useEffect(()=>{if(!teamRunning&&busy!==keep('正在分工'))return;const t=setInterval(()=>void load(),1200);return()=>clearInterval(t);},[teamRunning,busy,load]);
 // Linking, switching or unlinking a self changes what each draft needs (who wrote it vs who is linked now): read the drafts again.
 const assignKey=JSON.stringify(task?.assignment??null);
 useEffect(()=>{if(taskRef.current)void loadArtifacts().catch(()=>{});
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[assignKey]);
 const methodKey=JSON.stringify(task?.method??null);
 useEffect(()=>{if(!task?.method){setMethodLabel('');return;}request(`/api/temporary-tasks/${taskId}/methods?generation=${gen}`).then(v=>setMethodLabel((v.options??[]).find((o:any)=>JSON.stringify(o.selection)===methodKey)?.label??'')).catch(()=>{});
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[methodKey]);
 const [back,setBack]=useState('');const backSeen=useRef(false);
 useEffect(()=>{if(!task||backSeen.current)return;backSeen.current=true;if(Date.now()-Date.parse(task.updatedAt)<6*3600000)return;const f=[...(task.navigator?.feedback??[])].reverse().find((x:any)=>x.status==='applied');setBack(f?revisedBy(f.text,30)+keep('了当前稿'):task.navigator?.deliverable?'写好了一份初稿':'讨论到一半');},[task]);
 const deliverable=task?.navigator?.deliverable;
 const current=artifacts.find(e=>e.artifact.id===activeId)??artifacts.find(e=>e.artifact.id===deliverable?.artifactId)??[...artifacts].sort((a,b)=>b.artifact.updatedAt.localeCompare(a.artifact.updatedAt))[0];
 const proposal=[...(task?.navigator?.feedback??[])].reverse().find((f:any)=>f.status==='proposed'&&f.proposal);
 const nav=task?.navigator;
 const tlist:any[]=[...(nav?.deliverable?[{...nav.deliverable,main:true}]:[]),...(nav?.related??[]).map((r:any)=>({...r,main:false}))];
 const envOf=(id:string)=>artifacts.find(e=>e.artifact.id===id);
 const upstreamOf=(tg:any):Upstream|null=>{if(!tg?.derivedFrom)return null;const ue=envOf(tg.derivedFrom.artifactId);if(!ue)return null;const ua=ue.artifact,cur=ua.revisions.find((r:any)=>r.id===ua.currentRevisionId)??ua.revisions.at(-1),from=ua.revisions.find((r:any)=>r.id===tg.derivedFrom.revisionId);
  const de=envOf(tg.artifactId)?.artifact,dcur=de?.revisions.find((r:any)=>r.id===de.currentRevisionId),atIdx=de?de.revisions.findIndex((r:any)=>r.id===tg.derivedFrom.atRevisionId):-1,undone=!!dcur?.restoredFromRevisionId&&atIdx>=0&&de.revisions.findIndex((r:any)=>r.id===dcur.restoredFromRevisionId)<atIdx;
  const stale=cur.id!==tg.derivedFrom.revisionId||undone;return{undone,artifactId:ua.id,title:ua.title,fromN:from?ua.revisions.indexOf(from)+1:0,toN:ua.revisions.indexOf(cur)+1,changed:stale&&from?diffSections(from.content,cur.content).filter(d=>d.changed).map(d=>d.title||t('正文')):[],stale,same:stale&&!!from&&from.content===cur.content,checkedByOwner:!!tg.derivedFrom.checkedByOwner};};
 const tgt=tlist.find(x=>x.artifactId===current?.artifact.id);
 const fromNavigator=!!tgt;
 const capacity=((): Capacity|null=>{if(!task||!current)return null;const content=current.artifact.revisions.at(-1).content;if(!hasSchedule(content))return null;
  const said=[{at:task.createdAt,text:task.draft??''},...task.messages.filter((m:any)=>m.role==='user').map((m:any)=>({at:m.createdAt,text:m.text})),...(nav?.feedback??[]).filter((x:any)=>x.status!=='declined'&&x.kind!=='upstream').map((x:any)=>({at:x.createdAt,text:x.text}))].sort((a,b)=>a.at.localeCompare(b.at));
  let total:number|null=null;for(const x of said){const h=statedWeeklyHours(x.text);if(h!==null)total=h;}if(total===null)return null;
  const fixed=fixedCommitments(said.map(x=>x.text));return{total,draftTotal:statedWeeklyHours(content),fixed,changed:changedCommitments(fixed,content),missing:missingCommitments(fixed,content)};})();

 // The first input from 开始 is consumed once (draft or conversation), never re-sent on refresh.
 const started=useRef(false);
 useEffect(()=>{if(!task||started.current)return;started.current=true;let intent:any=null;try{intent=JSON.parse(sessionStorage.getItem(`poju:intent:${taskId}`)||'null');sessionStorage.removeItem(`poju:intent:${taskId}`);}catch{}
  if(!intent||task.messages.length||Date.now()-intent.at>600000)return;
  void (async()=>{if(intent.methodId){try{const t=await applyTaskMethod(world,request,taskRef.current,intent.methodId);if(t)await accept(t);else setInfo('所选指导在这件事里不可用，已按不使用指导开始。');}catch(e:any){setError(fill('指导没有设置成功：{message} 已按不使用指导开始。',{message:e.message}));}}
   const t0=taskRef.current;if(looksLikeDiagnose(intent.text)&&(t0?.materials??[]).some((m:any)=>m.selected))void writeFix(intent.text);else if(intent.mode==='draft'&&looksLikeReviewAndScript(intent.text)&&(t0?.materials??[]).some((m:any)=>m.selected))void writePair(intent.text);else if(intent.mode==='draft')void writeDraft(intent.text);else void send(intent.text,true);})();
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[task]);

 const run=async(label:string,f:()=>Promise<void>)=>{if(busy)return false;setBusy(label);setError('');setInfo('');try{await f();onChanged();return true;}catch(e:any){if(e?.code==='artifact_self_consent'){const items=await loadArtifacts().catch(()=>artifacts);setConsent({items:items.filter((x:any)=>x.selfUse?.needs?.length),action:'这次请求',go:null});}setError(e instanceof TypeError?'网络没有连上，这次没有发出去；你的输入还在，可以稍后重试。':e.message);return false;}finally{if(alive.current)setBusy('');}};
 const send=(value:string,first=false)=>run('正在回复',async()=>{const cur=taskRef.current;const r=await request(`/api/temporary-tasks/${taskId}/send`,{generation:gen,operationId:opId(),baseVersion:cur.version,text:value,...cur.assignment?{selfId:cur.assignment.selfId}:{}});await accept(r);if(!first)setText('');setView('chat');});
 const writeDraft=(request_?:string)=>run('正在写初稿',async()=>{const cur=taskRef.current;const r=await request(`/api/temporary-tasks/${taskId}/navigator/deliver`,{generation:gen,operationId:opId(),baseVersion:cur.version,kind:'document',...request_?{request:request_.slice(0,1000)}:{}});await accept(r);const items=await loadArtifacts();setActiveId(r.task?.navigator?.deliverable?.artifactId??items[0]?.artifact.id??null);setText('');setView('draft');setInfo('AI 初稿已保存。保存不代表你已确认内容，可以直接修改。');});
 // One request for a check and a spoken version: the owner's draft is kept as it is (no AI), then two separate deliverables
 // are made from that version — a review (original paragraph, evidence gap, suggestion) and a spoken script. The draft
 // itself changes only when the owner asks for a revision.
 const writePair=(value:string)=>run('正在保存原稿',async()=>{let cur=taskRef.current;const mat=(cur.materials??[]).find((m:any)=>m.selected);if(!mat)throw Error('没有选中的资料可作原稿；可以先在“资料”里选中。');
  const deliverUrl=`/api/temporary-tasks/${taskId}/navigator/deliver`,req=value.slice(0,1000);
  let r=await request(`/api/temporary-tasks/${taskId}/navigator/adopt`,{generation:gen,operationId:opId(),baseVersion:cur.version,materialId:mat.id,request:req});await accept(r);const plan=r.task?.navigator?.deliverable?.artifactId;
  setBusy('正在写论证检查（1/2）');cur=taskRef.current;r=await request(deliverUrl,{generation:gen,operationId:opId(),baseVersion:cur.version,kind:'review',basedOn:plan,request:t('只检查论证：逐条定位原段，说明证据缺口，给出修改建议；不改写原稿。')});await accept(r);const review=(r.task?.navigator?.related??[]).at(-1)?.artifactId;
  setBusy('正在写口述稿（2/2）');cur=taskRef.current;const sel=await scriptSelection(world,request,cur);
  try{r=await request(deliverUrl,{generation:gen,operationId:opId(),baseVersion:cur.version,kind:'script',basedOn:plan,request:t('按我开头说的要求写口述稿；正文只放能直接讲的话。'),...sel?{selection:sel.selection}:{}});await accept(r);}
  catch(e:any){await loadArtifacts();setActiveId(review??plan);setView('draft');throw Error(fill('原稿和论证检查已保存；口述稿没有写成：{reason} 可以在输入里说“写一份3分钟口述稿”重试。',{reason:e instanceof TypeError?'网络没有连上':e.message}));}
  await loadArtifacts();setActiveId(review??plan);setView('draft');setInfo(sel?fill('已分成两项交付：《论证检查》和《口述稿》（口述稿用“{method}”写成），都依据你的原稿第1版。原稿没有改动；要修订时直接说，例如“按检查意见修订研究计划”。',{method:sel.label}):'已分成两项交付：《论证检查》和《口述稿》，都依据你的原稿第1版。原稿没有改动；要修订时直接说，例如“按检查意见修订研究计划”。');});
 const update=(value:string,kind:string=looksLikeRemark(value)?'reply':(looksLikeRevise(value)||isExpressionEdit(value))?'revise':'constraint',artifactId?:string,label='正在准备修订')=>run(label,async()=>{const cur=taskRef.current;const r=await request(`/api/temporary-tasks/${taskId}/navigator/feedback`,{generation:gen,operationId:opId(),baseVersion:cur.version,kind,text:value,...(artifactId??current?.artifact.id)?{artifactId:artifactId??current?.artifact.id}:{}});await accept(r);setText('');setView('draft');const f=[...(r.task?.navigator?.feedback??[])].reverse()[0];if(f?.status==='failed')setError(f.error?.message??'这次没有生成修订，你的话已保留在事项里。');else if(f?.proposal?.artifactId){setActiveId(f.proposal.artifactId);if(f.routedFrom)setInfo(f.routedFrom.reason);}});
 const derive=(value:string)=>run('正在写新的一份',async()=>{let cur=taskRef.current;const up=current!.artifact;if(deriveMethod&&deriveMethod!==(cur.method?.methodId??'')){const t=await applyTaskMethod(world,request,cur,deriveMethod);if(!t)throw Error('所选指导在这件事里不可用；没有调用 AI。');await accept(t);cur=taskRef.current;}const r=await request(`/api/temporary-tasks/${taskId}/navigator/deliver`,{generation:gen,operationId:opId(),baseVersion:cur.version,kind:deliverKindOf(value),basedOn:up.id,request:value.slice(0,1000)});await accept(r);const rel=(r.task?.navigator?.related??[]).at(-1);await loadArtifacts();if(rel)setActiveId(rel.artifactId);setText('');setView('draft');setInfo(fill('已根据《{title}》当前版本写成新的一份，保存为 AI 初稿，尚未确认。',{title:up.title}));});
 // "最该改的一处" (2026-11-07): one located problem with an editable replacement; adopting changes only that sentence.
 const findFix=(artifactId:string)=>run('正在找最该改的一处',async()=>{const cur=taskRef.current;const r=await request(`/api/temporary-tasks/${taskId}/navigator/diagnose`,{generation:gen,operationId:opId(),baseVersion:cur.version,artifactId});await accept(r);const last=(r.task?.navigator?.runs??[]).at(-1);if(last?.status==='failed')throw Error(last.error?.message??'检查没有完成，稿件没有改动。');setActiveId(artifactId);setView('draft');const d=(r.task?.navigator?.diagnoses??[]).at(-1);if(d?.status==='none')setInfo('检查完了：没有必须先改的问题，稿件没有改动。');else if(d?.tier==='optional')setInfo('检查完了：没有必须先改的问题。下面有一条可选改进，不处理也可以。');setText('');});
 const writeFix=(value:string)=>run('正在保存原稿',async()=>{let cur=taskRef.current;const mat=(cur.materials??[]).find((m:any)=>m.selected);if(!mat)throw Error('没有选中的研究计划；可以先在“资料”里添加并选中。');
  let r=await request(`/api/temporary-tasks/${taskId}/navigator/adopt`,{generation:gen,operationId:opId(),baseVersion:cur.version,materialId:mat.id,request:value.slice(0,1000)});await accept(r);const plan=r.task?.navigator?.deliverable?.artifactId;await loadArtifacts();setActiveId(plan);setView('draft');
  setBusy('正在找最该改的一处');cur=taskRef.current;r=await request(`/api/temporary-tasks/${taskId}/navigator/diagnose`,{generation:gen,operationId:opId(),baseVersion:cur.version,artifactId:plan});await accept(r);const last=(r.task?.navigator?.runs??[]).at(-1);if(last?.status==='failed')throw Error(fill('原稿已原样保存为第1版；检查没有完成：{message}',{message:last.error?.message??''}));const d=(r.task?.navigator?.diagnoses??[]).at(-1);setInfo(d?.status==='none'?'原稿已原样保存为第1版。检查完了：没有必须先改的问题。':d?.tier==='optional'?'原稿已原样保存为第1版。检查完了：没有必须先改的问题；下面有一条可选改进，不处理也可以。':'原稿已原样保存为第1版。下面是最值得先改的一处，可以只采纳这一处，也可以自己改。');});
 const decideFix=(d:any,decision:'adopt'|'dismiss',value?:string)=>run(decision==='adopt'?'正在保存修改':'正在记录',async()=>{const cur=taskRef.current;const r=await request(`/api/temporary-tasks/${taskId}/navigator/diagnoses/${d.id}/${decision}`,{generation:gen,operationId:opId(),baseVersion:cur.version,...decision==='adopt'?{text:value}:{}});await accept(r);const items=await loadArtifacts();const a=items.find((e:any)=>e.artifact.id===d.artifactId)?.artifact;setInfo(decision==='adopt'?fill('已采纳这一处，保存为第{n}版；原稿还在“版本”里。',{n:a?.revisions.length??''}):'这处建议先不处理，稿件没有改动。');});
 const updateFromUpstream=(tg:any,up:Upstream)=>guard([...sentWith(tg.artifactId),up.artifactId],'按新版本更新',()=>void update(t('按《{title}》第{n}版更新',{title:up.title,n:up.toN}),'upstream',tg.artifactId,'正在按新版本准备更新'));
 // Drafts a revision request carries: the draft and its review. Before sending one written with another self, ask once.
 const sentWith=(id:string)=>[id,...tlist.filter(x=>x.kind==='review'&&x.derivedFrom?.artifactId===id).map(x=>x.artifactId)];
 const guard=(ids:string[],action:string,go:()=>void)=>{const items=[...new Set(ids)].map(envOf).filter((e:any)=>e?.selfUse?.needs?.length);if(items.length){setConsent({items,action,go});setError('');setInfo('');return;}go();};
 const confirmConsent=async()=>{const c=consent;if(!c)return;const done=await run('正在记录确认',async()=>{for(const e of c.items)await request(`/api/temporary-tasks/${taskId}/artifacts/${e.artifact.id}/self-consent`,{generation:gen,operationId:opId(),revisionId:e.artifact.currentRevisionId,selfIds:e.selfUse.needs.map((w:any)=>w.selfId)});await loadArtifacts();});if(!done)return;setConsent(null);if(c.go)c.go();else setInfo('已确认这份稿。请重新发送刚才的要求。');};
 const reattach=(selfId:string,materialId:string,title:string)=>run('正在附加资料',async()=>{const cur=taskRef.current;const r=await request(`/api/temporary-tasks/${taskId}/materials-from-self`,{generation:gen,operationId:opId(),baseVersion:cur.version,selfId,materialId});await accept(r);setInfo(fill('已把《{title}》作为这件事的副本附加并选中：只在选中时发送，可以在“资料”里取消。',{title}));});
 const unlinkRelated=(tg:any)=>{if(!confirm(t('把这份稿移出关联？稿子本身保留，只是不再标“依据哪一版”和“需要更新”。')))return;void run('正在记录',async()=>{const cur=taskRef.current;const r=await request(`/api/temporary-tasks/${taskId}/navigator/related/${tg.artifactId}/unlink`,{generation:gen,operationId:opId(),baseVersion:cur.version});await accept(r);setInfo('已移出关联，稿子仍在。');});};
 const checkRelated=(t:any)=>run('正在记录',async()=>{const cur=taskRef.current;const r=await request(`/api/temporary-tasks/${taskId}/navigator/related/${t.artifactId}/check`,{generation:gen,operationId:opId(),baseVersion:cur.version});await accept(r);setInfo('已记为：你核对过，这份稿不用改。');});
 // 分工 (2026-11-09): the owner starts it; each piece of work reads only what it was given. Shown in the office.
 const runTeam=()=>run('正在分工',async()=>{const cur=taskRef.current;const r=await request(`/api/temporary-tasks/${taskId}/navigator/team`,{generation:gen,operationId:opId(),baseVersion:cur.version});await accept(r);const last=(r.task?.navigator?.runs??[]).filter((x:any)=>x.kind==='team').at(-1);if(last?.status==='failed')throw Error(fill('分工没有完成：{message} 已完成的部分保留在办公室里。',{message:last.error?.message??''}));setInfo('分工完成：每项工作读了什么、交给了谁、结论的每一句出自哪里，都在办公室里。当前方案没有改动。');});
 const saveAsDraft=(messageId:string)=>run('正在保存为当前稿',async()=>{const r=await request(`/api/temporary-tasks/${taskId}/artifacts`,{generation:gen,operationId:opId(),messageId});const items=await loadArtifacts();setActiveId(r.artifact?.id??items[0]?.artifact.id);setView('draft');setInfo('已存为当前稿（AI 初稿，尚未确认）。');});

 // A remark about the work (an interviewer's question…) is handled on the related draft first; only an explicit request for another piece becomes a new draft.
 const effective:Mode=mode??(current&&fromNavigator&&looksLikeDiagnose(text)?'fix':current&&fromNavigator&&looksLikeRemark(text)?'update':current&&fromNavigator&&looksLikeDraft(text)&&(looksLikeDerive(text)||deliverKindOf(text)!=='document')?'derive':current&&fromNavigator&&(looksLikeRevise(text)||looksLikeUpdate(text)||isExpressionEdit(text))?'update':!current&&homeIntent(text)==='draft'?'draft':'chat');
 useEffect(()=>{if(effective!=='derive'||methods.length)return;installedMethods(request).then(v=>setMethods(v.methods)).catch(()=>{});},[effective,methods.length,request]);
 const submit=(e?:FormEvent)=>{e?.preventDefault();const v=text.trim();if(!v||busy||blocked)return;if(effective==='fix')guard([current!.artifact.id],'找出最该改的一处',()=>void findFix(current!.artifact.id));else if(effective==='draft')void writeDraft(v);else if(effective==='derive')guard([current!.artifact.id],'据此另写一份',()=>void derive(v));else if(effective==='update')guard(current?sentWith(current.artifact.id):[],'修订',()=>void update(v));else void send(v);setMode(null);};

 const openDrawer=(d:Drawer)=>{drawerReturn.current=document.activeElement as HTMLElement;setDrawer(d);};
 const closeDrawer=()=>{setDrawer(null);setTimeout(()=>drawerReturn.current?.focus(),0);};
 useEffect(()=>{if(!drawer)return;const k=(e:KeyboardEvent)=>{if(e.key==='Escape')closeDrawer();};addEventListener('keydown',k);return()=>removeEventListener('keydown',k);},[drawer]);

 if(!task)return <div className="pj-page">{error?<><p className="pj-error" role="alert">{tx(error)}</p><button className="pj-btn" onClick={()=>void load()}>{t('重试')}</button> <a className="pj-link" href="#/items">{t('回到我的事项')}</a></>:<p className="pj-muted">{t('正在打开…')}</p>}</div>;
 const self=task.assignment?world.selves.find(s=>s.id===task.assignment.selfId):null;
 const link=assignmentState(task,world.selves as any);
 const method=task.method?{label:methodLabel||t('已选方法')}:null;
 const planning=task.run?.status==='planning'||!!busy;

 return <div className="pj-work" data-view={view} data-has-draft={current?'yes':'no'}>
  <header className="pj-work-head">
   <a className="pj-back" href="#/items" aria-label={t('回到我的事项')}>‹</a>
   <h1 tabIndex={-1}>{titleOf(task.title)}</h1>
   <div className="pj-work-tools">
    <button className="pj-chip" onClick={()=>openDrawer('guidance')} aria-label={t('本次使用的指导')}>{method?t('指导：{label}',{label:method.label??t('已选方法')}):t('指导：未使用')}</button>
    <button className="pj-chip" onClick={()=>openDrawer('rules')}>{t('规则核查')}{(task.navigator?.ruleChecks??[]).some((r:any)=>!r.withdrawnAt)?' ✓':''}</button>
    <button className="pj-chip" onClick={()=>openDrawer('materials')}>{t('资料')}{task.materials?.length?` ${task.materials.filter((m:any)=>m.selected).length}/${task.materials.length}`:''}</button>
    <button className="pj-chip" onClick={()=>openDrawer('about')}>{self?t('关于我：{name}',{name:self.name}):t('关于我')}{link.stale?(link.missing?' · '+t('分身不可用'):' · '+t('需要重新确认')):''}</button>
    {current&&<button className="pj-chip" onClick={()=>openDrawer('versions')}>{t('版本 {n}',{n:current.artifact.revisions.length})}</button>}
   </div>
  </header>
  <div className="pj-viewswitch" role="tablist" aria-label={t('看这件事的方式')}><button role="tab" aria-selected={view!=='office'} onClick={()=>setView('draft')}>{t('对话与成果')}</button><button role="tab" aria-selected={view==='office'} onClick={()=>setView('office')}>{t('多分身办公室')}{teamRunning?<i className="pj-vs-dot" data-state="running" aria-label={t('有工作在进行')}/>:proposal?<i className="pj-vs-dot" data-state="wait" aria-label={t('有事等你')}/>:null}</button></div>
  <div className="pj-tabs" role="tablist" aria-label={t('切换视图')}><button role="tab" aria-selected={view==='chat'} onClick={()=>setView('chat')}>{t('讨论')}</button><button role="tab" aria-selected={view==='draft'} onClick={()=>setView('draft')}>{t('当前稿')}</button><button role="tab" aria-selected={view==='office'} onClick={()=>setView('office')}>{t('办公室')}</button></div>
  {back&&current&&<div className="pj-back-note" role="status"><span>{t('欢迎回来。上次停在：{back}。有新情况直接写在讨论里，我只改相关部分。',{back:tx(back)})}</span><button className="pj-link" onClick={()=>setBack('')}>{t('知道了')}</button></div>}
  <StatusLine task={task} busy={planning?(busy||'正在回复'):''} tlist={tlist} envOf={envOf} upstreamOf={upstreamOf} proposal={proposal} onPick={id=>{setActiveId(id);setView('draft');}}/>
  {view!=='office'&&<WorkList task={task} self={self} selfCount={world.selves.length} current={current} busy={planning?(busy||'正在回复'):''} onOpen={d=>openDrawer(d)} onDraft={()=>void writeDraft()} onRevise={current&&fromNavigator&&!proposal&&!current.readOnly?()=>guard(sentWith(current.artifact.id),'按规则核查修订',()=>void update(t(RULE_REVISE_TEXT),'constraint',current.artifact.id,'正在按规则核查准备修订')):null} onReviseSelf={current&&fromNavigator&&!proposal&&!current.readOnly?()=>guard(sentWith(current.artifact.id),'按分身资料修订',()=>void update(t(SELF_REVISE_TEXT),'constraint',current.artifact.id,'正在按分身资料准备修订')):null}/>}
  {(error||info)&&<div className="pj-notices">{error&&<p className="pj-error" role="alert">{tx(error)}</p>}{info&&<p className="pj-info" role="status">{tx(info)}</p>}</div>}
   {consent&&consent.items.length>0&&<OldDraftConsent world={world} task={task} consent={consent} disabled={planning} onCancel={()=>{setConsent(null);setInfo('没有发送。旧稿和你的输入都还在。');}} onConfirm={()=>void confirmConsent()} onReattach={(s,m,t)=>void reattach(s,m,t)}/>}
  {view==='office'&&<PojuOffice world={world} task={task} artifacts={artifacts} current={current} self={self} busy={planning?(busy||'正在回复'):''} request={request} canRevise={!!(current&&fromNavigator&&!proposal&&!current.readOnly)} onTeam={()=>void runTeam()} onOpen={d=>openDrawer(d)} onChat={()=>setView('chat')} onDraft={id=>{if(id)setActiveId(id);setView('draft');}} onUseMerge={t=>{if(current)guard(sentWith(current.artifact.id),'按分工结论修订',()=>void update(t,'revise',current.artifact.id,'正在按分工结论准备修订'));}} onWriteDraft={t=>void writeDraft(t)}/>}
  <div className="pj-panes" hidden={view==='office'}>
   <section className="pj-chat" aria-label={t('讨论')}>
    <div className="pj-thread">
     {!task.messages.length&&!planning&&<div className="pj-muted pj-thread-empty"><p>{t('你的问题已保存在这件事里：')}</p><blockquote>{task.draft||titleOf(task.title)}</blockquote></div>}
     {task.messages.map((m:any)=><article key={m.id} className={m.role==='user'?'pj-msg me':'pj-msg ai'}>
      <div className="pj-msg-who">{m.role==='user'?t('你'):<bdi lang="en">{PRODUCT_NAME}</bdi>}{m.method&&<small>{' · '+t('按“{label}”',{label:m.method.label})}</small>}</div>
      {(()=>{const src=m.role==='assistant'?artifacts.find(e=>e.artifact.sourceMessageId===m.id):null;
       if(src)return <div className="pj-msg-draft"><p>{tlist.find(x=>x.artifactId===src.artifact.id)?.source?t('已把资料《{title}》原样存为第1版（你的原稿，没有经 AI 改动）。',{title:src.artifact.title}):t('已写成当前稿《{title}》，可以直接在当前稿里修改。',{title:src.artifact.title})}</p><button className="pj-link" onClick={()=>{setActiveId(src.artifact.id);setView('draft');}}>{t('查看当前稿')}</button></div>;
       return <ResponseText text={m.role==='user'?shownAsk(m.text):m.text}/>;})()}
      {m.role==='assistant'&&<SelfReceipt task={task} message={m}/>}
      {m.role==='assistant'&&!artifacts.some(e=>e.artifact.sourceMessageId===m.id)&&<button className="pj-link" disabled={!!busy} onClick={()=>void saveAsDraft(m.id)}>{t('存为当前稿')}</button>}
     </article>)}
     {planning&&<p className="pj-muted" role="status">{tx(busy||'正在回复')}…</p>}
     {task.run?.status==='failed'&&!busy&&<p className="pj-error">{t('这次没有生成完成：{message} 你的问题和资料都还在，可以重新发送。',{message:tx(task.run.error?.message??'')})}</p>}
    </div>
    {link.stale&&<p className="pj-warn" role="status">{link.missing?t('这件事关联的分身已不可用（可能已移到回收站）。'):t('分身「{name}」的设定改过，这件事还按关联时的设定。',{name:self?.name})}{gap()}{rich(link.missing?t('发送和写稿前，请先在{about}里选择本次不使用。'):t('发送和写稿前，请先在{about}里重新确认，或选择本次不使用。'),{about:<button type="button" className="pj-link" onClick={()=>openDrawer('about')}>{t('“关于我”')}</button>})}</p>}
    <form className="pj-composer" onSubmit={submit}>
     <label className="pj-sr" htmlFor="pj-input">{t('继续这件事')}</label>
     <textarea id="pj-input" rows={3} maxLength={2000} value={text} onChange={e=>setText(e.target.value)} placeholder={t('补充情况、提出修改，或告诉我下一步想做什么。')} onKeyDown={e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey))submit();}}/>
     <div className="pj-composer-bar">
      {text.trim()&&<span className="pj-mode">{effective==='fix'?t('找出当前稿最该改的一处（只给一处，先给你看）'):effective==='update'?(isExpressionEdit(text)?t('只改表达，不改事实（先给你看改动）'):looksLikeRemark(text)?t('回到相关稿子处理这条反馈（先给你看改动）'):looksLikeRevise(text)?(tgt?.kind==='review'&&tgt?.derivedFrom?t('按要求修订《{title}》（论证检查本身不改，先给你看改动）',{title:envOf(tgt.derivedFrom.artifactId)?.artifact.title??t('原稿')}):t('按要求修订当前稿（先给你看改动）')):t('按这条新情况修订当前稿（先给你看改动）')):effective==='derive'?t('根据《{title}》当前版本另写一份',{title:current?.artifact.title}):effective==='draft'?(current?t('另写一份新的稿子'):t('写成一份初稿')):t('先讨论，不改动当前稿')}
       {' · '}{effective!=='chat'&&<button type="button" className="pj-link" onClick={()=>setMode('chat')}>{t('只讨论')}</button>}
       {effective!=='update'&&current&&fromNavigator&&<button type="button" className="pj-link" onClick={()=>setMode('update')}>{t('用它修订当前稿')}</button>}
       {effective!=='draft'&&!current&&<button type="button" className="pj-link" onClick={()=>setMode('draft')}>{t('写成初稿')}</button>}
       {effective!=='derive'&&current&&fromNavigator&&<button type="button" className="pj-link" onClick={()=>setMode('derive')}>{t('据此另写一份')}</button>}</span>}
      {effective==='derive'&&text.trim()&&<label className="pj-derive-guide">{t('这次用的指导')}{' '}<select value={deriveMethod||task.method?.methodId||''} onChange={e=>setDeriveMethod(e.target.value)}><option value="">{t('不使用')}</option>{methods.map(m=><option key={m.methodId} value={m.methodId}>{m.name} · {m.pack}</option>)}</select></label>}
      <button className="pj-btn primary" disabled={!text.trim()||planning||blocked}>{effective==='fix'?t('找出这一处'):effective==='update'?t('查看修订'):effective==='derive'?t('另写一份'):effective==='draft'?t('写初稿'):t('发送')}</button>
     </div>
     {blocked&&<p className="pj-muted">{t('有未保存的方法或资料选择，先在抽屉里处理。')}</p>}
    </form>
   </section>
   <section className="pj-draft-pane" aria-label={t('当前稿')}>
    {proposal&&current&&proposal.proposal.artifactId===current.artifact.id&&<RevisionReview world={world} task={task} feedback={proposal} current={current.artifact.revisions.at(-1).content} request={request} onDone={async(r,msg)=>{await accept(r);await loadArtifacts();setInfo(msg);onChanged();}} onError={setError}/>}
    {current&&fromNavigator&&!proposal&&<FixFinder task={task} artifact={current.artifact} readOnly={!!current.readOnly} disabled={planning} onFind={()=>guard([current.artifact.id],'找出最该改的一处',()=>void findFix(current.artifact.id))} onAdopt={(d,v)=>void decideFix(d,'adopt',v)} onDismiss={d=>void decideFix(d,'dismiss')}/>}
    {artifacts.length>1&&<div className="pj-related" role="tablist" aria-label={t('这件事的成果')}>{[...tlist.map(x=>envOf(x.artifactId)).filter(Boolean),...artifacts.filter(e=>!tlist.some(x=>x.artifactId===e.artifact.id))].map((e:any)=>{const tg=tlist.find(x=>x.artifactId===e.artifact.id),up=upstreamOf(tg);return <button key={e.artifact.id} role="tab" aria-selected={e.artifact.id===current?.artifact.id} data-stale={up?.stale?'yes':undefined} onClick={()=>setActiveId(e.artifact.id)}><b>{e.artifact.title}</b><small>{up?(up.stale?(up.same&&!up.undone?t('请核对（正文与第{n}版相同）',{n:up.fromN}):t('⚠ 需要更新（依据第{n}版）',{n:up.fromN})):t('依据《{title}》第{n}版',{title:up.title,n:up.toN})):tg?.main?t('主稿 · 第{n}版',{n:e.artifact.revisions.length}):t('第{n}版',{n:e.artifact.revisions.length})}</small></button>;})}</div>}
    {current?.selfUse?.writers?.length>0&&<DraftWriters use={current.selfUse}/>}
    {current?<PojuDraft key={current.artifact.id} world={world} task={task} envelope={current} target={tgt} methodLabel={tgt?.methodLabel} upstream={upstreamOf(tgt)} capacity={tgt?.main?capacity:null} kept={fromNavigator?keptConflicts(task,current):[]} request={request} onSaved={async()=>{await loadArtifacts();onChanged();}} onInfo={setInfo} onError={setError} onCompose={t=>{setText(t);setMode('update');setView('chat');setTimeout(()=>document.getElementById('pj-input')?.focus(),0);}} onUpdateFromUpstream={()=>{const up=upstreamOf(tgt);if(up)void updateFromUpstream(tgt,up);}} onCheck={()=>void checkRelated(tgt)} onUnlink={()=>void unlinkRelated(tgt)} onOpen={id=>setActiveId(id)} locked={planning||!!proposal}/>
     :<div className="pj-draft-empty"><h2>{t('还没有当前稿')}</h2><p>{t('可以一直讨论；需要成稿时，点下面或在输入里说“写成……”。')}</p><button className="pj-btn" disabled={planning||blocked} onClick={()=>void writeDraft()}>{t('根据目前的讨论写一份初稿')}</button></div>}
   </section>
  </div>
  {drawer&&<div className="pj-drawer-wrap" onMouseDown={e=>{if(e.target===e.currentTarget)closeDrawer();}}><aside className="pj-drawer" role="dialog" aria-modal="true" aria-label={t(({materials:'资料',guidance:'指导',about:'关于我',versions:'版本',rules:'规则核查'} as Record<string,string>)[drawer])}>
   <header><h2>{t(({materials:'这件事的资料',guidance:'本次使用的指导',about:'关于我（个人分身）',versions:'当前稿的版本',rules:'规则核查（不调用 AI）'} as Record<string,string>)[drawer])}</h2><button className="pj-icon" onClick={closeDrawer} aria-label={t('关闭')} autoFocus>×</button></header>
   <div className="pj-drawer-body">
    {drawer==='rules'&&<RuleCheckPanel task={task} ownerKey={world.ownerKey} generation={gen} request={request} accept={accept} disabled={planning} onInfo={setInfo}/>}
    {drawer==='materials'&&<TemporaryTaskMaterials world={world} task={task} request={request} onAccept={accept} onBlockedChange={setBlocked} disabled={planning} DocumentInput={DocumentInput}/>}
    {drawer==='guidance'&&<Guidance world={world} task={task} request={request} accept={accept} setBlocked={setBlocked}/>}
    {drawer==='about'&&<About world={world} task={task} request={request} accept={accept} onError={setError} onInfo={setInfo}/>}
    {drawer==='versions'&&current&&<Versions envelope={current} task={task} world={world} request={request} onDone={async()=>{await loadArtifacts();closeDrawer();}} onError={setError}/>}
   </div>
  </aside></div>}
 </div>;
}

function Guidance({world,task,request,accept,setBlocked}:{world:StudioWorld;task:any;request:Request;accept:(v:any)=>Promise<void>;setBlocked:(b:boolean)=>void}){
 const [entries,setEntries]=useState<any[]|null>(null),[busy,setBusy]=useState(''),[msg,setMsg]=useState(''),[k,setK]=useState(0);
 const [pick,setPick]=useState<string|null>(null);const self=installSelf(world,pick,task.assignment?.selfId);
 useEffect(()=>{request('/api/capabilities/skill-library').then(v=>setEntries(v.entries??[])).catch(()=>setEntries([]));},[request,k]);
 const install=async(e:any)=>{if(!self)return;setBusy(e.id);setMsg('');try{await installPlatform(world,request,e,self.id);setMsg(fill('已把“{name}”加入“{self}”的方法库，下面可以选用。',{name:e.name,self:self.name}));setK(x=>x+1);}catch(err:any){setMsg(err.message);}finally{setBusy('');}};
 return <div className="pj-guidance">
  <p className="pj-muted">{t('指导＝一份写明步骤、适用条件和限制的方法。它只影响这件事；可以随时换掉或不用。')}</p>
  <TaskMethodPicker key={k} ownerKey={world.ownerKey} generation={world.generation} task={task} request={request as any} onAccept={accept} onBlockedChange={setBlocked}/>
  <h3>{t('平台方法（免费）')}</h3><p className="pj-muted">{t('由平台编写，不是真人专家；需要先加入你的方法库。')}</p>
   <SelfPicker world={world} value={self?.id??null} onChange={setPick} disabled={!!busy}/>
  {!self&&<p className="pj-muted">{rich(t('加入平台方法需要先有一个个人分身，{link}。'),{link:<a className="pj-link" href="#/me">{t('在“关于我”里建一个')}</a>})}</p>}
  {entries===null?<p className="pj-muted">{t('正在载入…')}</p>:<ul className="pj-list">{entries.map(e=><li key={e.id}><div><strong>{e.name}</strong><span>{e.description}</span><small>{joinList((e.methods??[]).map((m:any)=>m.name))}</small></div>{self&&<button className="pj-btn" disabled={!!busy} onClick={()=>void install(e)}>{busy===e.id?t('正在加入…'):t('加入方法库')}</button>}</li>)}</ul>}
  {msg&&<p className="pj-info" role="status">{tx(msg)}</p>}
 </div>;
}

/** "最该改的一处": the open suggestion with an editable replacement, or what happened last time. */
const names=(ws:any[])=>ws.map((w:any)=>'「'+w.name+'」').join('');
const matsOf=(ws:any[])=>[...new Set(ws.flatMap((w:any)=>w.materials.map((x:any)=>'《'+x.title+'》')))] as string[];
/** Who a draft was written with (2026-11-08). Viewing never calls the AI. */
function DraftWriters({use}:{use:any}){const m=matsOf(use.writers);return <p className="pj-provenance">{m.length?t('这份稿参考{selves}写的（用到资料{materials}）。',{selves:names(use.writers),materials:m.join('')}):t('这份稿参考{selves}写的。',{selves:names(use.writers)})}{use.needs.length?gap()+t('现在关联的不是{selves}：查看不会调用 AI；交给 AI 修订或检查前，会先问你一次。',{selves:names(use.needs)}):''}</p>;}
/** The owner confirms, once per draft, that a draft written with another self may go to the AI (text only). */
function OldDraftConsent({world,task,consent,disabled,onCancel,onConfirm,onReattach}:{world:StudioWorld;task:any;consent:{items:any[];action:string};disabled:boolean;onCancel:()=>void;onConfirm:()=>void;onReattach:(selfId:string,materialId:string,title:string)=>void}){
 const mats=consent.items.flatMap((e:any)=>e.selfUse.needs.flatMap((w:any)=>w.materials.map((x:any)=>({...x,selfId:w.selfId})))).filter((x:any,i:number,a:any[])=>a.findIndex(y=>y.id===x.id)===i);
 const live=mats.filter((x:any)=>world.materials.some(m=>m.id===x.id&&m.selfId===x.selfId&&!m.deletion));
 const copyOf=(id:string)=>(task.materials??[]).find((m:any)=>m.copiedFrom?.materialId===id);
 return <section className="pj-consent" role="alertdialog" aria-labelledby="pj-consent-h">
  <h3 id="pj-consent-h">{t('先确认：这份稿是参考其他分身写的')}</h3>
  {consent.items.map((e:any)=>{const m=matsOf(e.selfUse.needs);return <p key={e.artifact.id}>{m.length?t('《{title}》是参考{selves}写的，里面可能带有该分身里的目标和资料{materials}的内容。',{title:e.artifact.title,selves:names(e.selfUse.needs),materials:m.join('')}):t('《{title}》是参考{selves}写的，里面可能带有该分身里的目标的内容。',{title:e.artifact.title,selves:names(e.selfUse.needs)})}{gap()}{t('{action}会把这份稿的正文交给 AI；不会附上原始资料，也不会带上用{selves}时的对话。',{action:t(consent.action),selves:names(e.selfUse.needs)})}</p>;})}
  <p className="pj-muted">{t('每份稿只需确认一次，记在这份稿上。也可以先在当前稿里手动删去相关段落，或在“关于我”里改回原来的分身。')}</p>
  {live.map((x:any)=>{const c=copyOf(x.id);return c?<p key={x.id} className="pj-muted">{c.selected?t('《{title}》已作为副本附加在这件事里（已选中，会发送）。',{title:x.title}):t('《{title}》已作为副本附加在这件事里（未选中，不会发送）。',{title:x.title})}</p>:<p key={x.id}>{rich(t('需要 AI 参考原始资料时，可以{action}（作为副本，只在选中时发送）。'),{action:<button type="button" className="pj-link" disabled={disabled} onClick={()=>onReattach(x.selfId,x.id,x.title)}>{t('把《{title}》重新附加到这件事',{title:x.title})}</button>})}</p>;})}
  <div className="pj-consent-actions"><button className="pj-btn primary" disabled={disabled} onClick={onConfirm}>{t('确认，交给 AI')}</button><button className="pj-btn" disabled={disabled} onClick={onCancel}>{t('先不发送')}</button></div>
 </section>;
}
function FixFinder({task,artifact,readOnly,disabled,onFind,onAdopt,onDismiss}:{task:any;artifact:any;readOnly:boolean;disabled:boolean;onFind:()=>void;onAdopt:(d:any,text:string)=>void;onDismiss:(d:any)=>void}){
 const ds=(task.navigator?.diagnoses??[]).filter((d:any)=>d.artifactId===artifact.id),open=ds.find((d:any)=>d.status==='open'),last=ds.at(-1);
 const [text,setText]=useState<string>(open?.replacement??'');useEffect(()=>{setText(open?.replacement??'');},[open?.id,open?.replacement]);
 const n=(rid?:string)=>artifact.revisions.findIndex((r:any)=>r.id===rid)+1;
 if(readOnly)return null;
 const optional=open?.tier==='optional';
 if(open)return <section className={optional?'pj-fix pj-fix-optional':'pj-fix'} aria-label={optional?t('可选改进'):t('最值得先改的一处')}>
  {optional&&<p className="pj-fix-none"><b>{t('没有必须先改的问题。')}</b>{gap()+t('下面是一条可选改进，不影响这份稿能否成立；不处理也可以。')}</p>}
  <header><strong>{optional?t('可选改进'):t('最值得先改的一处')}</strong><small>{t('检查的是第{n}版',{n:n(open.revisionId)})}{open.methodLabel?' · '+t('按“{label}”',{label:open.methodLabel}):''}</small></header>
  <p className="pj-fix-quote"><small>{t('原段（第{n}段）',{n:open.paragraph})}</small><mark>{open.quote}</mark></p>
  <p><b>{t('问题：')}</b>{tx(open.problem)}</p>{open.why&&<p><b>{optional?t('为什么值得改：'):t('为什么先改它：')}</b>{open.why}</p>}{open.suggestion&&<p><b>{t('怎么改：')}</b>{open.suggestion}</p>}
  <label className="pj-fix-edit"><span>{t('改成（可以直接修改；“【待补：…】”处需要你补上事实）')}</span><textarea rows={3} maxLength={600} value={text} onChange={e=>setText(e.target.value)}/></label>
  <p className="pj-muted">{t('只替换上面这一句，其他内容不变。采纳后保存为新版本，原稿仍在“版本”里；也可以不采纳，直接在当前稿里自己改。')}</p>
  <div className="pj-row"><button className="pj-btn primary" disabled={disabled||!text.trim()} onClick={()=>onAdopt(open,text.trim())}>{t('采纳这一处')}</button><button className="pj-btn" disabled={disabled} onClick={()=>onDismiss(open)}>{optional?t('不用改'):t('先不处理')}</button></div>
 </section>;
 return <section className="pj-fix pj-fix-idle" aria-label={t('最该改的一处')}>
  {last?.status==='none'&&<p>{t('检查过第{n}版：没有必须先改的问题，也没有可选改进。',{n:n(last.revisionId)})}{last.noIssue?gap()+tx(last.noIssue):last.noIssue}</p>}
  {last?.status==='adopted'&&<p>{t(last.tier==='optional'?(last.editedByOwner?'已采纳第{p}段的可选改进，保存为第{n}版（用的是你改过的文字）。原稿在“版本”里。':'已采纳第{p}段的可选改进，保存为第{n}版。原稿在“版本”里。'):(last.editedByOwner?'已采纳第{p}段的修改，保存为第{n}版（用的是你改过的文字）。原稿在“版本”里。':'已采纳第{p}段的修改，保存为第{n}版。原稿在“版本”里。'),{p:last.paragraph,n:n(last.adoptedRevisionId)})}</p>}
  {last?.status==='dismissed'&&<p className="pj-muted">{last.tier==='optional'?t('上次找到的可选改进你选了不用改，稿件没有改动。'):t('上次找到的一处你选了先不处理，稿件没有改动。')}</p>}
  <button className="pj-btn" disabled={disabled} onClick={onFind}>{last?t('再找一处最该改的'):t('找出最该改的一处')}</button>
 </section>;
}

function Versions({envelope,task,world,request,onDone,onError}:{envelope:any;task:any;world:StudioWorld;request:Request;onDone:()=>Promise<void>;onError:(s:string)=>void}){
 const a=envelope.artifact,[busy,setBusy]=useState(false);
 const isSource=[task.navigator?.deliverable,...(task.navigator?.related??[])].some((x:any)=>x?.artifactId===a.id&&x?.source);
 const label=(r:any)=>r.editor==='original'&&isSource?t('你的原稿（资料原文）'):(x=>x?t(x):r.editor)(({original:'AI 初稿',owner:'你的修改',ai:'采用AI改写',outline:'提纲',section:'分节生成',feedback:'按新情况修订'} as Record<string,string>)[r.editor]);
 const restore=async(r:any)=>{setBusy(true);try{await request(`/api/temporary-tasks/${task.id}/artifacts/${a.id}/restore`,{generation:world.generation,operationId:opId(),baseRevisionId:a.currentRevisionId,revisionId:r.id});await onDone();}catch(e:any){onError(e.message);}finally{setBusy(false);}};
 return <ol className="pj-versions">{[...a.revisions].reverse().map((r:any)=>{const n=a.revisions.indexOf(r)+1;return <li key={r.id}><div><strong>{t('第{n}版 · {label}',{n,label:label(r)})}{r.restoredFromRevisionId?t('（恢复）'):''}</strong><small>{new Date(r.createdAt).toLocaleString(locale())}{a.confirmed?.revisionId===r.id?' · '+t('你确认过这一版'):''}{r.id===a.currentRevisionId?' · '+t('当前'):''}</small><p>{r.content.slice(0,120)}…</p></div>{r.id!==a.currentRevisionId&&!envelope.readOnly&&<button className="pj-btn" disabled={busy} onClick={()=>void restore(r)}>{t('恢复成当前稿')}</button>}</li>;})}</ol>;
}

function RevisionReview({world,task,feedback,current,request,onDone,onError}:{world:StudioWorld;task:any;feedback:any;current:string;request:Request;onDone:(r:any,msg:string)=>Promise<void>;onError:(s:string)=>void}){
 const p=feedback.proposal,revise=p.sections.filter((s:any)=>s.action!=='keep');
 type Pick={choice:'proposed'|'original'|'remove'|'custom';text?:string};
 const [keep,setKeep]=useState<Record<string,boolean>>({}),[merge,setMerge]=useState<Record<string,boolean>>({}),[picks,setPicks]=useState<Record<string,Pick>>({}),[busy,setBusy]=useState(false);
 const k=(ref:string,line:string)=>ref+'|'+line;
 // The sections of the deliverable this proposal is about (the main draft or a related one).
 const secs=[task.navigator?.deliverable,...(task.navigator?.related??[])].find((x:any)=>x?.artifactId===p.artifactId)?.sections??[],ranges=sectionRanges(secs.map((x:any)=>x.title),current);
 const touched=new Set<string>(revise.filter((s:any)=>{const i=secs.findIndex((x:any)=>x.ref===s.ref);return !ranges||i<0||ranges[i].body!==s.before;}).map((s:any)=>s.ref));
 useEffect(()=>{if(touched.size)setKeep(v=>{const n={...v};for(const r of touched)if(n[r]===undefined)n[r]=true;return n;});
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[touched.size]);
 const missing=(s:any)=>(s.ownerLines??[]).filter((l:string)=>!(s.after??'').includes(l));
 const undecided=revise.filter((s:any)=>s.action==='blocked'&&merge[s.ref]).flatMap((s:any)=>missing(s).filter((l:string)=>{const v=picks[k(s.ref,l)];return !v||v.choice==='custom'&&!v.text?.trim();}));
 const choicesFor=(s:any)=>missing(s).map((line:string)=>({ref:s.ref,line,...picks[k(s.ref,line)]})).filter((c:any)=>c.choice).map((c:any)=>c.choice==='custom'?{ref:c.ref,line:c.line,choice:'custom',text:c.text.trim()}:{ref:c.ref,line:c.line,choice:c.choice});
 const decide=async(apply:boolean)=>{setBusy(true);try{const base=`/api/temporary-tasks/${task.id}/navigator/feedback/${feedback.id}`;const body:any={generation:world.generation,operationId:opId(),baseVersion:task.version};
  if(apply){body.exclude={items:[],paths:[],sections:revise.filter((s:any)=>keep[s.ref]).map((s:any)=>s.ref)};const m=revise.filter((s:any)=>s.action==='blocked'&&merge[s.ref]);if(m.length){body.merge=m.map((s:any)=>s.ref);const ch=m.flatMap(choicesFor);if(ch.length)body.ownerChoices=ch;}}
  const r=await request(base+(apply?'/apply':'/decline'),body);const n=revise.filter((s:any)=>!keep[s.ref]&&(s.action==='revise'||merge[s.ref])).length;
  await onDone(r,apply?fill('已更新 {n} 处，其他部分保留。可以“撤销上一步”。',{n}):'没有采用这次修订，当前稿不变。');}catch(e:any){onError(e.message);}finally{setBusy(false);}};
 return <section className="pj-review" aria-label={t('修订建议')}><header><strong>{t('根据“{text}”的修订建议',{text:feedback.text.slice(0,40)})}</strong>{feedback.routedFrom&&<p className="pj-route">↩ {tx(feedback.routedFrom.reason)}</p>}{p.diagnosis&&<p className="pj-diag">{t('判断：')}<b>{t(DIAGNOSIS_LABELS[p.diagnosis as keyof typeof DIAGNOSIS_LABELS])}</b>{p.diagnosis==='evidence'?t('——不会替你编证据，缺依据的说法改为待核。'):p.diagnosis==='expression'?t('——只改说法，不改事实。'):p.diagnosis==='understanding'?t('——事实不改，先弄清楚相关内容。'):''}</p>}<p>{tx(p.explanation)}</p></header>
  {revise.map((s:any)=>{const blocked=s.action==='blocked',lost=missing(s),preview=blocked&&merge[s.ref]&&s.after?placeOwnerLines(s.after,s.ownerLines,s.ownerEdits??[],choicesFor(s)):null;
   return <article key={s.ref} className="pj-change"><h3>{s.title}{s.newTitle&&<> → {s.newTitle}</>}{blocked&&<em>{' · '+(s.factIssues?.length&&!lost.length?t('改动了事实'):t('涉及你写的句子'))}</em>}</h3>{s.newTitle&&<p className="pj-muted">{t('标题也会改为“{title}”。',{title:s.newTitle})}</p>}<p className="pj-muted">{tx(s.reason)}</p>
   {s.factKept?.length>0&&<p className="pj-muted" role="note">{t('只改表达时不改事实，所以这几行按你的原句处理：{lines}。',{lines:joinList(s.factKept.map((x:string)=>tx(x)),'；')})}</p>}
   {s.factIssues?.length>0&&<p className="pj-warn" role="note">{t('这一节的改写改动了事实：{issues}。默认不采用；确认这些变化没问题时再勾选采用。',{issues:joinList(s.factIssues.map((x:string)=>tx(x)),'；')})}</p>}
   {touched.has(s.ref)&&<p className="pj-warn">{t('你在这份建议之后改过这一节，所以默认保留你的版本，建议不会覆盖它。')}</p>}
   <div className="pj-diff"><div><small>{t('原文')}</small><pre>{s.before}</pre></div><div className="after"><small>{preview!==null?t('采用后（按你下面的选择）'):t('修订后')}</small><pre>{preview??s.after??t('（需要你决定）')}</pre></div></div>
   {!blocked&&s.ownerLines?.length>0&&<p className="pj-muted">{t('你写的句子原样保留：{lines}',{lines:joinList(s.ownerLines.map((l:string)=>`“${l}”`))})}</p>}
   {blocked&&!touched.has(s.ref)?<><label className="pj-check"><input type="checkbox" checked={!!merge[s.ref]} onChange={e=>setMerge(v=>({...v,[s.ref]:e.target.checked}))}/>{lost.length?t('采用这一节的修订（你写的句子逐句由你决定）'):t('仍采用这一节的修订（这些事实变化由你确认）')}</label>
    {merge[s.ref]&&lost.map((line:string)=>{const ed=(s.ownerEdits??[]).find((e:any)=>e.line===line),pk=picks[k(s.ref,line)],gap=numberConflict(line,feedback.text),name=`pj-own-${s.ref}-${lost.indexOf(line)}`;const set=(v:Pick)=>setPicks(x=>({...x,[k(s.ref,line)]:v}));
     return <fieldset key={line} className="pj-own"><legend>{t('你写的：“{line}”',{line})}</legend>{gap&&<p className="pj-warn">{gap}</p>}{ed?.proposed&&scalesFixed(line,ed.proposed)&&<p className="pj-warn">{t('建议把你固定的安排也改小了（{change}）。固定安排默认不按比例缩小，确认要改再选它。',{change:scalesFixed(line,ed.proposed)})}</p>}
      {ed?.proposed&&<label className="pj-check"><input type="radio" name={name} checked={pk?.choice==='proposed'} onChange={()=>set({choice:'proposed'})}/>{t('改成建议的写法：“{text}”',{text:ed.proposed})}</label>}
      <label className="pj-check"><input type="radio" name={name} checked={pk?.choice==='original'} onChange={()=>set({choice:'original'})}/>{t('保留我原来的句子')}{ed?.proposed?t('（放在原位置，替换建议的那句）'):''}{gap?t('——矛盾会继续可见'):''}</label>
      <label className="pj-check"><input type="radio" name={name} checked={pk?.choice==='remove'} onChange={()=>set({choice:'remove'})}/>{t('删掉这句')}</label>
      <label className="pj-check"><input type="radio" name={name} checked={pk?.choice==='custom'} onChange={()=>set({choice:'custom',text:pk?.text??line})}/>{t('我自己改：')}</label>
      {pk?.choice==='custom'&&<input className="pj-own-input" aria-label={t('我自己改成')} value={pk.text??''} maxLength={400} onChange={e=>set({choice:'custom',text:e.target.value})}/>}
     </fieldset>;})}</>
    :blocked?<p className="pj-muted">{t('这一节保留你的版本。')}</p>:<label className="pj-check"><input type="checkbox" checked={!!keep[s.ref]} disabled={touched.has(s.ref)} onChange={e=>setKeep(v=>({...v,[s.ref]:e.target.checked}))}/>{t('这一节保留原文')}</label>}
  </article>;})}
  {!!p.ownerConflicts?.length&&<div className="pj-conflicts"><strong>{t('与新情况可能不一致、由你写的句子（没有自动改）')}</strong><ul>{p.ownerConflicts.map((c:any,i:number)=><li key={i}>“{c.line}”——{tx(c.reason)}</li>)}</ul><p className="pj-muted">{t('可以直接在当前稿里改；不改也行，矛盾保持可见。')}</p></div>}
  {!!p.kept?.length&&<p className="pj-muted">{t('保持不变：{items}',{items:joinList(p.kept.map((x:string)=>tx(x)),'；')})}</p>}
  {undecided.length>0&&<p className="pj-muted" role="status">{t('还有 {n} 句你写的句子没选怎么处理。',{n:undecided.length})}</p>}
  <div className="pj-review-actions"><button className="pj-btn primary" disabled={busy||undecided.length>0} onClick={()=>void decide(true)}>{t('采用所选修改')}</button><button className="pj-btn" disabled={busy} onClick={()=>void decide(false)}>{t('不采用')}</button></div>
 </section>;
}

/** Which self content a reply was written with (recorded on the request); a reply made with another self is no longer sent. */
function SelfReceipt({task,message}:{task:any;message:any}){const ask=task.messages.find((x:any)=>x.runId===message.runId&&x.role==='user'),r=ask?.selfContext;if(!r)return null;const other=r.selfId!==task.assignment?.selfId;
 return <p className="pj-self-receipt" data-other={other?'yes':undefined}>{t('参考了分身「{name}」：',{name:r.name})}{r.goals.length?t('你确认的目标和条件 {n} 条',{n:r.goals.length}):t('没有目标')}{r.materials.length?' · '+t('资料')+gap()+r.materials.map((x:any)=>`《${x.title}》`).join(''):''}{r.method?' · '+t('方法“{name}”',{name:r.method}):''}{other?t('。这条是用之前关联的分身写的，之后不再交给 AI。'):''}</p>;}

/** A number in the owner's sentence that the new information changed, e.g. 10小时 vs 5小时. */
function numberConflict(line:string,update:string){const unit=/(\d+(?:\.\d+)?)\s*(个)?(小时|分钟|天|周|个月|月|年|万|元|日元|字|页|次)/g;const news=[...update.matchAll(unit)];for(const m of line.matchAll(unit)){const n=news.find(x=>x[3]===m[3]&&x[1]!==m[1]);if(n)return t('这一句仍按{was}，与你刚才说的{now}不同。',{was:m[1]+m[3],now:n[1]+n[3]});}return '';}

/** Owner sentences the owner chose to keep although a revision proposed new wording: shown, not hidden. */
function keptConflicts(task:any,current:any){const text=current?.artifact?.revisions?.at(-1)?.content??'';const out:{line:string;because:string}[]=[];for(const f of task.navigator?.feedback??[]){if(f.status!=='applied')continue;for(const c of f.ownerChoices??[]){if(c.choice!=='original'||!text.includes(c.line))continue;const sec=f.proposal?.sections?.find((x:any)=>x.ref===c.ref),ed=sec?.ownerEdits?.find((e:any)=>e.line===c.line);if(ed?.proposed)out.push({line:c.line,because:f.text});}}return out.slice(-5);}

/** A suggestion that changes the number in an owner's fixed commitment, e.g. "周末固定留4小时" → "2小时". */
function scalesFixed(line:string,proposed:string){const fx=fixedCommitments([line]);const ch=changedCommitments(fx,proposed);return ch.length?`${ch[0].fixed.phrase} → ${ch[0].found}`:'';}

/** One short line: what is being worked on, what waits for the owner, what is out of date. Each item opens its object. */
function StatusLine({task,busy,tlist,envOf,upstreamOf,proposal,onPick}:{task:any;busy:string;tlist:any[];envOf:(id:string)=>any;upstreamOf:(t:any)=>Upstream|null;proposal:any;onPick:(id:string)=>void}){
 const items:{key:string;text:string;tone:string;id?:string}[]=[];
 if(busy)items.push({key:'busy',text:tx(busy)+'…',tone:'busy'});
 if(proposal){const e=envOf(proposal.proposal.artifactId);items.push({key:'p',text:e?t('有修订等你查看（《{title}》）',{title:e.artifact.title}):t('有修订等你查看'),tone:'act',id:proposal.proposal.artifactId});}
 for(const tg of tlist){const e=envOf(tg.artifactId);if(!e)continue;const up=upstreamOf(tg);if(up?.stale)items.push({key:'s'+tg.artifactId,text:up.same&&!up.undone?t('《{title}》请核对后沿用',{title:e.artifact.title}):t('《{title}》需要更新',{title:e.artifact.title}),tone:up.same&&!up.undone?'act':'warn',id:tg.artifactId});}
 for(const tg of tlist){const e=envOf(tg.artifactId);if(!e)continue;const a=e.artifact,n=a.revisions.length,pend=(tg.judgements??[]).filter((j:any)=>!j.quote).length;
  items.push({key:'d'+tg.artifactId,text:t('《{title}》第{n}版',{title:a.title,n})+' · '+(a.confirmed?.revisionId===a.currentRevisionId?t('✓ 已确认'):t('已保存，未确认'))+(pend?' · '+t('{n} 条依据待核',{n:pend}):''),tone:a.confirmed?.revisionId===a.currentRevisionId?'done':'plain',id:tg.artifactId});}
 if(!items.length)return null;
 return <nav className="pj-status" aria-label={t('当前状态')}>{items.slice(0,4).map(x=>x.id?<button key={x.key} className="pj-status-item" data-tone={x.tone} onClick={()=>onPick(x.id!)}>{x.text}</button>:<span key={x.key} className="pj-status-item" data-tone={x.tone} role="status">{x.text}</span>)}</nav>;
}
