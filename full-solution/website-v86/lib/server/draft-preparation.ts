import {z} from 'zod';
import type {DraftPreparation,DraftPreparationInspection} from '../draft-types';
import {draftMaterialRef,draftSkillHash} from '../draft-types';
import type {Self,Material} from '../world-types';
import type {SelfWorkspace} from '../studio-types';
import {profileContextVersion} from '../studio-types';
import type {CapabilityBinding,CapabilityGrant,CapabilityPackage} from '../capability-types';
import {CAPABILITY_DEPENDENCIES} from '../capability-types';
import {type Database,type Meta,object,list,now,fail} from './store';
import {lifecycleHiddenSources} from './self-lifecycle';
import {marketRightValid} from './market-access';

const id=z.string().min(1).max(100).regex(/^[\w-]+$/),positive=z.number().int().positive(),hash=z.string().regex(/^[a-f0-9]{64}$/);
export const draftReferenceSchema=z.object({version:positive,hash}).strict();
export const draftPreparationSchema=z.object({
 version:z.literal(1),lifecycleVersion:z.number().int().nonnegative(),profileContextVersion:positive,
 profileId:id.nullable(),profileVersion:positive.nullable(),
 materials:z.array(z.object({id,version:positive,hash}).strict()).max(4),
 skillId:id.optional(),skillHash:hash.optional(),
 capability:z.object({bindingId:id,bindingVersion:positive,grantId:id,grantVersion:positive,packageId:id,releaseId:id,releaseHash:hash,skillId:id}).strict().optional(),
 policy:z.enum(['auto','none'])
}).strict().superRefine((value,ctx)=>{
 if((value.skillId===undefined)!==(value.skillHash===undefined))ctx.addIssue({code:z.ZodIssueCode.custom,message:'方法标识与版本摘要必须同时保存。'});
 if(value.skillId!==undefined&&value.capability!==undefined)ctx.addIssue({code:z.ZodIssueCode.custom,message:'一次准备只能明确选择一种方法。'});
 if((value.profileId===null)!==(value.profileVersion===null))ctx.addIssue({code:z.ZodIssueCode.custom,message:'资料标识和授权版本不完整。'});
 if(new Set(value.materials.map(item=>item.id)).size!==value.materials.length)ctx.addIssue({code:z.ZodIssueCode.custom,message:'材料选择不能重复。'});
});

interface C {db:Database;owner:string;}

/** Read-only current authority check. It neither consumes a trial nor loads bodies into a model. */
export async function inspectDraftPreparation(c:C,m:Meta,selfId:string,preparation:DraftPreparation):Promise<DraftPreparationInspection> {
 const inspection:DraftPreparationInspection={scopeValid:true,validMaterialIds:[],skillValid:false,capabilityValid:false,issues:[]};
 const actor=await object<Self>(c.db,m,'self',selfId),workspace=(await list<SelfWorkspace>(c.db,m,'workspace',selfId,1))[0];
 const issue=(kind:DraftPreparationInspection['issues'][number]['kind'],message:string,id?:string)=>inspection.issues.push({kind,...(id?{id}:{}),message});
 if(!actor||actor.trashedAt||(actor.lifecycleVersion??0)!==preparation.lifecycleVersion||profileContextVersion(workspace)!==preparation.profileContextVersion||(workspace?.profileId??null)!==preparation.profileId||(workspace?.profileVersion??null)!==preparation.profileVersion){
  inspection.scopeValid=false;issue('scope','资料授权或分身范围已变化；正文保留，方法与材料待重新选择。');
  return inspection;
 }
 const hidden=preparation.materials.length?await lifecycleHiddenSources(c,m):new Set<string>();
 for(const ref of preparation.materials){
  const material=await object<Material>(c.db,m,'material',ref.id);
  if(material&&material.selfId===selfId&&material.attached&&!hidden.has(material.id)&&material.version===ref.version&&(await draftMaterialRef(material)).hash===ref.hash)inspection.validMaterialIds.push(ref.id);
  else issue('material','这份材料已变更、解除或不可用，待重新选择。',ref.id);
 }
 if(preparation.skillId){
  inspection.skillValid=!!workspace&&(await draftSkillHash(workspace,preparation.skillId))===preparation.skillHash;
  if(!inspection.skillValid)issue('skill','这项方法已停用或内容改变，待重新选择。',preparation.skillId);
 }
 if(preparation.capability){
  const ref=preparation.capability,binding=await object<CapabilityBinding>(c.db,m,'capability_binding',ref.bindingId),grant=await object<CapabilityGrant>(c.db,m,'capability_grant',ref.grantId),pack=await object<CapabilityPackage>(c.db,m,'capability_package',ref.packageId),release=pack?.releases.find(item=>item.id===ref.releaseId),method=release?.content.methods.find(item=>item.id===ref.skillId);
  inspection.capabilityValid=!!(binding&&binding.selfId===selfId&&binding.enabled&&binding.version===ref.bindingVersion&&binding.grantId===ref.grantId&&binding.packageId===ref.packageId&&binding.releaseId===ref.releaseId&&grant&&grant.version===ref.grantVersion&&grant.packageId===ref.packageId&&grant.releaseId===ref.releaseId&&(!grant.expiresAt||grant.expiresAt>now())&&release&&release.hash===ref.releaseHash&&method&&method.dependencies.every(dependency=>CAPABILITY_DEPENDENCIES[dependency]?.available)&&await marketRightValid(c.db,c.owner,pack?.marketDelivery,true)&&await marketRightValid(c.db,c.owner,grant.marketDelivery,true));
  if(!inspection.capabilityValid)issue('capability','这项方法的版本、授权或试用状态已变化，待重新选择。',ref.bindingId);
 }
 return inspection;
}

/** Saving a new preparation is explicit; stale references are never silently upgraded. */
export async function validateDraftPreparation(c:C,m:Meta,selfId:string,preparation:DraftPreparation):Promise<void> {
 const checked=await inspectDraftPreparation(c,m,selfId,preparation);
 if(checked.issues.length)fail(409,'draft_preparation_changed',checked.issues[0].message);
}
