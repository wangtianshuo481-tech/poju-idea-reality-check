import type {Material} from './world-types';
import type {SelfWorkspace} from './studio-types';
import {canonicalCreationRequest,creationRequestHash,SKILL_CATALOG} from './studio-types';

/** References only: a prepared draft never copies material or method bodies. */
export interface DraftMaterialRef {id:string;version:number;hash:string;}
export interface DraftCapabilityRef {bindingId:string;bindingVersion:number;grantId:string;grantVersion:number;packageId:string;releaseId:string;releaseHash:string;skillId:string;}
export interface DraftPreparation {
 version:1;
 lifecycleVersion:number;
 profileContextVersion:number;
 profileId:string|null;
 profileVersion:number|null;
 materials:DraftMaterialRef[];
 skillId?:string;
 skillHash?:string;
 capability?:DraftCapabilityRef;
 policy:'auto'|'none';
}
export interface DraftReference {version:number;hash:string;}
export interface DraftPreparationInspection {
 scopeValid:boolean;
 validMaterialIds:string[];
 skillValid:boolean;
 capabilityValid:boolean;
 issues:{kind:'scope'|'material'|'skill'|'capability';id?:string;message:string}[];
}
export interface DraftSnapshot {text:string;preparation?:DraftPreparation;}

export function draftPreparationsEqual(a:DraftPreparation|undefined,b:DraftPreparation|undefined):boolean {
 return canonicalCreationRequest({preparation:a})===canonicalCreationRequest({preparation:b});
}
export function draftSnapshotEqual(a:DraftSnapshot,b:DraftSnapshot):boolean {
 return a.text===b.text&&draftPreparationsEqual(a.preparation,b.preparation);
}
export function draftSnapshotHash(snapshot:DraftSnapshot):Promise<string> {
 return creationRequestHash({text:snapshot.text,preparation:snapshot.preparation});
}
export async function makeDraftReference(draft:DraftSnapshot&{version:number}):Promise<DraftReference> {
 return {version:draft.version,hash:await draftSnapshotHash(draft)};
}
export function draftOperationHash(body:Record<string,unknown>):Promise<string> {
 return creationRequestHash({route:'draft',...body});
}
export async function draftMaterialRef(material:Material):Promise<DraftMaterialRef> {
 return {id:material.id,version:material.version,hash:await creationRequestHash({id:material.id,version:material.version,text:material.text,attitude:material.attitude,notes:material.notes})};
}
/** A method ID alone cannot identify an edited custom method or changed catalog. */
export async function draftSkillHash(workspace:Pick<SelfWorkspace,'skills'|'customSkills'>,skillId:string):Promise<string|null> {
 if(!workspace.skills.includes(skillId))return null;
 const builtIn=SKILL_CATALOG.find(skill=>skill.id===skillId&&skill.available&&skill.action==='talk');
 if(builtIn)return creationRequestHash({kind:'built_in',definition:builtIn});
 const custom=workspace.customSkills?.find(skill=>skill.id===skillId);
 return custom?creationRequestHash({kind:'custom',definition:custom}):null;
}
