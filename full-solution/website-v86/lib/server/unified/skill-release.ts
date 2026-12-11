import {KIND,type SkillData,type SkillVersionData} from '../../unified/domain';
import {contentHash,type Guidance} from '../../unified/skill-schema';
import {releaseRequestSchema,releaseReviewSchema,releaseCompareSchema,releaseChanges,releaseCanonical,publicationProjection,type ReleaseRequest} from '../../unified/skill-release';
import {type Draft,nextPatch,semverCmp} from '../../unified/skill-draft';
import {type Ctx,type Rec,type Plan,need,list,sha256,recordVersionGuard,commit,at,uid} from './db';
import {parse} from './api';
import {uFail} from '../../unified/errors';
type OwnedVersion=SkillVersionData&{sharedFrom?:unknown;sharedCopy?:boolean;group?:string[]};
type OwnedSkill=SkillData&{draftHash:string;draftVersion:number};
export type ReleaseReview={id:string;hash:string;statement:string;at:string;actor:string;draftHash:string;baselineId:string|null;request:ReleaseRequest};
export type ReleaseGate=(c:Ctx,sk:any,request:ReleaseRequest)=>Promise<any>;
async function sources(c:Ctx,sk:Rec<OwnedSkill>){
 const ids=[...new Set([...sk.data.materialIds,...sk.data.draft.steps.flatMap(step=>(step.sources??[]).map(source=>source.material))])].sort();
 const rows=ids.length?(await c.db.prepare('SELECT id,version,deleted_at FROM u_records WHERE owner=? AND kind=? AND id IN (SELECT value FROM json_each(?))').bind(c.owner,KIND.material,JSON.stringify(ids)).all<{id:string;version:number;deleted_at:string|null}>()).results:[];
 const byId=new Map(rows.map(row=>[row.id,row]));const pins=ids.map(id=>({id,version:byId.get(id)?.version??null,deletedAt:byId.get(id)?.deleted_at??null}));
 const guard={sql:`NOT EXISTS(SELECT 1 FROM json_each(?) p LEFT JOIN u_records m ON m.owner=? AND m.kind=? AND m.id=json_extract(p.value,'$.id') WHERE NOT(m.version IS json_extract(p.value,'$.version') AND m.deleted_at IS json_extract(p.value,'$.deletedAt')))`,vals:[JSON.stringify(pins),c.owner,KIND.material]};
 return{pins,guard};
}
export async function publicationSourceGuard(c:Ctx,skill:Rec<OwnedSkill>){return(await sources(c,skill)).guard;}
async function context(c:Ctx,id:string){const skill=await need<OwnedSkill>(c,KIND.skill,id,'这个方法');
 const versions=(await list<OwnedVersion>(c,KIND.skillVersion,{parentId:id,limit:500})).filter(v=>!v.data.sharedFrom&&!v.data.sharedCopy&&v.data.skillId===id).sort((a,b)=>semverCmp(b.data.version,a.data.version));
 return{skill,versions};}
const viewVersion=(v:Rec<OwnedVersion>|null)=>v?{id:v.id,label:v.data.version,hash:v.data.contentHash,state:v.data.state}:null;
export async function releaseCompare(c:Ctx,id:string,query:URLSearchParams){const raw=Object.fromEntries(query);delete raw.space;const p=parse(releaseCompareSchema,raw),ctx=await context(c,id),{skill,versions}=ctx;
 const select=(key:string)=>{const found=versions.find(v=>v.id===key);if(!found)uFail('NOT_FOUND','所选版本不存在，或不属于这个 Skill。');return found;};
 const baseline=p.base==='none'?null:p.base==='latest'?versions[0]??null:select(p.base),target=p.target==='draft'?null:select(p.target);
 const projection=target?{guidance:target.data.guidance as Draft,stripped:[]}:publicationProjection(skill.data.draft as Draft),diff=releaseChanges(baseline?.data.guidance as Draft??null,projection.guidance),source=await sources(c,skill);
 return{skill:{id,title:skill.data.draft.title,version:skill.version,draftHash:skill.data.draftHash},stateHash:await sha256(releaseCanonical({revision:skill.version,baseline:baseline?.version??null,pins:source.pins})),baseline:viewVersion(baseline),target:target?viewVersion(target):{id:'draft',label:'draft',hash:await contentHash(projection.guidance as Guidance),state:'draft'},...diff,stripped:projection.stripped,
 versions:versions.map(viewVersion),defaults:{version:versions.length?nextPatch(versions[0].data.version):'1.0.0',changelog:'',visibility:skill.data.visibility,group:skill.data.group??[],acknowledgeRisks:false},demo:c.demo};
}
async function preview(c:Ctx,id:string,body:unknown,gateFor:ReleaseGate){
 const parsed=parse(releaseRequestSchema,body),request={...parsed,group:parsed.visibility==='group'?[...new Set(parsed.group)]:[]};
 const {skill,versions}=await context(c,id),baseline=versions[0]??null,projection=publicationProjection(skill.data.draft as Draft);
 const target={...projection.guidance,version:request.version,changelog:request.changelog,visibility:request.visibility},source=await sources(c,skill);
 const diff=releaseChanges(baseline?.data.guidance as Draft??null,target);
 if(releaseCanonical(baseline?.data.group??[])!==releaseCanonical(request.group))diff.changes.push({part:'permissions',key:'group',field:'group',state:'changed',before:baseline?.data.group??[],after:request.group});
 diff.summary={total:diff.changes.length,added:diff.changes.filter(x=>x.state==='added').length,removed:diff.changes.filter(x=>x.state==='removed').length,changed:diff.changes.filter(x=>x.state==='changed').length};diff.flags.permissionsChanged=diff.changes.some(x=>x.part==='permissions');
 const gate=await gateFor(c,skill,request);
 const reviewHash=await sha256(releaseCanonical({...(gate.deliveryHash?{delivery:gate.deliveryHash}:{}),skill:id,revision:skill.version,draftHash:skill.data.draftHash,baseline:baseline?{id:baseline.id,version:baseline.version,hash:baseline.data.contentHash}:null,request,target,pins:source.pins}));
 return{skill,baseline,target,guards:[source.guard,...(gate.delivery?.guards??[]),...(baseline?[recordVersionGuard(c.owner,KIND.skillVersion,baseline.id,baseline.version)]:[])],report:{skill:{id,title:skill.data.draft.title,version:skill.version,draftHash:skill.data.draftHash},baseline:viewVersion(baseline),target:{id:'preview',label:request.version,hash:await contentHash(target as Guidance),state:'preview'},...diff,stripped:projection.stripped,request,reviewHash,gate:{ok:gate.ok,checks:gate.checks},demo:c.demo}};
}
export async function releasePreview(c:Ctx,id:string,body:unknown,gateFor:ReleaseGate){const report=(await preview(c,id,body,gateFor)).report;
 const row=await c.db.prepare("SELECT meta FROM u_audit WHERE owner=? AND object_kind=? AND object_id=? AND action='skill.release.review' AND json_extract(meta,'$.review.hash')=? ORDER BY at DESC,id LIMIT 1").bind(c.owner,KIND.skill,id,report.reviewHash).first<{meta:string}>();
 return{...report,review:row?(JSON.parse(row.meta) as {review:ReleaseReview}).review:null};}
export async function acknowledgeRelease(c:Ctx,id:string,body:unknown,op:Plan['op'],gateFor:ReleaseGate){
 const p=parse(releaseReviewSchema,body),result=await preview(c,id,p.request,gateFor);
 if(p.reviewHash!==result.report.reviewHash)uFail('VERSION_CONFLICT','草稿、基准版本、资料或发布选项已经变化，请重新预览后核对。');
 const review:ReleaseReview={id:uid(),hash:p.reviewHash,statement:p.statement,at:at(c),actor:c.account,draftHash:result.skill.data.draftHash,baselineId:result.baseline?.id??null,request:result.report.request};
 const saved=await commit(c,{op,guards:[recordVersionGuard(c.owner,KIND.skill,result.skill.id,result.skill.version),...result.guards],audit:[{action:'skill.release.review',kind:KIND.skill,id,meta:{review}}]},()=>({review}));
 return saved.replayed?saved.response:{review};
}
export async function checkedReleaseReview(c:Ctx,id:string,reviewId:string,request:ReleaseRequest,gateFor:ReleaseGate){
 const row=await c.db.prepare("SELECT id,meta FROM u_audit WHERE owner=? AND object_kind=? AND object_id=? AND action='skill.release.review' AND json_extract(meta,'$.review.id')=? LIMIT 1").bind(c.owner,KIND.skill,id,reviewId).first<{id:string;meta:string}>();
 if(!row)uFail('VALIDATION_FAILED','没有找到本次发布的变更核对记录，请先预览并确认。');
 const review=(JSON.parse(row.meta) as {review:ReleaseReview}).review,result=await preview(c,id,request,gateFor);
 if(review.hash!==result.report.reviewHash)uFail('VERSION_CONFLICT','草稿、基准版本、资料或发布选项已经变化，请重新预览后核对。');
 return{review,guards:[...result.guards,{sql:'EXISTS(SELECT 1 FROM u_audit WHERE owner=? AND id=?)',vals:[c.owner,row.id]}]};
}
