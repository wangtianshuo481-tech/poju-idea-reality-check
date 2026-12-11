// 分身指导 (2026-11-12 续九): the old 分身 (who helps) merged with 行动指导 (what to do today). A 分身 is one helper the
// person sets up for one part of their learning or work: a function (study partner, writing coach, job preparation,
// review and habits, reading, or the person's own label), the materials it may use (explicit consent on its own
// matter), the plans it leads (each with a pinned method version, AI steps or the person's own steps — the 行动指导 plan
// engine, feedback and permissions unchanged), and one daily in-site reminder that names today's step when it fires.
// Nothing here acts on its own: a 分身 never starts a plan, grants a tool or reads a material the person did not choose.
import {z} from 'zod';
import {type Ctx,type Rec,get,need,list,commit,at,uid,auditTrail,recordVersionGuard} from './db';
import {withGrant} from './grants';
import {addRoutes,parse} from './api';
import {caseContext,link,unlink,textMaterialParts} from './cases';
import {ownerMeta,list as legacyList} from '../store';
import type {Self as LegacySelf,Material as LegacyMaterial,Memory as LegacyMemory} from '../../world-types';
import type {SelfWorkspace} from '../../studio-types';
import {activePlanOf,reminderView} from './reminders';
import {isTimeZone,nextRun} from '../../unified/reminder-rules';
import {uFail} from '../../unified/errors';
import {KIND,SELF_ROLES,type SelfData,type CaseData,type ConsentData,type MaterialData,type InstallData,type SkillVersionData} from '../../unified/domain';
import type {PlanX,StepX,ReminderX} from '../../unified/guide-logic';

const s=(n:number)=>z.string().trim().max(n);
const idS=z.string().regex(/^[\w-]{1,100}$/);
const hm=z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const ROLE_LABEL:Record<typeof SELF_ROLES[number],string>={study:'学习陪练',writing:'写作教练',career:'求职准备',habit:'复盘与习惯',reading:'资料研读',custom:'自定义'};
const roleText=(d:SelfData)=>d.role==='custom'?(d.roleLabel||ROLE_LABEL.custom):ROLE_LABEL[d.role];
/** A stable colour for the avatar from the name, so two 分身 are easy to tell apart. */
const hueOf=(name:string)=>{let h=0;for(const ch of name)h=(h*31+ch.codePointAt(0)!)%360;return h;};

async function reminderOf(c:Ctx,selfId:string){
 const rs=(await list<ReminderX>(c,KIND.reminder,{parentId:selfId,limit:20})).filter(r=>r.data.selfId===selfId&&r.data.state!=='unsubscribed'&&r.data.state!=='ended');
 return rs.sort((a,b)=>b.createdAt.localeCompare(a.createdAt))[0]??null;
}
async function planBrief(c:Ctx,p:Rec<PlanX>){
 const steps=await list<StepX>(c,KIND.step,{parentId:p.id,limit:200});const cur=p.data.currentStepId?steps.find(x=>x.id===p.data.currentStepId):null;
 return{id:p.id,title:p.data.title,state:p.data.state,updatedAt:p.updatedAt,counts:{total:steps.length,completed:steps.filter(x=>x.data.state==='completed').length},
  current:cur?{id:cur.id,instruction:cur.data.instruction,state:cur.data.state}:null,generation:p.data.generation?.state??'none',installIds:p.data.installIds};
}
async function skillsOf(c:Ctx,plans:Rec<PlanX>[]){
 const out:{installId:string;skillVersionId:string;title:string;version:string;state:string;planId:string}[]=[];
 for(const p of plans)for(const iid of p.data.installIds){const i=await get<InstallData>(c,KIND.install,iid);if(!i)continue;const v=await withGrant(c,await get<SkillVersionData>(c,KIND.skillVersion,i.data.skillVersionId));
  out.push({installId:i.id,skillVersionId:i.data.skillVersionId,title:v?.data.guidance.title??i.data.skillId,version:v?.data.version??'',state:v?.data.state??'missing',planId:p.id});}
 return out;
}
/** Everything the 分身 page shows. `brief` leaves out what only the detail page needs. */
async function selfView(c:Ctx,r:Rec<SelfData>,brief=false){
 const attachedTasks=(await c.db.prepare(`SELECT id,json_extract(data,'$.title') title,json_extract(data,'$.state') state FROM u_records WHERE owner=? AND kind=? AND deleted_at IS NULL AND EXISTS(SELECT 1 FROM json_each(data,'$.taskSelves') s WHERE s.value=?) ORDER BY updated_at DESC`).bind(c.owner,KIND.workspaceContext,r.id).all<any>()).results;
 const d=r.data;const ctx=await caseContext(c,d.caseId).catch(()=>null);
 const plans=(await list<PlanX>(c,KIND.plan,{caseId:d.caseId,limit:200})).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
 const active=await activePlanOf(c,r);const today=active?await planBrief(c,active):null;
 const rem=await reminderOf(c,r.id);
 const base={attachedTasks,id:r.id,version:r.version,name:d.name,role:d.role,roleLabel:d.roleLabel,roleText:roleText(d),purpose:d.purpose,hue:d.hue,state:d.state,origin:d.origin,caseId:d.caseId,
  activePlanId:active?.id??null,today,demo:r.demo,createdAt:r.createdAt,updatedAt:r.updatedAt,
  counts:{materials:ctx?.materials.length??0,plans:plans.length,openPlans:plans.filter(p=>p.data.state==='active'||p.data.state==='paused').length},
  reminder:rem?{id:rem.id,version:rem.version,state:rem.data.state,time:rem.data.rule.kind==='daily'?rem.data.rule.time:null,timezone:rem.data.timezone,nextRunAt:rem.data.nextRunAt}:null};
 if(brief)return{...base,skills:(await skillsOf(c,plans.filter(p=>p.data.state==='active'||p.data.state==='paused'))).map(x=>x.title)};
 const materials=[];for(const m of ctx?.materials??[]){const rec=await get<MaterialData>(c,KIND.material,m.id);materials.push({id:m.id,title:m.title,license:m.license,state:m.parse.state,consentId:m.consentId,grantedAt:m.grantedAt,source:rec?.data.source??null,media:rec?.data.media??null});}
 return{...base,materials,plans:await Promise.all(plans.map(p=>planBrief(c,p))),skills:await skillsOf(c,plans),
  reminder:rem?await reminderView(c,rem):null,history:await auditTrail(c,KIND.self,r.id)};
}

const createSchema=z.object({name:s(40).min(1),role:z.enum(SELF_ROLES).default('custom'),roleLabel:s(40).default(''),purpose:s(600).default(''),materialIds:z.array(idS).max(30).default([])}).strict();
/** A new 分身 with its own matter and the materials the person chose for it (each an explicit consent). */
async function createSelf(c:Ctx,body:unknown,op:any){
 const p=parse(createSchema,body,'请给分身起个名字，并选它的功能。');
 if(p.role==='custom'&&!p.roleLabel)uFail('VALIDATION_FAILED','自定义功能要写一句它是做什么的。',{fields:['roleLabel']});
 const mats:Rec<MaterialData>[]=[];for(const id of [...new Set(p.materialIds)])mats.push(await need<MaterialData>(c,KIND.material,id,'这份资料'));
 const id=uid(),caseId=uid(),stamp=at(c);
 const data:SelfData={name:p.name,role:p.role,roleLabel:p.role==='custom'?p.roleLabel:'',purpose:p.purpose,caseId,activePlanId:null,hue:hueOf(p.name),state:'active',origin:{kind:'new'}};
 const consents=mats.map(m=>({kind:KIND.consent,parentId:caseId,caseId,data:{objectKind:'material',objectId:m.id,caseId,purpose:`分身「${p.name}」使用`,grantedAt:stamp,revokedAt:null} satisfies ConsentData}));
 const r=await commit(c,{create:[{kind:KIND.case,id:caseId,caseId,state:'active',data:{title:`分身：${p.name}`,goal:p.purpose,status:'active',createdFrom:{kind:KIND.self,id}} satisfies CaseData},
   {kind:KIND.self,id,caseId,state:'active',data},...consents],op,
  audit:[{action:'self.create',kind:KIND.self,id,meta:{role:p.role,materials:mats.length}},...mats.map(m=>({action:'consent.grant',kind:'material',id:m.id,meta:{caseId,purpose:`分身「${p.name}」使用`}}))]},()=>({self:{id,caseId}}));
 return r.replayed?r.response:{self:{id,caseId}};
}
const patchSchema=z.object({version:z.number().int().positive(),name:s(40).min(1).optional(),role:z.enum(SELF_ROLES).optional(),roleLabel:s(40).optional(),purpose:s(600).optional(),
 state:z.enum(['active','paused','archived']).optional(),activePlanId:idS.nullable().optional()}).strict();
async function patchSelf(c:Ctx,id:string,body:unknown){
 const p=parse(patchSchema,body);const r=await need<SelfData>(c,KIND.self,id,'这个分身');
 if(r.version!==p.version)uFail('VERSION_CONFLICT','这个分身已经有新的变化，请刷新后再改；你的输入还在。');
 if(r.data.state==='archived'&&p.state!=='active')uFail('STATE_CONFLICT','这个分身已经归档；先恢复它，才能修改。');
 if(p.activePlanId){const plan=await need<PlanX>(c,KIND.plan,p.activePlanId,'这个计划');
  if(plan.data.caseId!==r.data.caseId)uFail('VALIDATION_FAILED','只能选这个分身自己的计划。');
  if(plan.data.state==='completed'||plan.data.state==='archived')uFail('STATE_CONFLICT','这个计划已经结束，不能作为当前计划。');}
 const role=p.role??r.data.role,roleLabel=role==='custom'?(p.roleLabel??r.data.roleLabel):'';
 if(role==='custom'&&!roleLabel)uFail('VALIDATION_FAILED','自定义功能要写一句它是做什么的。',{fields:['roleLabel']});
 const d:SelfData={...r.data,...(p.name?{name:p.name}:{}),role,roleLabel,...(p.purpose!==undefined?{purpose:p.purpose}:{}),...(p.state?{state:p.state}:{}),...(p.activePlanId!==undefined?{activePlanId:p.activePlanId}:{})};
 const changes:any[]=[{rec:r,data:d,state:d.state}];
 // archiving ends its daily reminder; pausing keeps it (the reminder skips while the 分身 is paused)
 const rem=d.state==='archived'?await reminderOf(c,r.id):null;
 if(rem)changes.push({rec:rem,data:{...rem.data,state:'ended',nextRunAt:null,deferred:null,endedReason:'self_archived'},state:'ended'});
 await commit(c,{change:changes,audit:[{action:p.state&&p.state!==r.data.state?`self.${p.state==='active'?'restore':p.state}`:'self.edit',kind:KIND.self,id:r.id,meta:{fields:Object.keys(p).filter(k=>k!=='version')}}]});
 return{self:await selfView(c,await need<SelfData>(c,KIND.self,id,'这个分身'))};
}
async function addMaterial(c:Ctx,id:string,body:unknown){
 const p=parse(z.object({materialId:idS}).strict(),body,'请选一份资料。');const r=await need<SelfData>(c,KIND.self,id,'这个分身');
 if(r.data.state==='archived')uFail('STATE_CONFLICT','这个分身已经归档。');
 await link(c,r.data.caseId,{objectKind:'material',objectId:p.materialId,purpose:`分身「${r.data.name}」使用`});
 return{self:await selfView(c,await need<SelfData>(c,KIND.self,id,'这个分身'))};
}
async function removeMaterial(c:Ctx,id:string,materialId:string){
 const r=await need<SelfData>(c,KIND.self,id,'这个分身');
 const k=(await list<ConsentData>(c,KIND.consent,{parentId:r.data.caseId,limit:500})).find(x=>x.data.objectId===materialId&&!x.data.revokedAt);
 if(!k)uFail('NOT_FOUND','这个分身没有在用这份资料。');
 await unlink(c,r.data.caseId,k.id);
 return{self:await selfView(c,await need<SelfData>(c,KIND.self,id,'这个分身'))};
}
const reminderSchema=z.object({time:hm,timezone:s(64).min(1),version:z.number().int().positive().nullable().optional(),reminderId:idS.nullable().optional()}).strict();
/** One daily in-site reminder per 分身: set, change the time, or turn it off. */
async function setReminder(c:Ctx,id:string,body:unknown){
 const p=parse(reminderSchema,body,'请选每天提醒的时间（例如 20:00）和时区。');
 const r=await need<SelfData>(c,KIND.self,id,'这个分身');
 if(r.data.state==='archived')uFail('STATE_CONFLICT','这个分身已经归档，不需要提醒。');
 if(!isTimeZone(p.timezone))uFail('VALIDATION_FAILED','不认识这个时区：请用 IANA 时区名，例如 Asia/Tokyo。',{fields:['timezone']});
 const old=await reminderOf(c,r.id);
 if(p.version!==undefined&&p.version!==(old?.version??null)||p.reminderId!==undefined&&p.reminderId!==(old?.id??null))
  uFail('VERSION_CONFLICT','每日提醒已经有新的变化，请核对后再改；你的输入还在。');
 // A repeated PUT with the same settings is a read, including a retry after a lost response.
 if(old?.data.state==='active'&&old.data.rule.kind==='daily'&&old.data.rule.time===p.time&&old.data.timezone===p.timezone)
  return{self:await selfView(c,r)};
 const rid=uid(),rule={kind:'daily' as const,time:p.time};
 const next=nextRun(rule,p.timezone,c.now?c.now():Date.now());
 if(next===null)uFail('VALIDATION_FAILED','按这个规则以后不会再提醒，请检查时间和时区。');
 const data:ReminderX={planId:null,stepId:null,selfId:r.id,title:`分身「${r.data.name}」：今天的学习`,channel:'in_app',timezone:p.timezone,rule,quiet:null,until:null,maxCount:null,sent:0,
  state:'active',nextRunAt:new Date(next).toISOString(),lastFiredAt:null,stopWhen:'never',endedReason:null,missedSkipped:0,deferred:null,lastResult:null};
 // Validate everything before changing the previous subscription. Replacement and its audit are one CAS transaction.
 // The absence guard also protects two first-time PUTs that both saw no subscription.
 await commit(c,{...(old?{change:[{rec:old,data:{...old.data,state:'unsubscribed',nextRunAt:null,deferred:null,endedReason:'replaced'},state:'unsubscribed'}]}:{}),
  create:[{kind:KIND.reminder,id:rid,parentId:r.id,caseId:r.data.caseId,state:'active',data}],
  guards:[recordVersionGuard(c.owner,KIND.self,r.id,r.version),...(!old?[{sql:"NOT EXISTS(SELECT 1 FROM u_records WHERE owner=? AND kind=? AND parent_id=? AND deleted_at IS NULL AND state IN ('active','paused'))",vals:[c.owner,KIND.reminder,r.id]}]:[])],
  audit:[...(old?[{action:'reminder.unsubscribe',kind:KIND.reminder,id:old.id,meta:{reason:'replaced'}}]:[]),
   {action:'reminder.subscribe',kind:KIND.reminder,id:rid,meta:{selfId:r.id,channel:'in_app',timezone:p.timezone,rule:'daily'}},{action:'reminder.subscribe',kind:KIND.self,id:r.id,meta:{rule:'daily'}}]});
 return{self:await selfView(c,await need<SelfData>(c,KIND.self,id,'这个分身'))};
}
async function clearReminder(c:Ctx,id:string,body:unknown){
 const p=parse(z.object({version:z.number().int().positive().nullable().optional(),reminderId:idS.nullable().optional()}).strict(),body??{});
 const r=await need<SelfData>(c,KIND.self,id,'这个分身');const old=await reminderOf(c,r.id);
 if(p.version!==undefined&&p.version!==(old?.version??null)||p.reminderId!==undefined&&p.reminderId!==(old?.id??null))uFail('VERSION_CONFLICT','每日提醒已经有新的变化，请核对后再关闭。');
 if(old)await commit(c,{change:[{rec:old,data:{...old.data,state:'unsubscribed',nextRunAt:null,deferred:null,endedReason:'unsubscribed'},state:'unsubscribed'}],audit:[{action:'reminder.unsubscribe',kind:KIND.reminder,id:old.id}]});
 return{self:await selfView(c,r)};
}

// ——— bringing an old 分身 over ————————————————————————————————————————————————————
// The old 分身 live in the island tables (one generation per restore). They are only read here: the copy becomes a new
// 分身 with its own matter; its attached materials become library materials (rights unknown until the person says
// otherwise) consented to that matter; its open goals go into the purpose. The old 分身 and its pages stay as they are.
const NOT_CARRIED=['对话、研究和动态记录','旧版的能力包（和方法库里的方法不是同一种东西）','旧版分身指导里的练习记录'];
async function legacyWorld(c:Ctx){
 const m=await ownerMeta(c.db as any,c.account);
 const selves=(await legacyList<LegacySelf>(c.db as any,m,'self',undefined,50)).filter(x=>!x.trashedAt);
 const ws=await legacyList<SelfWorkspace>(c.db as any,m,'workspace',undefined,100);
 const parts=async(selfId:string)=>({
  materials:(await legacyList<LegacyMaterial>(c.db as any,m,'material',selfId,200)).filter(x=>x.attached&&x.text?.trim()),
  goals:(await legacyList<LegacyMemory>(c.db as any,m,'memory',selfId,200)).filter(x=>x.active&&x.guidance?.role==='goal'&&x.guidance.state!=='done').map(x=>x.text.trim()).filter(Boolean)});
 return{selves,ws,parts};
}
async function importedMap(c:Ctx){return new Map((await list<SelfData>(c,KIND.self,{limit:500})).filter(r=>r.data.origin.kind==='legacy').map(r=>[(r.data.origin as {id:string}).id,r.id]));}
async function legacyAvailable(c:Ctx){
 if(c.demo)return{available:[],notCarried:NOT_CARRIED,demo:true};
 const w=await legacyWorld(c);const done=await importedMap(c);const available=[];
 for(const x of w.selves){const p=await w.parts(x.id);const ws=w.ws.find(y=>y.selfId===x.id);
  available.push({id:x.id,name:x.name,purpose:(ws?.purpose||x.idea||'').slice(0,300),materials:p.materials.length,goals:p.goals.slice(0,5),paused:!!x.paused,importedAs:done.get(x.id)??null});}
 return{available,notCarried:NOT_CARRIED,demo:false};
}
async function fromLegacy(c:Ctx,body:unknown,op:any){
 const p=parse(z.object({legacyId:idS}).strict(),body,'请选一个旧版分身。');
 if(c.demo)uFail('DEMO_ONLY','示例空间里没有旧版分身。');
 const already=(await importedMap(c)).get(p.legacyId);if(already)return{self:{id:already},existing:true};
 const w=await legacyWorld(c);const x=w.selves.find(y=>y.id===p.legacyId);if(!x)uFail('NOT_FOUND','没有找到这个旧版分身（可能已经放进回收站）。');
 const ws=w.ws.find(y=>y.selfId===x.id);const parts=await w.parts(x.id);
 const function_=(ws?.purpose||x.idea||'').trim();
 // open goals follow on their own lines, without a label (the purpose is the person's own text from here on)
 const purpose=[function_,...parts.goals.slice(0,5).map(g=>'• '+g)].filter(Boolean).join('\n').slice(0,600);
 const id=uid(),caseId=uid(),stamp=at(c);
 const data:SelfData={name:x.name.slice(0,40)||'旧版分身',role:'custom',roleLabel:(function_.split(/[。.\n]/)[0]||'旧版分身').slice(0,40),purpose,caseId,activePlanId:null,hue:hueOf(x.name),state:'active',origin:{kind:'legacy',id:x.id,name:x.name}};
 const create:any[]=[{kind:KIND.case,id:caseId,caseId,state:'active',data:{title:`分身：${data.name}`,goal:purpose,status:'active',createdFrom:{kind:KIND.self,id}} satisfies CaseData},{kind:KIND.self,id,caseId,state:'active',data}];
 const extra:any[]=[],auditList:any[]=[];
 for(const m of parts.materials.slice(0,30)){
  const t=await textMaterialParts(c,{title:m.title||'旧版资料',text:m.text,mime:'text/plain',license:'unknown',source:m.url?{type:'url',url:m.url,finalUrl:m.url,fetchedAt:m.createdAt,contentType:'text/plain'}:null,origin:'selves'});
  create.push(t.create,{kind:KIND.consent,parentId:caseId,caseId,data:{objectKind:'material',objectId:t.id,caseId,purpose:`分身「${data.name}」使用`,grantedAt:stamp,revokedAt:null} satisfies ConsentData});
  extra.push(...t.extra);auditList.push(t.audit);
 }
 const answer={self:{id,caseId},existing:false,materials:Math.min(parts.materials.length,30),goals:parts.goals.length,notCarried:NOT_CARRIED};
 const r=await commit(c,{create,extra,op,audit:[{action:'self.import_legacy',kind:KIND.self,id,meta:{legacyId:x.id,materials:answer.materials,goals:answer.goals}},...auditList]},()=>answer);
 return r.replayed?r.response:answer;
}

addRoutes([
 {method:'GET',path:'/selves/creation-status',handler:async(c,r)=>{
  const q=parse(z.object({key:z.string().regex(/^[\w-]{8,100}$/),requestHash:z.string().regex(/^[a-f0-9]{64}$/)}).strict(),Object.fromEntries([...r.query].filter(([k])=>k!=='space')));
  const row=await c.db.prepare('SELECT request_hash,status,response FROM u_ops WHERE owner=? AND scope=? AND key=?').bind(c.owner,'POST /selves',q.key).first<{request_hash:string;status:number;response:string}>();
  if(!row)return{state:'not_found'};
  if(row.request_hash!==q.requestHash)uFail('IDEMPOTENCY_CONFLICT','原操作与恢复记录的内容不一致，没有重发。');
  let response:unknown;try{response=JSON.parse(row.response);}catch{response=null;}
  const receipt=z.object({self:z.object({id:idS}).passthrough()}).passthrough().safeParse(response);
  if(!receipt.success||row.status<200||row.status>=300)uFail('STATE_CONFLICT','创建回执无法确认，请保留操作编号。');
  return{state:'committed',selfId:receipt.data.self.id,available:!!await get(c,KIND.self,receipt.data.self.id)};
 }},
 {method:'GET',path:'/selves/legacy',handler:c=>legacyAvailable(c)},
 {method:'POST',path:'/selves/from-legacy',idempotency:'optional',handler:(c,r)=>fromLegacy(c,r.body,r.op)},
 {method:'GET',path:'/selves',handler:async c=>{const rs=(await list<SelfData>(c,KIND.self,{limit:200})).sort((a,b)=>(a.data.state==='archived'?1:0)-(b.data.state==='archived'?1:0)||b.updatedAt.localeCompare(a.updatedAt));
  return{selves:await Promise.all(rs.map(r=>selfView(c,r,true))),roles:SELF_ROLES.map(k=>({key:k,label:ROLE_LABEL[k]})),demo:c.demo};}},
 {method:'POST',path:'/selves',idempotency:'optional',handler:(c,r)=>createSelf(c,r.body,r.op)},
 {method:'GET',path:'/selves/:id',handler:async(c,r)=>({self:await selfView(c,await need<SelfData>(c,KIND.self,r.params.id,'这个分身'))})},
 {method:'PATCH',path:'/selves/:id',handler:(c,r)=>patchSelf(c,r.params.id,r.body)},
 {method:'POST',path:'/selves/:id/materials',handler:(c,r)=>addMaterial(c,r.params.id,r.body)},
 {method:'DELETE',path:'/selves/:id/materials/:materialId',handler:(c,r)=>removeMaterial(c,r.params.id,r.params.materialId)},
 {method:'PUT',path:'/selves/:id/reminder',handler:(c,r)=>setReminder(c,r.params.id,r.body)},
 {method:'DELETE',path:'/selves/:id/reminder',handler:(c,r)=>clearReminder(c,r.params.id,r.body)},
]);
export {selfView};
