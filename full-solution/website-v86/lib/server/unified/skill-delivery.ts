// Author workbench. Actual deterministic learner rules, explicit human interpretation, immutable input snapshots.
import {z} from 'zod';
import {addRoutes,parse} from './api';
import {at,commit,get,list,need,recordVersionGuard,sha256,uid,type Ctx,type Rec,type Plan} from './db';
import {KIND,type SkillData,type SkillVersionData} from '../../unified/domain';
import {draftSchema,provenanceAll,semverCmp} from '../../unified/skill-draft';
import {guidanceSchema,canonical} from '../../unified/skill-schema';
import {publicationProjection} from '../../unified/skill-release';
import {DELIVERY_SCENARIOS,deliveryCaseSchema,deliveryTrialSchema,deliveryFeedbackSchema,executeDeliveryCase,type DeliveryTrial} from '../../unified/skill-delivery';
import {PLATFORM_METHOD_SOURCE,PLATFORM_METHOD_TITLE,platformMethodGuidance,platformMethodCases} from '../../unified/platform-method-pack';
import {readTeachingSource} from './teaching-plan';
import {publicationSourceGuard} from './skill-release';
import {createSkill,skillView} from './skills';
import {uFail} from '../../unified/errors';
const id=z.string().regex(/^[\w-]{1,100}$/),hash=z.string().regex(/^[a-f0-9]{64}$/),s=(n:number,min=0)=>z.string().trim().min(min).max(n),snapshot=z.object({version:z.number().int().positive(),draftHash:hash});
async function own(c:Ctx,id:string,expected?:{version:number;draftHash:string}){const sk=await need<SkillData>(c,KIND.skill,id,'这个方法');if(expected&&(expected.version!==sk.version||expected.draftHash!==sk.data.draftHash))uFail('VERSION_CONFLICT','方法已变化，请重新读取当前版本。');return sk;}
async function authority(c:Ctx,sk:Rec<SkillData>){
 const draft=draftSchema.parse(sk.data.draft),ids=[...new Set([...sk.data.materialIds,...draft.steps.flatMap(st=>(st.sources??[]).map(q=>q.material))])].sort(),pins:unknown[]=[],guards:NonNullable<Plan['guards']>=[await publicationSourceGuard(c,sk)],problems:string[]=[];
 if(ids.length>10)problems.push('交付方法最多核对十份原始资料，请拆成独立单元。');
 const reads=new Map<string,Awaited<ReturnType<typeof readTeachingSource>>>();
 for(const id of ids.slice(0,10)){try{const r=await readTeachingSource(c,id);reads.set(id,r);pins.push([id,r.material.version,r.material.data.hash,r.material.data.license,r.pinHash]);guards.push(...r.guards);}catch{pins.push([id,null]);problems.push('原始资料不存在、尚未读完或已变化。');}}
 const allowed=new Set(['own_work','licensed','permission_granted']);
 for(const step of draft.steps){const quotes=step.sources??[];if(!quotes.length)problems.push('有步骤缺少可回查的原文依据。');for(const q of quotes){const source=reads.get(q.material),ref=draft.materials.find(m=>m.id===q.material);
  if(!source||q.revision!==source.material.version||q.hash!==source.material.data.hash||!source.raw.includes(q.quote))problems.push('步骤原句或原始资料版本需要重新核对。');
  if(!source||!allowed.has(source.material.data.license)||!ref||!['own_work','licensed','permission_granted','public_domain'].includes(ref.rights)||!ref.shareable)problems.push('原文权利或随版本提供的范围尚未明确。');
 }}
 const projection=publicationProjection(draft);if(draftSchema.parse(projection.guidance).steps.some(step=>!step.sources?.length))problems.push('发布过滤后仍有步骤缺少依据，请先处理资料权限。');
 return{hash:await sha256(canonical({owner:c.owner,pins})),guards,problems:[...new Set(problems)]};
}
async function trials(c:Ctx,skillId:string){const ids=(await c.db.prepare("SELECT id FROM u_records WHERE owner=? AND kind=? AND parent_id=? AND deleted_at IS NULL ORDER BY CAST(json_extract(data,'$.sequence') AS INTEGER) DESC LIMIT 21").bind(c.owner,KIND.skillDeliveryTrial,skillId).all<{id:string}>()).results;return Promise.all(ids.map(r=>need<DeliveryTrial>(c,KIND.skillDeliveryTrial,r.id)));}
async function latestScenario(c:Ctx,sk:Rec<SkillData>,authorityHash:string,scenario:string){const row=await c.db.prepare("SELECT id FROM u_records WHERE owner=? AND kind=? AND parent_id=? AND deleted_at IS NULL AND json_extract(data,'$.draftHash')=? AND json_extract(data,'$.authorityHash')=? AND COALESCE(json_extract(data,'$.restored'),0)=0 AND json_extract(data,'$.case.scenario')=? ORDER BY CAST(json_extract(data,'$.sequence') AS INTEGER) DESC LIMIT 1").bind(c.owner,KIND.skillDeliveryTrial,sk.id,sk.data.draftHash,authorityHash,scenario).first<{id:string}>();return row?need<DeliveryTrial>(c,KIND.skillDeliveryTrial,row.id):null;}

function lastSequenceGuard(c:Ctx,skillId:string,n:number){return{sql:"COALESCE((SELECT MAX(CAST(json_extract(data,'$.sequence') AS INTEGER)) FROM u_records WHERE owner=? AND kind=? AND parent_id=? AND deleted_at IS NULL),0)=?",vals:[c.owner,KIND.skillDeliveryTrial,skillId,n]};}
export async function methodDeliveryGate(c:Ctx,sk:Rec<SkillData>){
 const a=await authority(c,sk),rows=await trials(c,sk.id),selected=await Promise.all(DELIVERY_SCENARIOS.map(scenario=>latestScenario(c,sk,a.hash,scenario))),problems=[...a.problems];
 if(!sk.data.draft.teaching?.independent_steps.length)problems.push('请安排没有示范答案的独立迁移步骤。');
 for(let i=0;i<selected.length;i++){const r=selected[i];if(!r||r.data.result.verdict!=='pass'||r.data.review?.decision!=='accept')problems.push('当前内容还有未完成或未接受的试用情形。');}
 const trialPins=selected.filter(Boolean).map(r=>({id:r!.id,version:r!.version})),state={draftHash:sk.data.draftHash,authorityHash:a.hash,trials:trialPins};
 const guards=[...a.guards,lastSequenceGuard(c,sk.id,rows[0]?.data.sequence??0)];for(const row of selected)if(row)guards.push({sql:'EXISTS(SELECT 1 FROM u_records WHERE owner=? AND kind=? AND id=? AND version=? AND data=? AND deleted_at IS NULL)',vals:[c.owner,KIND.skillDeliveryTrial,row.id,row.version,JSON.stringify(row.data)]});
 return{ok:!problems.length,problems:[...new Set(problems)],hash:await sha256(canonical(state)),guards,receipt:{format:'poju-method-delivery/v1',...state,evidence:'author_cases_and_deterministic_rules',learnerEffect:'not_measured',cases:selected.filter(Boolean).map(row=>({id:row!.id,version:row!.version,case:row!.data.case,result:row!.data.result,review:row!.data.review}))},authorityHash:a.hash,rows,selected};
}
async function context(c:Ctx,id:string){const sk=await own(c,id),view=await skillView(c,sk),d=await methodDeliveryGate(c,sk),feedback=await list(c,KIND.skillDeliveryFeedback,{parentId:id,limit:100});
 return{...view,delivery:{enabled:sk.data.deliveryContract==='v1',hash:d.hash,authorityHash:d.authorityHash,ready:d.ok,problems:d.problems,scenarios:DELIVERY_SCENARIOS.map((scenario,i)=>({scenario,trialId:d.selected[i]?.id??null,accepted:d.selected[i]?.data.review?.decision==='accept'})),
  historyLimited:d.rows.length>20,trials:[...new Map([...d.rows.slice(0,20),...d.selected.filter(Boolean)].map(r=>[r!.id,r!])).values()].map(r=>({id:r.id,version:r.version,current:r.data.draftHash===sk.data.draftHash&&r.data.authorityHash===d.authorityHash&&!r.data.restored,sequence:r.data.sequence,at:r.data.at,scenario:r.data.case.scenario,title:r.data.case.title,draftHash:r.data.draftHash,...(r.data.authorityHash===d.authorityHash&&!r.data.restored?{case:r.data.case,result:r.data.result,review:r.data.review}:{case:null,result:null,review:null})})),
  feedback:feedback.map(r=>({id:r.id,version:r.version,...r.data})),starterCases:sk.data.draft.skill_id==='reality-check-transfer'?platformMethodCases():null}};
}
async function enable(c:Ctx,id:string,body:unknown,op:Plan['op']){const p=parse(snapshot,body),sk=await own(c,id,p);if(sk.data.deliveryContract)return{skillId:id,enabled:true};const r=await commit(c,{op,change:[{rec:sk,data:{...sk.data,deliveryContract:'v1'}}],audit:[{action:'skill.delivery_enable',kind:KIND.skill,id}]},()=>({skillId:id,enabled:true}));return r.replayed?r.response:{skillId:id,enabled:true};}
async function run(c:Ctx,id:string,body:unknown,op:Plan['op']){
 const p=parse(snapshot.extend({case:deliveryCaseSchema}).strict(),body),sk=await own(c,id,p);if(!sk.data.deliveryContract)uFail('STATE_CONFLICT','请先启用本方法的交付检查。');
 const g=parse(guidanceSchema,sk.data.draft,'请先补齐可运行的方法内容。'),a=await authority(c,sk),all=await trials(c,id);let result:ReturnType<typeof executeDeliveryCase>;
 try{result=executeDeliveryCase(g,p.case);}catch(e){uFail('VALIDATION_FAILED',String((e as Error).message));}
 const sequence=(all[0]?.data.sequence??0)+1,trialId=uid(),data:DeliveryTrial={skillId:id,draftHash:sk.data.draftHash,authorityHash:a.hash,sequence,at:at(c),case:p.case,result:result!,review:null,restored:false};
 const r=await commit(c,{op,create:[{kind:KIND.skillDeliveryTrial,id:trialId,parentId:id,data,state:'recorded'}],guards:[recordVersionGuard(c.owner,KIND.skill,id,sk.version),lastSequenceGuard(c,id,sequence-1),...a.guards],audit:[{action:'skill.delivery_trial',kind:KIND.skill,id,meta:{trialId,scenario:p.case.scenario,hash:sk.data.draftHash}}]},()=>({trialId,sequence,draftHash:sk.data.draftHash}));return r.replayed?r.response:{trialId,sequence,draftHash:sk.data.draftHash};
}
async function review(c:Ctx,id:string,trialId:string,body:unknown,op:Plan['op']){
 const p=parse(snapshot.extend({trialVersion:z.number().int().positive(),decision:z.enum(['accept','revise']),observation:s(1500,12)}).strict(),body),sk=await own(c,id,p),row=await need<DeliveryTrial>(c,KIND.skillDeliveryTrial,trialId,'这次试用');if(row.parentId!==id)uFail('NOT_FOUND','找不到这次试用。');
 if(row.data.review)uFail('STATE_CONFLICT','已核对的案例保留原记录，需要变更请重新运行。');
 const a=await authority(c,sk);if(row.version!==p.trialVersion||row.data.restored||row.data.draftHash!==sk.data.draftHash||row.data.authorityHash!==a.hash)uFail('VERSION_CONFLICT','试用依据已变化，请按当前内容重新试用。');if(p.decision==='accept'&&row.data.result.verdict!=='pass')uFail('VALIDATION_FAILED','程序未通过的试用不能直接接受，请保留问题并重新试用。');
 const r=await commit(c,{op,change:[{rec:row,data:{...row.data,review:{decision:p.decision,observation:p.observation,at:at(c)}}}],guards:[recordVersionGuard(c.owner,KIND.skill,id,sk.version),...a.guards],audit:[{action:'skill.delivery_review',kind:KIND.skill,id,meta:{trialId,decision:p.decision,hash:sk.data.draftHash}}]},()=>({trialId,version:row.version+1,decision:p.decision}));return r.replayed?r.response:{trialId,version:row.version+1,decision:p.decision};
}
async function platform(c:Ctx,body:unknown,op:Plan['op']){
 parse(z.object({}).strict(),body);const mid=uid(),materialHash=await sha256(PLATFORM_METHOD_SOURCE),bytes=new TextEncoder().encode(PLATFORM_METHOD_SOURCE),draft=platformMethodGuidance(mid,materialHash);
 // This bundled first-party source is already exact UTF-8 text. Its original blob, parsed chunk and method commit together.
 const material={title:PLATFORM_METHOD_TITLE+'·平台原文',mime:'text/markdown',size:bytes.length,hash:materialHash,license:'own_work',source:null,origin:'teach',parse:{state:'parsed',error:null,pages:null,chars:PLATFORM_METHOD_SOURCE.length,language:'zh',truncated:false}};
 const chunk={materialId:mid,index:0,start:0,end:PLATFORM_METHOD_SOURCE.length,page:null,text:PLATFORM_METHOD_SOURCE,signals:[]};
 const skillId=await createSkill(c,draft,'library',{deliveryContract:'v1',op,provenance:provenanceAll(draft,'author_material'),attach:{create:[{kind:KIND.material,id:mid,state:'parsed',data:material},{kind:KIND.chunk,id:uid(),parentId:mid,data:chunk}],extra:[(gate:string,gv:unknown[])=>c.db.prepare(`INSERT INTO u_blobs(owner,material_id,part,data) SELECT ?,?,0,? WHERE ${gate}`).bind(c.owner,mid,bytes,...gv)],audit:[{action:'material.create',kind:KIND.material,id:mid,meta:{origin:'platform_original',license:'own_work'}}],materialIds:[mid]}});return{skillId};
}
async function addFeedback(c:Ctx,id:string,body:unknown,op:Plan['op']){const p=parse(z.object({versionId:idS(),stepId:idS().nullable(),observation:s(1500,12),expected:s(1000,8)}).strict(),body),sk=await own(c,id),version=await need<SkillVersionData>(c,KIND.skillVersion,p.versionId,'这个版本');if(version.data.skillId!==id||version.parentId!==id)uFail('NOT_FOUND','这个版本不属于当前方法。');if(p.stepId&&!version.data.guidance.steps.some(st=>st.id===p.stepId))uFail('VALIDATION_FAILED','所选步骤不属于这个固定版本。');
 const fid=uid(),data={skillId:id,...p,source:'author_self_practice',at:at(c),state:'open',resolution:null,restored:false};const r=await commit(c,{op,create:[{kind:KIND.skillDeliveryFeedback,id:fid,parentId:id,data,state:'open'}],guards:[recordVersionGuard(c.owner,KIND.skill,id,sk.version),recordVersionGuard(c.owner,KIND.skillVersion,version.id,version.version)],audit:[{action:'skill.delivery_feedback',kind:KIND.skill,id,meta:{feedbackId:fid,versionId:version.id}}]},()=>({feedbackId:fid}));return r.replayed?r.response:{feedbackId:fid};}
function idS(){return id;}
async function resolveFeedback(c:Ctx,id:string,fid:string,body:unknown,op:Plan['op']){const p=parse(z.object({version:z.number().int().positive(),versionId:idS(),note:s(1500,12)}).strict(),body),row=await need<any>(c,KIND.skillDeliveryFeedback,fid,'这个改进问题'),version=await need<SkillVersionData>(c,KIND.skillVersion,p.versionId,'修订版本');if(row.parentId!==id||version.parentId!==id||version.data.skillId!==id)uFail('NOT_FOUND','找不到当前方法的改进记录。');if(row.version!==p.version)uFail('VERSION_CONFLICT','改进记录已更新，请重新读取。');const old=await need<SkillVersionData>(c,KIND.skillVersion,row.data.versionId);if(version.data.state!=='published'||version.data.contentHash===old.data.contentHash||semverCmp(version.data.version,old.data.version)<=0)uFail('VALIDATION_FAILED','请关联内容确有变化的后续发布版本。');
 const data={...row.data,state:'addressed',resolution:{versionId:version.id,note:p.note,at:at(c)}};const r=await commit(c,{op,change:[{rec:row,state:'addressed',data}],guards:[recordVersionGuard(c.owner,KIND.skillVersion,version.id,version.version),recordVersionGuard(c.owner,KIND.skillVersion,old.id,old.version)]},()=>({feedbackId:fid,version:row.version+1,state:'addressed'}));return r.replayed?r.response:{feedbackId:fid,version:row.version+1,state:'addressed'};}
addRoutes([
 {method:'GET',path:'/skills/:id/delivery',handler:(c,r)=>context(c,r.params.id)},
 {method:'POST',path:'/skills/platform-method',idempotency:'required',handler:(c,r)=>platform(c,r.body,r.op!)},
 {method:'POST',path:'/skills/:id/delivery/enable',idempotency:'required',handler:(c,r)=>enable(c,r.params.id,r.body,r.op!)},
 {method:'POST',path:'/skills/:id/delivery/trials',idempotency:'required',handler:(c,r)=>run(c,r.params.id,r.body,r.op!)},
 {method:'POST',path:'/skills/:id/delivery/trials/:trial/review',idempotency:'required',handler:(c,r)=>review(c,r.params.id,r.params.trial,r.body,r.op!)},
 {method:'POST',path:'/skills/:id/delivery/feedback',idempotency:'required',handler:(c,r)=>addFeedback(c,r.params.id,r.body,r.op!)},
 {method:'POST',path:'/skills/:id/delivery/feedback/:feedback/resolve',idempotency:'required',handler:(c,r)=>resolveFeedback(c,r.params.id,r.params.feedback,r.body,r.op!)},
]);
