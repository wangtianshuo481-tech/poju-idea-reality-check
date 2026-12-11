import {z} from 'zod';
import {addRoutes,parse} from './api';
import {get,need,list,commit,at,sha256,uid,recordVersionGuard,type Ctx} from './db';
import {KIND,type SkillData,type MaterialData,type ChunkData} from '../../unified/domain';
import {draftSchema,applyEdit,isEmptyField,schemaProblems,stepKey,type Draft} from '../../unified/skill-draft';
import {canonical,contentHash,type Guidance} from '../../unified/skill-schema';
import {emptyTeachingDraft,teachingPlanSchema,teachingPlanProblems,assembleTeachingPlan,type TeachingPlanInput,type VerifiedTeachingQuote} from '../../unified/teaching-plan';
import {releaseChanges,publicationProjection} from '../../unified/skill-release';
import {skillQuality} from '../../unified/skill-quality';
import {anchorAt,pageOf} from '../../unified/media-text';
import {pageMapOf} from './media';
import {uFail} from '../../unified/errors';

const ownDraft=async(c:Ctx,id:string)=>{const skill=await need<SkillData>(c,KIND.skill,id,'这个方法');return{skill,draft:draftSchema.parse(skill.data.draft)};};
async function context(c:Ctx,id:string){
 const {skill,draft}=await ownDraft(c,id),recent=await list<MaterialData>(c,KIND.material,{limit:200});
 const sources=new Map(recent.map(material=>[material.id,material]));for(const id of skill.data.materialIds){const material=await get<MaterialData>(c,KIND.material,id);if(material)sources.set(id,material);}
 return {skill:{id,title:skill.data.title,version:skill.version,draftHash:skill.data.draftHash},draft,empty:emptyTeachingDraft(draft),
  materials:[...sources.values()].map(material=>({id:material.id,title:material.data.title,version:material.version,hash:material.data.hash,license:material.data.license,parse:material.data.parse,attached:skill.data.materialIds.includes(material.id)})),
  libraryLimited:recent.length===200,receipts:(await c.db.prepare("SELECT at,meta FROM u_audit WHERE owner=? AND object_kind=? AND object_id=? AND action='skill.teaching_plan' ORDER BY at DESC,rowid DESC LIMIT 10").bind(c.owner,KIND.skill,id).all<{at:string;meta:string}>()).results.map(row=>({at:row.at,...JSON.parse(row.meta)}))};
}
async function readSource(c:Ctx,id:string){
 const material=await need<MaterialData>(c,KIND.material,id,'这份资料');if(material.data.parse.state!=='parsed')uFail('STATE_CONFLICT','请先完成资料读取，再编排教学流程。');
 const {results}=await c.db.prepare('SELECT id,version,state,data FROM u_records WHERE owner=? AND kind=? AND parent_id=? AND deleted_at IS NULL ORDER BY json_extract(data,\'$.index\'),id').bind(c.owner,KIND.chunk,id).all<{id:string;version:number;state:string;data:string}>();
 if(!results.length||results.length>2000)uFail('INVALID_FILE','这份资料没有可用于编排的完整正文，请换一份资料或分段导入。');
 const raw=results.map(row=>(JSON.parse(row.data) as ChunkData).text).join('');if(!raw.trim())uFail('INVALID_FILE','这份资料没有可用于编排的完整正文，请换一份资料或分段导入。');
 const guards=[recordVersionGuard(c.owner,KIND.material,id,material.version),{sql:"EXISTS(SELECT 1 FROM u_records WHERE owner=? AND kind=? AND id=? AND data=? AND deleted_at IS NULL)",vals:[c.owner,KIND.material,id,JSON.stringify(material.data)]},
  {sql:'(SELECT COUNT(*) FROM u_records WHERE owner=? AND kind=? AND parent_id=? AND deleted_at IS NULL)=?',vals:[c.owner,KIND.chunk,id,results.length]}];
 // Individual chunk data are pinned in bounded groups; the whole material is never concatenated into one SQL scalar.
 for(let i=0;i<results.length;i+=30){const pins=JSON.stringify(results.slice(i,i+30));if(new TextEncoder().encode(pins).length>1750000)uFail('INVALID_FILE','这份资料没有可用于编排的完整正文，请换一份资料或分段导入。');guards.push({sql:`NOT EXISTS(SELECT 1 FROM json_each(?) p LEFT JOIN u_records r ON r.owner=? AND r.kind=? AND r.parent_id=? AND r.id=json_extract(p.value,'$.id')
   WHERE r.id IS NULL OR r.deleted_at IS NOT NULL OR r.version<>json_extract(p.value,'$.version') OR r.state<>json_extract(p.value,'$.state') OR r.data<>json_extract(p.value,'$.data'))`,vals:[pins,c.owner,KIND.chunk,id]});}
 return{material,raw,pages:await pageMapOf(c,material),guards,pinHash:await sha256(canonical(results.map(row=>[row.id,row.version,row.state,row.data])))};
}
async function preview(c:Ctx,id:string,body:unknown){
 const input=parse(teachingPlanSchema,body,'请补全学习目标、教学步骤、标准和原文出处。');
 const {skill,draft}=await ownDraft(c,id);
 if(skill.version!==input.version||skill.data.draftHash!==input.draftHash)uFail('VERSION_CONFLICT','草稿已变化，请重新载入后编排；已写内容仍保留在本机。');
 const problems=teachingPlanProblems(draft,input);if(problems.length)uFail('VALIDATION_FAILED',problems[0]);
 if(!draft.goals.includes(input.goal)&&draft.goals.length>=8||!draft.intended_users.includes(input.audience)&&draft.intended_users.length>=8)uFail('VALIDATION_FAILED','原草稿的目标或人群数量已达上限，请先在编辑器整理。');
 const ids=[...new Set(input.items.flatMap(item=>item.quotes.map(source=>source.materialId)))];if(ids.length>10)uFail('VALIDATION_FAILED','一次编排最多使用十份资料。');
 const materialIds=[...new Set([...skill.data.materialIds,...ids])];if(materialIds.length>30)uFail('VALIDATION_FAILED','草稿最多关联三十份资料，请先在编辑器整理。');
 const sources=new Map<string,Awaited<ReturnType<typeof readSource>>>();for(const id of ids)sources.set(id,await readSource(c,id));
 const verified:Record<string,VerifiedTeachingQuote[]>={};
 for(const item of input.items){verified[item.key]=[];for(const quote of item.quotes){const source=sources.get(quote.materialId)!;
  if(source.material.version!==quote.revision)uFail('VERSION_CONFLICT','引用的资料版本已变化，请重新选择原文再预览。');
  const start=quote.start??source.raw.indexOf(quote.quote);
  if(start<0||source.raw.slice(start,start+quote.quote.length)!==quote.quote)uFail('VALIDATION_FAILED','选取的原句在这份资料中找不到，请重新选取。');
  if(quote.start===undefined&&source.raw.indexOf(quote.quote,start+1)>=0)uFail('VALIDATION_FAILED','同一句原文出现多次，请多选一些上下文或重新选取位置。');
  const anchor=anchorAt(source.raw,start,pageOf(source.pages,start),!!(source.material.data.mediaInfo||source.material.data.media));
  verified[item.key].push({material:source.material.id,title:source.material.data.title,quote:quote.quote,revision:source.material.version,hash:source.material.data.hash,license:source.material.data.license,
   anchor:{type:anchor.type,label:anchor.label,start,end:start+quote.quote.length}});
 }}
 let next=assembleTeachingPlan(draft,input,verified);const materials=[...next.materials];for(const source of sources.values())if(!materials.some(material=>material.id===source.material.id))materials.push({id:source.material.id,title:source.material.data.title,rights:source.material.data.license==='public'?'unknown':source.material.data.license,shareable:false,source:(source.material.data.source?.url??source.material.id).slice(0,400)});
 next=draftSchema.parse({...next,materials});
 const sourceState=[...sources.values()].map(source=>({id:source.material.id,title:source.material.data.title,revision:source.material.version,hash:source.material.data.hash,license:source.material.data.license,quotes:input.items.flatMap(item=>item.quotes).filter(quote=>quote.materialId===source.material.id).length}));
 const previewHash=await sha256(canonical({owner:c.owner,id,skillVersion:skill.version,skillData:skill.data,input,next,sources:[...sources.values()].map(source=>({material:source.material,pinHash:source.pinHash}))}));
 const diff=releaseChanges(draft,next),hash=await contentHash(next as unknown as Guidance),projection=publicationProjection(next);
 return{skill,draft,next,input,materialIds,guards:[{sql:'EXISTS(SELECT 1 FROM u_records WHERE owner=? AND kind=? AND id=? AND version=? AND data=? AND deleted_at IS NULL)',vals:[c.owner,KIND.skill,id,skill.version,JSON.stringify(skill.data)]},...[...sources.values()].flatMap(source=>source.guards)],
  report:{format:'poju-teaching-plan/v1',skill:{id,title:skill.data.title,version:skill.version,draftHash:skill.data.draftHash},input,previewHash,draft:next,contentHash:hash,diff,sources:sourceState,
   addedSteps:input.items.length,preservedSteps:input.insertion.kind==='empty'?0:draft.steps.length,quality:skillQuality(next),schemaProblems:schemaProblems(next).length,
   excludedSourceIds:projection.stripped.filter(material=>ids.includes(material.id)).map(material=>material.id)}};
}
async function apply(c:Ctx,id:string,body:unknown,op:any){
 const request=parse(z.object({input:teachingPlanSchema,previewHash:z.string().regex(/^[a-f0-9]{64}$/),confirm:z.literal(true)}).strict(),body);
 const prepared=await preview(c,id,request.input);if(prepared.report.previewHash!==request.previewHash)uFail('VERSION_CONFLICT','草稿或资料已变化，请重新预览后写入。');
 const {skill,next,input,materialIds,report}=prepared,e=applyEdit(prepared.draft,skill.data.provenance as any,{steps:next.steps,materials:next.materials,teaching:next.teaching,entries:next.entries,intended_users:next.intended_users,goals:next.goals});
 // Connecting a terminal edge or appending to a mixed field does not confirm all earlier author/AI content.
 const prior=skill.data.provenance as Record<string,any>;for(const step of prepared.draft.steps){const key=stepKey(step.id);if(next.steps.some(next=>next.id===step.id)){if(prior[key]!==undefined)e.provenance[key]=prior[key];else delete e.provenance[key];}}
 for(const key of ['materials','teaching','intended_users','goals'] as const)if(prior[key]!==undefined&&!isEmptyField(prepared.draft,key))e.provenance[key]=prior[key];
 const data={...skill.data,draft:next as unknown as Guidance,draftHash:report.contentHash,draftVersion:skill.data.draftVersion+1,materialIds,provenance:e.provenance,
  confirmedTests:[],authorConfirmedAt:null,rightsConfirmedAt:null};
 const receipt={hash:report.previewHash,contentHash:report.contentHash,addedSteps:report.addedSteps,sources:report.sources.map(source=>({id:source.id,revision:source.revision,hash:source.hash})),goal:input.goal};
 const stamp=at(c),response={skillId:id,version:skill.version+1,contentHash:report.contentHash,addedSteps:input.items.length,at:stamp};
 // The exact old draft guard must run before changing that same row. commit's normal change records are updated
 // before read guards, so use its guarded extra phase for this source-and-target snapshot transaction.
 const saved=await commit(c,{op,guards:prepared.guards,extra:[(gate,values)=>c.db.prepare(`UPDATE u_records SET version=version+1,updated_at=?,last_op=?,data=? WHERE owner=? AND kind=? AND id=? AND version=? AND deleted_at IS NULL AND ${gate}`)
  .bind(stamp,uid(),JSON.stringify(data),c.owner,KIND.skill,id,skill.version,...values)],audit:[{action:'skill.teaching_plan',kind:KIND.skill,id,meta:receipt}]},()=>response);
 return saved.replayed?saved.response:response;
}
addRoutes([
 {method:'GET',path:'/skills/:id/teaching-plan',handler:(c,r)=>context(c,r.params.id)},
 {method:'POST',path:'/skills/:id/teaching-plan/preview',handler:async(c,r)=>(await preview(c,r.params.id,r.body)).report},
 {method:'POST',path:'/skills/:id/teaching-plan/apply',idempotency:'required',handler:(c,r)=>apply(c,r.params.id,r.body,r.op)},
]);

export {readSource as readTeachingSource};
