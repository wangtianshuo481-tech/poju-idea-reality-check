'use client';
import {useEffect,useRef,useState} from 'react';
import type {ComponentType} from 'react';
import type {ProfileDocument,StudioWorld} from '../lib/studio-types';
import {temporaryMaterialSchema,temporaryTaskSchema,type TemporaryTask} from '../lib/temporary-task-types';
import {provenanceTextHash,validateMaterialProvenance} from '../lib/material-provenance';
import type {PageI18n} from './poju/poju-api';
// Interface language: t()/tx() as the 破局AI shell registers them (registerPageI18n in components/poju/poju-api). This
// component is also used by the classic studio page and loaded on its own by tests, so it does not import them; there it
// shows the Chinese source.
type Vars=Record<string,string|number>;
const i18n=()=>(globalThis as {__pojuI18n?:PageI18n}).__pojuI18n;
const fillIn=(s:string,v?:Vars)=>v?s.replace(/\{(\w+)\}/g,(w,k:string)=>k in v?String(v[k]):w):s;
const t=(src:string,vars?:Vars)=>i18n()?.t(src,vars)??fillIn(src,vars);
const tx=(text:string)=>i18n()?.tx(text)??text;
/** A list: 、 in Chinese and Japanese, commas in English. */
const list=(items:string[])=>items.join(i18n()?.currentLang()==='en'?', ':'、');

type Request=(path:string,body?:unknown,method?:string)=>Promise<any>;
type Item=Omit<TemporaryTask['materials'] extends (infer U)[]|undefined?U:never,'selected'|'createdAt'>;
type Pending={generation:number;operationId:string;baseVersion:number;items:Item[]};
type Stored={expiresAt:number;documents:ProfileDocument[];pending:Pending|null};
const DAY=86400000;
const sameMetadata=(a:unknown,b:unknown)=>JSON.stringify(a??null)===JSON.stringify(b??null);
/** Status lines keep the Chinese source (filled with fillIn, also what is compared below) and are translated where shown.
 *  keep(): Chinese compared with a stored status line, not shown (the i18n check skips it). */
const keep=(s:string)=>s;

/** Task-owned text: file bytes stay on the device; no avatar material is copied. */
export function TemporaryTaskMaterials({world,task,request,onAccept,onBlockedChange,disabled,DocumentInput}:{world:StudioWorld;task:TemporaryTask;request:Request;onAccept:(task:unknown)=>Promise<void>;onBlockedChange:(blocked:boolean)=>void;disabled:boolean;DocumentInput:ComponentType<{documents:ProfileDocument[];onChange:(documents:ProfileDocument[])=>void}>}){
 const key=`studio:temporary-materials:${world.ownerKey}:${world.generation}:${task.id}`;
 const initial=useRef<Stored|undefined>(undefined);
 if(initial.current===undefined){try{const value=JSON.parse(sessionStorage.getItem(key)||'null');if(value&&!(value.expiresAt>Date.now()&&value.expiresAt<=Date.now()+DAY))sessionStorage.removeItem(key);initial.current=value&&value.expiresAt>Date.now()&&value.expiresAt<=Date.now()+DAY&&Array.isArray(value.documents)&&value.documents.length<=3?value:{expiresAt:Date.now()+DAY,documents:[],pending:null};}catch{initial.current={expiresAt:Date.now()+DAY,documents:[],pending:null};}}
 const [documents,setDocuments]=useState<ProfileDocument[]>(initial.current!.documents),[pending,setPending]=useState<Pending|null>(initial.current!.pending),[busy,setBusy]=useState(false),[status,setStatus]=useState(''),[deviceSaved,setDeviceSaved]=useState(true);
 const alive=useRef(true),root=useRef<HTMLElement>(null),lock=useRef(false),scope=useRef(`${world.ownerKey}:${world.generation}:${task.id}`),currentScope=`${world.ownerKey}:${world.generation}:${task.id}`;scope.current=currentScope;
 const current=()=>alive.current&&scope.current===currentScope;
 useEffect(()=>()=>{alive.current=false;},[]);
 const sentCount=(task.messages??[]).filter(x=>x.role==='user').length,seenSent=useRef(sentCount);
 useEffect(()=>{if(seenSent.current===sentCount)return;seenSent.current=sentCount;setStatus(old=>old.endsWith(keep('尚未发送给AI。'))?'':old);},[sentCount]);
 const persist=(docs:ProfileDocument[],operation:Pending|null)=>{try{if(!docs.length&&!operation)sessionStorage.removeItem(key);else sessionStorage.setItem(key,JSON.stringify({expiresAt:Date.now()+DAY,documents:docs,pending:operation}));setDeviceSaved(true);return true;}catch{setDeviceSaved(false);return false;}};
 useEffect(()=>{onBlockedChange(busy||!!pending||documents.length>0);},[busy,pending,documents.length,onBlockedChange]);
 const changeDocuments=(next:ProfileDocument[])=>{if(pending||busy)return;setDocuments(next);persist(next,null);};
 const verifyItem=async(item:Item)=>{const parsed=temporaryMaterialSchema.omit({selected:true,createdAt:true}).safeParse(item);if(!parsed.success||await provenanceTextHash(item.text)!==item.hash)throw Error('确认文字的格式或校验不一致，请重新选择。');if(item.provenance)await validateMaterialProvenance(item.text,item.provenance);};
 const matches=(value:TemporaryTask,items:Item[])=>items.every(item=>{const saved=value.materials?.find(x=>x.id===item.id);return saved&&saved.title===item.title&&saved.text===item.text&&saved.hash===item.hash&&sameMetadata(saved.provenance,item.provenance);});
 const checked=async(raw:unknown,items:Item[])=>{const parsed=temporaryTaskSchema.safeParse(raw);if(!parsed.success||parsed.data.id!==task.id||!matches(parsed.data,items))throw Error('保存结果与本次资料不一致，请保留文字并核对。');for(const item of items)await verifyItem(item);return parsed.data;};
 const acceptSaved=async(raw:unknown,operation:Pending)=>{const value=await checked(raw,operation.items);if(!current())return;await onAccept(value);if(!current())return;setDocuments([]);setPending(null);persist([],null);setStatus(value.materials?.some(x=>operation.items.some(item=>item.id===x.id)&&!x.selected)?'文字已保存；当前选择已变化，请重新核对。':'已保存并加入这项任务，尚未发送给AI。');};
 const save=async()=>{if(lock.current||busy||disabled||!documents.length)return;if(root.current?.querySelector('.st-upload[data-unsaved="true"]')){setStatus('还有未确认的文件文字，请先确认或取消。');return;}
  lock.current=true;setBusy(true);try{
   let operation=pending;if(!operation){const items=documents.map(d=>({id:d.id,title:d.name.trim(),text:d.text,hash:d.hash,...d.provenance?{provenance:d.provenance}:{}}));for(const item of items)await verifyItem(item);if(!current())return;if(items.length+(task.materials??[]).filter(x=>x.selected).length>4)throw Error('本次最多选择4份资料，请先取消一份。');operation={generation:world.generation,operationId:crypto.randomUUID(),baseVersion:task.version,items};if(!persist(documents,operation))throw Error('无法保存本次核对标记，文字仍在页面，尚未提交。');setPending(operation);}
   if(operation.generation!==world.generation||!operation.items.length||operation.items.length>3)throw Error('原保存范围不一致，请重新打开任务核对。');for(const item of operation.items)await verifyItem(item);
   const result=await request(`/api/temporary-tasks/${task.id}/materials`,operation,'POST');await acceptSaved(result.task,operation);
  }catch(error){if(current())setStatus(fillIn('{message} 文字保留；可先核对保存结果，不会自动发送。',{message:(error as Error).message||'保存结果尚未确认。'}));}finally{if(current()){lock.current=false;setBusy(false);}}
 };
 const check=async()=>{if(!pending||lock.current)return;lock.current=true;setBusy(true);try{const result=await request(`/api/temporary-tasks/${task.id}`);if(result.ownerKey!==world.ownerKey||result.generation!==world.generation)throw Error('账户范围已变化。');const parsed=temporaryTaskSchema.safeParse(result.task);if(!parsed.success||parsed.data.id!==task.id)throw Error('任务回执无法核对。');if(!matches(parsed.data,pending.items)){await onAccept(parsed.data);setStatus('暂未找到这批保存结果；文字仍保留。可在核对后继续同一次保存，或取消待保存批次。');return;}await acceptSaved(parsed.data,pending);}catch(error){if(current())setStatus((error as Error).message);}finally{if(current()){lock.current=false;setBusy(false);}}};
 const select=async(materialId:string,selected:boolean)=>{if(disabled||busy||pending||lock.current)return;lock.current=true;setBusy(true);const operation={generation:world.generation,operationId:crypto.randomUUID(),baseVersion:task.version,materialId,selected};try{const result=await request(`/api/temporary-tasks/${task.id}/material-selection`,operation,'POST');await onAccept(result.task);if(current())setStatus(selected?'已选择这份资料，尚未发送。':'已取消本次选择，后续请求不会带入这份资料及依赖它的旧回复。');}catch(error){if(current()){setStatus(fillIn('{message} 请核对任务中的选择；没有自动重试。',{message:(error as Error).message}));try{const latest=await request(`/api/temporary-tasks/${task.id}`);if(latest.ownerKey===world.ownerKey&&latest.generation===world.generation)await onAccept(latest.task);}catch{}}}finally{if(current()){lock.current=false;setBusy(false);}}};
 return <section ref={root} className="temporary-materials" aria-label={t('这项任务的资料')} data-unsaved={documents.length||pending?'true':undefined}>
  <h3>{t('这项任务的资料')}</h3><p>{t('文件先在设备上提取，确认后仅把所选文字存入这项任务；加入后仍需你按发送。每次最多选4份；选中的资料会用于这项任务之后的消息，直到你取消选择。')}</p>
  {(task.materials??[]).map(material=><article key={material.id} className="temporary-material"><div><strong>{material.title}</strong><small>{t(material.selected?'已选择，后续会参考 · {n}字':'未选择，不会带入 · {n}字',{n:material.text.length})}{material.provenance?' · '+t('PDF第{pages}页所选文字',{pages:list([...new Set(material.provenance.segments.map(s=>String(s.page)))])}):''}</small>{material.copiedFrom&&<CopyNote world={world} copy={material.copiedFrom}/>}</div><details><summary>{t('查看保存的文字')}</summary><p className="st-whitespace">{material.text}</p>{material.provenance&&<small>{t('原文件和图片未保存，扫描文字未读取，表格未结构化；请对照原件。')}</small>}</details><button type="button" disabled={disabled||busy||!!pending||(!material.selected&&(task.materials??[]).filter(x=>x.selected).length>=4)} onClick={()=>void select(material.id,!material.selected)}>{material.selected?t('取消选择'):t('重新选择')}</button></article>)}
  <fieldset disabled={disabled||busy||!!pending}><DocumentInput documents={documents} onChange={changeDocuments}/></fieldset>
  <div className="st-actions"><button type="button" className="st-btn primary" disabled={disabled||busy||!documents.length||!!pending} onClick={()=>void save()}>{t('保存并加入本次消息')}</button>{pending&&<><button type="button" className="st-btn" disabled={busy} onClick={()=>void check()}>{t('核对这次保存')}</button><button type="button" className="st-btn" disabled={disabled||busy} onClick={()=>void save()}>{t('继续同一次保存')}</button><button type="button" className="studio-text-btn" disabled={busy} onClick={()=>{setPending(null);persist(documents,null);setStatus('已取消本页待核对状态；请确认资料库现状后再保存。');}}>{t('停止等待，保留文字')}</button></>}</div>
  {status&&<p role="status">{tx(status)}</p>}{documents.length>0&&<small>{deviceSaved?t('确认文字在当前标签页可恢复24小时；到期后下次打开时清理。'):t('设备暂存不可用，文字仅留在当前页面。')}</small>}
 </section>;
}

/** A self's material the owner re-attached to this task (2026-11-08): a copy, sent only while selected. */
function CopyNote({world,copy}:{world:StudioWorld;copy:NonNullable<NonNullable<TemporaryTask['materials']>[number]['copiedFrom']>}){
 const o=world.materials.find(m=>m.id===copy.materialId&&m.selfId===copy.selfId),gone=!o||!!o.deletion,changed=!gone&&o!.version!==copy.materialVersion;
 return <small className="temporary-material-copy">{t('来自分身「{self}」的《{title}》，是你重新附加的副本：只在选中时发送；之后在「{self}」里修改或删除原件，不会同步到这里。',{self:copy.selfName,title:copy.title})}{gone?' '+t('原件已不在该分身里；这份副本仍在这件事里，是否继续使用由你决定。'):changed?' '+t('原件之后改过，这里仍是附加时的文字。'):''}</small>;
}
