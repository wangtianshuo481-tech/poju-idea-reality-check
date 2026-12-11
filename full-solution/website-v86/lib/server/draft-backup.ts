import type {Draft,Material,Self} from '../world-types';
import type {OriginProfile,SelfWorkspace} from '../studio-types';
import type {CapabilityBinding,CapabilityGrant,CapabilityPackage,CapabilityUse} from '../capability-types';
import {draftSnapshotHash,type DraftReference} from '../draft-types';
import {creationRequestHash,profileContextVersion} from '../studio-types';
import {fail} from './store';

/** Preparation metadata remains an inert past snapshot after import. This checks
 * ownership and immutable references; current availability is checked on restore
 * and send, so disabling or updating a selection does not destroy its backup. */
export async function validateDraftPreparationBackup(data:{runs:{selfId:string;topicId?:string;topicEpoch?:number;kind:string;otherSelfId?:string|null;input:string;_draftRef?:DraftReference;_selectedMaterialIds:string[];_skillId?:string;capability?:CapabilityUse}[];drafts:Draft[];selves:Self[];materials:Material[];profiles:OriginProfile[];workspaces:SelfWorkspace[];capabilityPackages:CapabilityPackage[];capabilityGrants:CapabilityGrant[];capabilityBindings:CapabilityBinding[]}){
 const selves=new Map(data.selves.map(value=>[value.id,value])),materials=new Map(data.materials.map(value=>[value.id,value])),profiles=new Map(data.profiles.map(value=>[value.id,value])),workspaces=new Map(data.workspaces.map(value=>[value.selfId,value]));
 const packages=new Map(data.capabilityPackages.map(value=>[value.id,value])),grants=new Map(data.capabilityGrants.map(value=>[value.id,value])),bindings=new Map(data.capabilityBindings.map(value=>[value.id,value]));
 const invalid=()=>fail(400,'backup_draft_preparation','草稿准备状态的归属、版本或来源无法核对，尚未恢复。');
 const drafts=new Map(data.drafts.map(draft=>[draft.topicId??draft.selfId,draft]));
 for(const run of data.runs){
  const ref=run._draftRef;if(!ref)continue;
  const draft=drafts.get(run.topicId??run.selfId);
  if(run.kind!=='talk'||run.otherSelfId||!draft||draft.selfId!==run.selfId||draft.topicId!==run.topicId||ref.version>draft.version)invalid();
  // A consumed or edited draft has advanced; its earlier full snapshot is not
  // retained by this file. Only an exact current version can be re-hashed.
  if(ref.version===draft!.version){
   if(draft!.topicEpoch!==run.topicEpoch||ref.hash!==await draftSnapshotHash(draft!)||draft!.text.trim()!==run.input)invalid();
   const prep=draft!.preparation;
   if(prep){
    if(JSON.stringify(prep.materials.map(item=>item.id))!==JSON.stringify(run._selectedMaterialIds)||prep.skillId!==run._skillId)invalid();
    if(prep.capability){const expected=prep.capability,used=run.capability;if(!used||expected.bindingId!==used.bindingId||expected.bindingVersion!==used.bindingVersion||expected.packageId!==used.packageId||expected.releaseId!==used.releaseId||expected.releaseHash!==used.releaseHash||expected.skillId!==used.skillId)invalid();}
    // No explicit method with auto policy can legitimately select a capability
    // from the submitted text; that resolved method is retained on the Run.
    else if(prep.policy==='none'&&run.capability)invalid();
   }
  }
 }
 for(const draft of data.drafts){
  const prepared=draft.preparation;if(!prepared)continue;
  const actor=selves.get(draft.selfId),workspace=workspaces.get(draft.selfId);
  if(!actor||prepared.lifecycleVersion>(actor.lifecycleVersion??0)||prepared.profileContextVersion>profileContextVersion(workspace)||!workspace&&prepared.profileId!==null)invalid();
  if(prepared.profileId!==null){const profile=profiles.get(prepared.profileId);if(!profile||prepared.profileVersion===null||prepared.profileVersion>profile.version)invalid();}
  for(const ref of prepared.materials){
   const material=materials.get(ref.id);
   if(!material||material.selfId!==draft.selfId||ref.version>material.version||material.deletion&&ref.version>=material.version)invalid();
   // A historical older version may no longer have its body in this backup.
   // An exact current version must retain the exact confirmed content hash.
   if(ref.version===material!.version&&ref.hash!==await creationRequestHash({id:material!.id,version:material!.version,text:material!.text,attitude:material!.attitude,notes:material!.notes}))invalid();
  }
  if(prepared.capability){
   const ref=prepared.capability,binding=bindings.get(ref.bindingId),grant=grants.get(ref.grantId),pack=packages.get(ref.packageId),release=pack?.releases.find(value=>value.id===ref.releaseId);
   if(!binding||binding.selfId!==draft.selfId||binding.packageId!==ref.packageId||ref.bindingVersion>binding.version||!grant||grant.packageId!==ref.packageId||grant.releaseId!==ref.releaseId||ref.grantVersion>grant.version||!release||release.hash!==ref.releaseHash||!release.content.methods.some(value=>value.id===ref.skillId))invalid();
   if(ref.bindingVersion===binding!.version&&(binding!.grantId!==ref.grantId||binding!.releaseId!==ref.releaseId))invalid();
  }
 }
}
