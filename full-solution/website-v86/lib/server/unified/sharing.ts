// v3 D3 (2026-11-14): sharing a fixed skill version with named learners (授权对象, 隔离, 撤权; M-T05).
// Author: grant one recipient account the right to open (and, if allowed, start) one published version for a stated
// purpose, with only the materials chosen, until a date; list and revoke. Publishing and granting are separate acts.
// Recipient: see what was shared with them; open it while the grant lives; starting makes a frozen copy of the version
// in their own space (materials cut to the grant) and a plan from it, through the same path as their own skills.
// Isolation: the recipient's copy, plans, work and feedback are theirs alone (the author and other recipients read
// nothing of it). Revocation and expiry stop future reads and starts and stop the copy's steps (grants.ts withGrant).
// Owner-only deployment: no other account can sign in today, so a grant takes effect only once accounts are opened.
import {z} from 'zod';
import {type Ctx,type Rec,get,need,list,count,commit,at,uid,sha256,replayOp,recordVersionGuard,type Plan} from './db';
import {addRoutes,parse} from './api';
import {UnifiedError,uFail} from '../../unified/errors';
import {KIND,type SkillVersionData,type TeacherHandInReceipt} from '../../unified/domain';
import type {AttemptX,PlanX,StepX} from '../../unified/guide-logic';
import {learnerContextSchema} from '../../unified/guide-tutor';
import {guidanceSchema,entryTargets,ENTRY_KINDS,type Guidance} from '../../unified/skill-schema';
import {grantForRecipient,grantsForRecipient,grantedVersion,grantStatus,type GrantData,type GrantAction,type SharedFrom} from './grants';
import {createDirect,type StartInput} from './guide';
import {teacherReviewJoin,teacherReviewView,type JoinedTeacherReview,type StoredTeacherReview} from './teacher-reviews';

const LABEL='这条授权';
const grantInput=z.object({recipient:z.string().trim().min(3).max(200),purpose:z.string().trim().min(2).max(300),allowStart:z.boolean().default(true),
 materialIds:z.array(z.string().min(1).max(100)).max(30).default([]),expiresAt:z.string().datetime()}).strict();
const guidanceOf=(v:Rec<SkillVersionData>):Guidance=>{const g=guidanceSchema.safeParse(v.data.guidance);if(!g.success)uFail('STATE_CONFLICT','这个版本的内容不完整，不能分享。');return g.data;};
const grantView=(c:Ctx,r:Rec<GrantData>)=>({id:r.id,...r.data,status:grantStatus(r.data,at(c)),createdAt:r.createdAt});

// ——— author ———
async function createGrant(c:Ctx,versionId:string,body:unknown,op:Plan['op']|null){
 if(c.demo)uFail('DEMO_ONLY','示例空间里不能把技能分享给别人。');
 const p=parse(grantInput,body);
 if(op){const again=await replayOp(c,op.scope,op.key,op.request);if(again)return again.response;}
 const v=await need<SkillVersionData&{sharedFrom?:SharedFrom|null}>(c,KIND.skillVersion,versionId,'这个方法版本');
 if(v.data.sharedFrom)uFail('FORBIDDEN','别人分享给你的技能不能再分享出去。');
 if(v.data.state!=='published')uFail('STATE_CONFLICT','只有已发布、没有撤回或停用的版本可以分享。');
 if(p.recipient===c.account)uFail('VALIDATION_FAILED','不用分享给自己。');
 const now=Date.parse(at(c)),exp=Date.parse(p.expiresAt);
 if(!(exp>now))uFail('VALIDATION_FAILED','到期时间要晚于现在。');
 if(exp>now+366*86_400_000)uFail('VALIDATION_FAILED','授权最长一年；到期后可以再授权。');
 const G=guidanceOf(v);const mats=new Map(G.materials.map(m=>[m.id,m]));
 for(const id of p.materialIds){const m=mats.get(id);if(!m)uFail('VALIDATION_FAILED','只能带上这个版本里的资料。');if(!m.shareable)uFail('VALIDATION_FAILED',`这份资料没有标为可以分享，不能带给别人：${m.title}`);}
 const allowedActions:GrantAction[]=p.allowStart?['open','start']:['open'];
 const data:GrantData={skillVersionId:v.id,skillId:v.data.skillId,title:G.title,version:v.data.version,authorName:G.author.display_name,recipient:p.recipient,purpose:p.purpose,
  allowedActions,materialIds:[...new Set(p.materialIds)],expiresAt:new Date(exp).toISOString(),revokedAt:null,revokeReason:null};
 const id=uid();const created=at(c);
 const resp={grant:{id,...data,status:'active' as const,createdAt:created}};
 const r=await commit(c,{create:[{kind:KIND.grant,id,parentId:v.id,state:'active',data}],op:op??undefined,audit:[{action:'skill.grant',kind:KIND.skillVersion,id:v.id,meta:{grantId:id,recipient:p.recipient,actions:allowedActions,expiresAt:data.expiresAt}}]},()=>resp);
 return r.replayed?r.response:resp;
}
async function listGrants(c:Ctx,versionId:string){
 await need(c,KIND.skillVersion,versionId,'这个方法版本');
 return{grants:(await list<GrantData>(c,KIND.grant,{parentId:versionId,limit:500})).map(r=>grantView(c,r))};
}
async function revokeGrant(c:Ctx,grantId:string,body:unknown){
 const p=parse(z.object({reason:z.string().trim().max(300).optional()}).strict(),body??{});
 const g=await need<GrantData>(c,KIND.grant,grantId,LABEL);
 if(g.data.revokedAt)return{grant:grantView(c,g)};
 const data={...g.data,revokedAt:at(c),revokeReason:p.reason||null};
 const r=await commit(c,{change:[{rec:g,state:'revoked',data}],audit:[{action:'skill.grant.revoke',kind:KIND.skillVersion,id:g.data.skillVersionId,meta:{grantId}}]});
 return{grant:grantView(c,r.replayed?{...g,data}:r.changed[0] as Rec<GrantData>)};
}

// ——— recipient ———
const copyId=(grantId:string)=>'sv-'+grantId;
async function sharedList(c:Ctx){
 const gs=await grantsForRecipient(c);
 return{shared:await Promise.all(gs.map(async g=>{const copy=await get(c,KIND.skillVersion,copyId(g.rec.id));
  return{id:g.rec.id,title:g.rec.data.title,version:g.rec.data.version,authorName:g.rec.data.authorName,purpose:g.rec.data.purpose,allowedActions:g.rec.data.allowedActions,expiresAt:g.rec.data.expiresAt,
   status:grantStatus(g.rec.data,at(c)),copyId:copy?copy.id:null,createdAt:g.rec.createdAt};}))};
}
async function needGrant(c:Ctx,grantId:string){const g=await grantForRecipient(c,grantId);if(!g)uFail('NOT_FOUND',`${LABEL}不存在，或不属于当前账户。`);return g;}
/** The shared version as its recipient may see it now: only while the grant lives and the author still publishes it;
 *  materials cut to those the grant names. */
/** The learner's own plan made from their copy of a shared version (the newest), or null. */
async function planFromCopy(c:Ctx,copy:string){const r=await c.db.prepare("SELECT json_extract(data,'$.planId') pid FROM u_records WHERE owner=? AND kind=? AND deleted_at IS NULL AND json_extract(data,'$.ref.skillVersionId')=? ORDER BY created_at DESC LIMIT 1").bind(c.owner,KIND.step,copy).first<{pid:string}>();return r?.pid??null;}
async function japanPracticeParent(c:Ctx,id:string){
 const parent=await need<PlanX>(c,KIND.plan,id,'这个升学任务');
 if(!parent.data.japan||parent.data.trial)uFail('NOT_FOUND','这个任务不在你的空间里。');
 if(parent.data.state==='archived')uFail('STATE_CONFLICT','这个升学任务已归档，请先恢复再开始练习。');
 return parent;
}
// Practice steps retain the shared version's own reference. Case membership alone never grants access or carries drafts.
const linkedPracticeWhere=`FROM u_records p WHERE p.owner=? AND p.kind=? AND p.case_id=? AND p.deleted_at IS NULL AND p.state<>'archived'
 AND EXISTS(SELECT 1 FROM u_records st WHERE st.owner=p.owner AND st.kind=? AND st.parent_id=p.id AND st.deleted_at IS NULL AND json_extract(st.data,'$.ref.skillVersionId')=?)`;
const linkedPracticeArgs=(c:Ctx,caseId:string,copy:string)=>[c.owner,KIND.plan,caseId,KIND.step,copy];
async function linkedPractice(c:Ctx,caseId:string,copy:string){
 return c.db.prepare(`SELECT p.id, json_extract(p.data,'$.generation.state') generation ${linkedPracticeWhere} ORDER BY p.created_at DESC,p.id LIMIT 1`)
  .bind(...linkedPracticeArgs(c,caseId,copy)).first<{id:string;generation:string|null}>();
}
async function reusePractice(c:Ctx,caseId:string,p:{id:string;generation:string|null},op:Plan['op']|null){
 const response={plan:{id:p.id,caseId,steps:await count(c,KIND.step,{parentId:p.id}),generation:p.generation??'none'}};
 if(!op)return response;
 const saved=await commit(c,{op},()=>response);
 return saved.replayed?saved.response:response;
}
async function sharedView(c:Ctx,grantId:string,japanPlanId:string|null){
 const g=await needGrant(c,grantId);const status=grantStatus(g.rec.data,at(c));
 const parent=japanPlanId!==null?await japanPracticeParent(c,japanPlanId):null;
 const copy=await get(c,KIND.skillVersion,copyId(grantId));
 const planId=parent?(await linkedPractice(c,parent.data.caseId,copyId(grantId)))?.id??null:await planFromCopy(c,copyId(grantId));
 const base={grant:{id:g.rec.id,title:g.rec.data.title,version:g.rec.data.version,authorName:g.rec.data.authorName,purpose:g.rec.data.purpose,allowedActions:g.rec.data.allowedActions,expiresAt:g.rec.data.expiresAt,status,revokeReason:g.rec.data.revokeReason},copyId:copy?copy.id:null};
 const v=status==='active'?await grantedVersion<SkillVersionData>(c,g):null;
 if(!v||v.data.state!=='published')return{...base,available:false,lesson:null,planId};
 const G=guidanceOf(v);const allow=new Set(g.rec.data.materialIds);const targets=entryTargets(G);
 return{...base,available:true,lesson:{title:G.title,description:G.description,goals:G.goals,prerequisites:G.prerequisites,tools:G.permissions.tools,teaching:G.teaching??null,
  // 续五: what a learner sees before starting — each step's practice, its example and its criteria (the version's own)
  steps:G.steps.map((s,i)=>({id:s.id,n:i+1,instruction:s.instruction.slice(0,200),fields:s.expected_artifact.fields,example:G.teaching?.independent_steps.includes(s.id)?null:s.example??null,
   criteria:s.completion_rule.type==='rubric'?s.completion_rule.rubric_ids.map(id=>G.rubric.find(r=>r.id===id)).filter((r):r is NonNullable<typeof r>=>!!r).map(r=>({id:r.id,criterion:r.criterion})):[]})),
  entries:ENTRY_KINDS.filter(k=>targets[k]).map(k=>({kind:k,stepId:targets[k]!,n:G.steps.findIndex(s=>s.id===targets[k])+1})),
  materials:G.materials.filter(m=>allow.has(m.id)).map(m=>({id:m.id,title:m.title,excerpt:m.excerpt??null}))},
  // the learner's own plan from this share, when they started one (their work and feedback are there)
  planId};
}
const startInput=z.object({learnerContext:learnerContextSchema.nullable().optional(),entry:z.enum(ENTRY_KINDS).optional(),grantTools:z.array(z.string().max(60)).max(12).default([]),japanPlanId:z.string().regex(/^[\w-]{1,100}$/).optional()}).strict();
/** Start from a shared version: a frozen copy in the recipient's own space (materials cut to the grant; made once per
 *  grant), then a plan from it through the same path as their own skills. */
export async function startShared(c:Ctx,grantId:string,body:unknown,op:Plan['op']|null,link?:{guards:StartInput['guards'];alsoChange:StartInput['alsoChange']}){
 const p=parse(startInput,body??{});
 if(op){const again=await replayOp(c,op.scope,op.key,op.request);if(again)return again.response;}
 const g=await needGrant(c,grantId);
 if(grantStatus(g.rec.data,at(c))!=='active')uFail('STATE_CONFLICT','这条授权已经撤回或到期，不能再开始。');
 if(!g.rec.data.allowedActions.includes('start'))uFail('FORBIDDEN','这条授权只允许打开看，不允许开始做。');
 const v=await grantedVersion<SkillVersionData>(c,g);
 if(!v||v.data.state!=='published')uFail('STATE_CONFLICT','作者已经撤回或停用这个版本，不能再开始。');
 const G=guidanceOf(v);const allow=new Set(g.rec.data.materialIds);
 const id=copyId(grantId);
 const parent=p.japanPlanId?await japanPracticeParent(c,p.japanPlanId):null;
 const caseId=parent?.data.caseId;
 if(caseId){const existing=await linkedPractice(c,caseId,id);if(existing)return reusePractice(c,caseId,existing,op);}
 if(!await get(c,KIND.skillVersion,id)){
  const sharedFrom:SharedFrom={grantId,authorOwner:g.owner,versionId:v.id};
  // only what learning needs: nothing of the author's private records (stripped titles, groups, repositories, statements)
  const data={skillId:v.data.skillId,version:v.data.version,guidance:{...G,materials:G.materials.filter(m=>allow.has(m.id))},contentHash:v.data.contentHash,publishedAt:v.data.publishedAt,changelog:v.data.changelog,
   testRunIds:[],state:'published',withdrawn:null,disabled:null,system:false,sharedFrom};
  try{await commit(c,{create:[{kind:KIND.skillVersion,id,state:'published',data}],audit:[{action:'skill.shared.copy',kind:KIND.skillVersion,id,meta:{grantId}}]});}
  catch(e){if(!await get(c,KIND.skillVersion,id))throw e;}// a twin request made it first
 }
 const bodyForPlan={title:G.title,goal:G.goals[0]??'',skillVersionId:id,grantTools:p.grantTools,...(p.entry?{entry:p.entry}:{}),...(p.learnerContext?{learnerContext:p.learnerContext}:{}),generate:false};
 if(!parent||!caseId)return createDirect(c,bodyForPlan,op,link?.guards,link?.alsoChange);
 const stillThere='EXISTS(SELECT 1 FROM u_records WHERE owner=? AND kind=? AND id=? AND version=? AND deleted_at IS NULL)';
 const guards=[
  {sql:stillThere,vals:[g.owner,KIND.grant,g.rec.id,g.rec.version]},
  {sql:stillThere,vals:[g.owner,KIND.skillVersion,v.id,v.version]},
  {sql:"EXISTS(SELECT 1 FROM u_records WHERE owner=? AND kind=? AND id=? AND case_id=? AND state<>'archived' AND deleted_at IS NULL AND json_type(data,'$.japan')='object')",vals:[c.owner,KIND.plan,parent.id,caseId]},
  {sql:`NOT EXISTS(SELECT 1 ${linkedPracticeWhere})`,vals:linkedPracticeArgs(c,caseId,id)},
 ];
 try{return await createDirect(c,{...bodyForPlan,caseId,materialIds:[]},op,guards);}
 catch(err){
  if(!(err instanceof UnifiedError)||err.code!=='VERSION_CONFLICT')throw err;
  const existing=await linkedPractice(c,caseId,id);
  if(!existing)throw err;
  // A second tab can reach the guard while the first tab is creating the practice. Keep both requests resumable.
  const nowGrant=await needGrant(c,grantId);
  const nowVersion=await grantedVersion<SkillVersionData>(c,nowGrant);
  if(!nowVersion||nowVersion.data.state!=='published'||!nowGrant.rec.data.allowedActions.includes('start'))throw err;
  await japanPracticeParent(c,parent.id);
  return reusePractice(c,caseId,existing,op);
 }
}

// ——— 续五: a learner hands one version to the teacher (交给老师看) ———
// Everything a learner does stays in their own space (D3). Only this act shows the teacher something: the learner picks one
// version of a step from a shared practice and sends it; the record (in the learner's own space) holds that version's
// text, the version's criteria and the feedback it got, addressed to the share's author. The author reads only records
// addressed to them for their own version — no other work, no other step, no other learner's — and a share that is no
// longer live sends nothing new. Account imports never bring these records in (they could name any teacher).
type StoredReceipt=Pick<TeacherHandInReceipt,'sentAt'|'teacherName'>&{teachingVersion?:string|null};
const receiptView=(id:string,data:StoredReceipt,already:boolean,teacherReview:TeacherHandInReceipt['teacherReview']=null)=>({
 handin:{id,sentAt:data.sentAt,teacherName:data.teacherName,teachingVersion:data.teachingVersion??null,teacherReview,already},
});
function sentReceipt(c:Ctx,planId:string,stepId:string,attemptId:string){
 return c.db.prepare(`SELECT h.id,h.data,r.id reviewId,r.data reviewData FROM u_records h ${teacherReviewJoin}
  WHERE h.owner=? AND h.kind=? AND h.id=? AND h.deleted_at IS NULL AND json_extract(h.data,'$.planId')=?
  AND json_extract(h.data,'$.stepId')=? AND json_extract(h.data,'$.attemptId')=?`)
  .bind(c.owner,KIND.handin,'h-'+attemptId,planId,stepId,attemptId).first<{id:string;data:string}&JoinedTeacherReview>();
}
async function handIn(c:Ctx,planId:string,attemptId:string){
 if(c.demo)uFail('DEMO_ONLY','示例空间里不能交给老师。');
 const a=await get<AttemptX>(c,KIND.attempt,attemptId);
 if(!a||a.data.planId!==planId||a.parentId!==a.data.stepId)uFail('NOT_FOUND','没有这一版。');
 const st=await get<StepX>(c,KIND.step,a.parentId);
 if(!st||st.parentId!==planId||st.data.planId!==planId)uFail('NOT_FOUND','没有这一步。');
 const copyIdOf=st.data.ref?.skillVersionId;
 const copy=copyIdOf?await get<SkillVersionData&{sharedFrom?:SharedFrom}>(c,KIND.skillVersion,copyIdOf):null;
 const sf=copy?.data.sharedFrom;
 if(!sf)uFail('VALIDATION_FAILED','这一步不是老师分享的练习，没有老师可交。');
 // a version already sent stays sent (answered as such); a new one needs the share to be live
 const have=await sentReceipt(c,planId,st.id,attemptId);
 if(have)return receiptView(have.id,JSON.parse(have.data),true,teacherReviewView(have));
 const g=await grantForRecipient(c,sf.grantId);if(!g||grantStatus(g.rec.data,at(c))!=='active')uFail('STATE_CONFLICT','这份练习的授权已经撤回或到期，不能再交给老师。你的作品和反馈还在。');
 // the teacher and the version come from the live share itself, and must be the ones the copy was made from (review)
 if(g.owner!==sf.authorOwner||g.rec.data.skillVersionId!==sf.versionId)uFail('STATE_CONFLICT','这份练习的分享和你手里的版本对不上，没有交给老师。');
 const fb=(await list<any>(c,KIND.feedback,{parentId:st.id,limit:200})).filter(f=>f.data.attemptId===attemptId).map(f=>({by:f.data.by,result:f.data.result,message:f.data.message??null,achieved:f.data.achieved??null,focus:f.data.focus??null,
  findings:(f.data.findings??[]).slice(0,12).map((x:any)=>({criterion:x.criterion,location:x.location,quote:x.quote??null,problem:x.problem,suggestion:x.suggestion??null}))}));
 const data={to:g.owner,teacherName:g.rec.data.authorName,teachingVersion:g.rec.data.version,grantId:g.rec.id,versionId:g.rec.data.skillVersionId,stepRef:st.data.ref?.stepId??null,planId,stepId:st.id,attemptId,n:a.data.n,instruction:String(st.data.instruction??'').slice(0,600),
  fields:a.data.fields,aiDrafted:!!a.data.aiDrafted,...(a.data.teachingEvidence?{teachingEvidence:a.data.teachingEvidence}:{}),criteria:(st.data.rubric??[]).map(r=>({id:r.id,criterion:r.criterion})),feedback:fb,submittedAt:a.data.submittedAt,sentAt:at(c),learner:c.account};
 // one record per version (its id follows the version's): a twin request finds it there instead of making a second
 const id='h-'+attemptId;
 try{await commit(c,{create:[{kind:KIND.handin,id,state:'sent',data}],audit:[{action:'handin.sent',kind:KIND.handin,id,meta:{grantId:g.rec.id,versionId:data.versionId,attemptN:a.data.n}}]});}
 catch(e){const saved=await sentReceipt(c,planId,st.id,attemptId);if(saved)return receiptView(saved.id,JSON.parse(saved.data),true,teacherReviewView(saved));throw e;}
 return receiptView(id,data,false);
}
async function handInTeachingVersion(c:Ctx,versionId:string){
 const v=await need<SkillVersionData&{sharedFrom?:SharedFrom|null}>(c,KIND.skillVersion,versionId,'这个方法版本');
 if(v.data.sharedFrom)uFail('FORBIDDEN','别人分享给你的版本没有学员交来的作品。');
 return v;
}
const addressedHandIns=`h.kind=? AND h.deleted_at IS NULL AND h.owner<>? AND json_extract(h.data,'$.to')=? AND json_extract(h.data,'$.versionId')=?`;
const addressedHandInArgs=(c:Ctx,versionId:string)=>[KIND.handin,c.owner,c.owner,versionId];
/** The versions learners chose to send to this author for one of their own versions, newest first. */
async function handIns(c:Ctx,versionId:string){
 await handInTeachingVersion(c,versionId);
 if(c.demo)return{handins:[]};
 const {results}=await c.db.prepare(`SELECT h.id,h.data,r.id reviewId,r.data reviewData FROM u_records h ${teacherReviewJoin}
  WHERE ${addressedHandIns} ORDER BY h.created_at DESC LIMIT 100`)
  .bind(...addressedHandInArgs(c,versionId)).all<{id:string;data:string}&JoinedTeacherReview>();
 return{handins:results.map(r=>{const d=JSON.parse(r.data);return {id:r.id,learner:d.learner,n:d.n,instruction:d.instruction,fields:d.fields,aiDrafted:d.aiDrafted,...(d.teachingEvidence?{teachingEvidence:d.teachingEvidence}:{}),criteria:d.criteria,feedback:d.feedback,submittedAt:d.submittedAt,sentAt:d.sentAt,attemptId:d.attemptId,planKey:String(d.planId).slice(0,8),teacherReview:teacherReviewView(r)};})};
}
const reviewInput=z.object({comment:z.string().trim().min(1).max(2000),field:z.string().min(1).max(80).nullable().optional()}).strict();
export async function returnHandInReview(c:Ctx,versionId:string,handinId:string,body:unknown,options?:{op?:Plan['op'];handinVersion?:number}){
 if(c.demo)uFail('DEMO_ONLY','示例空间里不能发回老师反馈。');
 const {comment,field=null}=parse(reviewInput,body);
 const v=await handInTeachingVersion(c,versionId);
 const {results}=await c.db.prepare(`SELECT h.owner,h.version,h.data FROM u_records h WHERE ${addressedHandIns} AND h.id=? LIMIT 2`)
  .bind(...addressedHandInArgs(c,versionId),handinId).all<{owner:string;version:number;data:string}>();
 if(results.length!==1)uFail('NOT_FOUND','没有收到这一版作品。');
 const [handin]=results;
 if(options?.handinVersion!==undefined&&handin.version!==options.handinVersion)uFail('VERSION_CONFLICT','收到的作品记录已经更新，请重新打开后评阅。');
 const {attemptId,fields}=JSON.parse(handin.data) as {attemptId:string;fields:Record<string,string>};
 if(handinId!=='h-'+attemptId)uFail('NOT_FOUND','没有收到这一版作品。');
 if(field!==null&&!Object.hasOwn(fields,field))uFail('VALIDATION_FAILED','请选择已收到的这版作品里的字段。');

 const id='tr-'+await sha256([handin.owner,handinId]);
 const current=async()=>{
  const saved=await get<StoredTeacherReview>(c,KIND.teacherReview,id);
  if(!saved)return null;
  const d=saved.data;
  if(saved.parentId!==versionId||d.learnerOwner!==handin.owner||d.handinId!==handinId||d.attemptId!==attemptId||d.field!==field||d.comment!==comment)
   uFail('STATE_CONFLICT','这一版已经发回老师反馈。');
  return {teacherReview:{id,field,comment,returnedAt:d.returnedAt}};
 };
 const finish=async(response:NonNullable<Awaited<ReturnType<typeof current>>>)=>{if(!options?.op)return response;const result=await commit(c,{op:options.op},()=>response);return result.replayed?result.response:response;};
 const existing=await current();if(existing)return finish(existing);
 const returnedAt=at(c);
 const data:StoredTeacherReview={learnerOwner:handin.owner,handinId,attemptId,field,comment,returnedAt};
 const response={teacherReview:{id,field,comment,returnedAt}};
 try{const result=await commit(c,{create:[{kind:KIND.teacherReview,id,parentId:versionId,state:'returned',data}],op:options?.op,guards:[
  recordVersionGuard(c.owner,KIND.skillVersion,v.id,v.version),
  recordVersionGuard(handin.owner,KIND.handin,handinId,handin.version),
 ],audit:[{action:'handin.review.return',kind:KIND.teacherReview,id}]},()=>response);if(result.replayed)return result.response;}
 catch(e){const saved=await current();if(saved)return finish(saved);throw e;}
 return response;
}

addRoutes([
 {method:'POST',path:'/guidance/:id/attempts/:attemptId/handin',handler:(c,r)=>handIn(c,r.params.id,r.params.attemptId)},
 {method:'GET',path:'/skill-versions/:id/handins',handler:(c,r)=>handIns(c,r.params.id)},
 {method:'POST',path:'/skill-versions/:id/handins/:handinId/review',handler:(c,r)=>returnHandInReview(c,r.params.id,r.params.handinId,r.body)},
 {method:'POST',path:'/skill-versions/:id/grants',idempotency:'required',handler:(c,r)=>createGrant(c,r.params.id,r.body,r.op)},
 {method:'GET',path:'/skill-versions/:id/grants',handler:(c,r)=>listGrants(c,r.params.id)},
 {method:'POST',path:'/skill-grants/:id/revoke',handler:(c,r)=>revokeGrant(c,r.params.id,r.body)},
 {method:'GET',path:'/shared-skills',handler:c=>sharedList(c)},
 {method:'GET',path:'/shared-skills/:id',handler:(c,r)=>sharedView(c,r.params.id,r.query.get('japanPlan'))},
 {method:'POST',path:'/shared-skills/:id/start',idempotency:'required',handler:(c,r)=>startShared(c,r.params.id,r.body,r.op)},
]);
