import {validateGrounding} from './grounding';
import type {Self,Run,WorldEvent,Material,Memory} from '../world-types';
import type {OriginProfile,SelfWorkspace} from '../studio-types';
import type {CapabilityPackage} from '../capability-types';
import type {Manuscript} from '../manuscript-types';
import {manuscriptContinuationMarker} from '../manuscript-types';
import {contextReceiptSchema} from '../continuity-types';
import {materialSourceSegments,provenanceTextHash} from '../material-provenance';
import {profileContextVersion} from '../studio-types';
import {validateReplyEvidence} from './reply-reliability';
import {fail,sha} from './store';

type Stored=Run&{_inputEventId?:string;_selectedMaterialIds:string[];_versions:Record<string,number>;_materials:Record<string,number>;_memories:Record<string,number>;_requestHash:string;_skillId?:string};
interface Data {selves:Self[];runs:Stored[];events:WorldEvent[];materials:Material[];memories:Memory[];profiles:OriginProfile[];workspaces:SelfWorkspace[];capabilityPackages:CapabilityPackage[];manuscripts?:Manuscript[];}

/** These checks authenticate preserved relationships and bytes, not semantic
 * support. Old mutable source versions remain inert historical references. */
export async function validateCompletionBackup(data:Data){
 const selves=new Map(data.selves.map(value=>[value.id,value])),events=new Map(data.events.map(value=>[value.id,value])),materials=new Map(data.materials.map(value=>[value.id,value])),memories=new Map(data.memories.map(value=>[value.id,value])),profiles=new Map(data.profiles.map(value=>[value.id,value])),workspaces=new Map(data.workspaces.map(value=>[value.selfId,value]));
 const invalid=()=>fail(400,'backup_context_receipt','本轮依据或回复段落的归属、版本、原文摘要无法核对，尚未恢复。');
 const segmentCache=new Map<string,ReturnType<typeof materialSourceSegments>>();
 for(const run of data.runs){
  const receipt=run.contextReceipt,segments=run.sourceSegments??[];
  if((receipt||run.replyEvidence||run.sourceSegments)&&(run.kind!=='talk'||run.otherSelfId))invalid();
  if((run.replyEvidence||run.sourceSegments)&&!receipt)invalid();
  if(receipt&&(run.sourceSegments===undefined||run.beats.length>0&&!run.replyEvidence))invalid();
  if(receipt){
   const parsed=contextReceiptSchema.safeParse(receipt);if(!parsed.success)invalid();
   if(receipt.contextHash!==run._requestHash||receipt.input.hash!==await sha(run.input)||receipt.input.chars!==run.input.length||receipt.actors.length!==1||receipt.actors[0].id!==run.selfId)invalid();
   for(const actor of receipt.actors){const current=selves.get(actor.id);if(!current||actor.version>current.version||actor.version>(run._versions[actor.id]??0))invalid();}
   const workspace=workspaces.get(run.selfId),scope=receipt.workspace;
   if(scope){
    if(!workspace||scope.version>workspace.version||scope.profileContextVersion!==(run.profileContextVersion??1)||scope.profileContextVersion>profileContextVersion(workspace))invalid();
    if(scope.profileId!==null){const profile=profiles.get(scope.profileId);if(!profile||scope.profileVersion===null||scope.profileVersion>profile.version)invalid();}
    if(scope.profileContextVersion===profileContextVersion(workspace)&&(scope.profileId!==workspace?.profileId||scope.profileVersion!==workspace?.profileVersion))invalid();
   }else if((run.profileContextVersion??1)>1)invalid();
   const input=run._inputEventId?events.get(run._inputEventId):undefined;if(!input||input.text!==run.input)invalid();
   const checkEvent=async(ref:{id:string;hash:string;chars:number},kind:'history'|'selected'|'target'|'owner',type?:WorldEvent['type'])=>{
    const event=events.get(ref.id);if(!event||event.selfId!==run.selfId||await sha(event.text)!==ref.hash||ref.chars>event.text.length||kind!=='owner'&&ref.chars!==event.text.length||type&&event.type!==type)invalid();
    if((event!.profileContextVersion??1)!==(run.profileContextVersion??1))invalid();
    if((kind==='history'||kind==='selected')&&event!.topicId!==run.topicId)invalid();
    if(kind!=='history'&&!input?.sourceIds?.includes(ref.id))invalid();
    if((kind==='selected'||kind==='owner')&&event!.type!=='user'||kind==='target'&&event!.type!=='speech')invalid();
   };
   for(const ref of receipt.history)await checkEvent(ref,'history',ref.type);
   for(const ref of receipt.selectedHistory)await checkEvent(ref,'selected');
   for(const ref of receipt.revision?.targets??[]){const manuscript=(data.manuscripts??[]).find(value=>value.selfId===run.selfId&&value.revisions.some(revision=>revision.id===ref.id));if(!manuscript){await checkEvent(ref,'target');continue;}const revision=manuscript.revisions.find(value=>value.id===ref.id)!,source=events.get(revision.sourceEventId),text=revision.content??source?.text;if(!source||source.selfId!==run.selfId||source.type!=='speech'||!input?.sourceIds?.includes(source.id)||!run.input.includes(manuscriptContinuationMarker({manuscriptId:manuscript.id,revisionId:revision.id}))||!text||await sha(source.text)!==revision.sourceHash||await sha(text)!==ref.hash||text.length!==ref.chars)invalid();}
   for(const ref of receipt.revision?.ownerInputs??[])await checkEvent(ref,'owner');
   for(const ref of receipt.materials){const material=materials.get(ref.id);if(!material||material.selfId!==run.selfId||ref.version>material.version||(run._materials[ref.id]??0)!==ref.version)invalid();if(!ref.bodyProvided){if(ref.chars!==0||ref.hash!==await sha(''))invalid();}else if(ref.version===material!.version){if(material!.deletion||ref.hash!==await sha(material!.text)||ref.chars!==material!.text.length)invalid();}}
   for(const ref of receipt.memories){const memory=memories.get(ref.id),version=ref.version;if(!memory||memory.selfId!==run.selfId||version>memory.version||(run._memories[ref.id]??0)!==version)invalid();if(version===memory!.version)if(ref.hash!==await sha(memory!.text)||ref.chars!==memory!.text.length)invalid();}
   const method=run._skillId??run.capability?.skillId;if(receipt.method?.id!==method&&(receipt.method!==null||method!==undefined))invalid();
   const allowedCreator=new Set(run.capability?.sourceIds??[]),pack=run.capability?data.capabilityPackages.find(value=>value.id===run.capability!.packageId):undefined,release=pack?.releases.find(value=>value.id===run.capability?.releaseId);
   for(const ref of receipt.creatorSources){if(!allowedCreator.has(ref.id))invalid();const source=release?.content.sources.find(value=>'cap-'+release.id+'-'+value.id===ref.id);if(source?.text&&(ref.hash!==await sha(source.text)||ref.chars!==source.text.length))invalid();}
  }
  const bySegment=new Map(segments.map(value=>[value.id,value]));if(bySegment.size!==segments.length)invalid();
  for(const segment of segments){
   const material=materials.get(segment.sourceId),ref=receipt?.materials.find(value=>value.id===segment.sourceId);
   if(!material||material.selfId!==run.selfId||!run._selectedMaterialIds?.includes(segment.sourceId)||!ref?.bodyProvided||segment.id!=='seg_'+(await provenanceTextHash(segment.sourceId+'\0'+segment.segmentId+'\0'+segment.textHash)).slice(0,32)||segment.end<=segment.start)invalid();
   if(ref!.version===material!.version){const key=material!.id+':'+material!.version;let cached=segmentCache.get(key);if(!cached){cached=materialSourceSegments(material!.id,material!.text,material!.provenance);segmentCache.set(key,cached);}const same=(await cached).find(value=>value.id===segment.id);if(!same||same.sourceId!==segment.sourceId||same.segmentId!==segment.segmentId||same.page!==segment.page||same.start!==segment.start||same.end!==segment.end||same.textHash!==segment.textHash)invalid();}
  }
  if(run.replyEvidence){
   if(run.beats.length!==1)invalid();await validateReplyEvidence(run.replyEvidence,run.beats[0].line);
   const cited=new Set(run.replyEvidence.blocks.flatMap(block=>block.sourceIds));if(cited.size!==run.beats[0].sourceIds.length||run.beats[0].sourceIds.some(id=>!cited.has(id)))invalid();
   const supplied=new Set([...(receipt?.history??[]),...(receipt?.selectedHistory??[]),...(receipt?.memories??[]),...(receipt?.materials??[]),...(receipt?.creatorSources??[]),...(receipt?.revision?.ownerInputs??[])].map(ref=>ref.id));if([...cited].some(id=>!supplied.has(id)))invalid();
   await validateGrounding(run.replyEvidence,async id=>{
    if(id===null)return{hash:await sha(run.input),chars:run.input.length,kind:'input',text:run.input};
    const ref=[...(receipt?.history??[]),...(receipt?.selectedHistory??[]),...(receipt?.memories??[]),...(receipt?.materials??[]).filter(r=>r.bodyProvided),...(receipt?.creatorSources??[]),...(receipt?.revision?.ownerInputs??[])].find(r=>r.id===id);if(!ref)return;
    const event=events.get(id),memory=memories.get(id),material=materials.get(id),pack=run.capability?data.capabilityPackages.find(p=>p.id===run.capability!.packageId):undefined,release=pack?.releases.find(r=>r.id===run.capability!.releaseId),creator=release?.content.sources.find(s=>'cap-'+release!.id+'-'+s.id===id);
    const text=event?.text??memory?.text??material?.text??creator?.text;return{hash:ref.hash,chars:ref.chars,kind:event?(event.type==='user'?'owner':'ai'):memory?'memory':material?'source':'creator',...(text!==undefined&&await sha(text)===ref.hash?{text}:{})};
   });
   for(const block of run.replyEvidence.blocks)for(const id of block.segmentIds){const segment=bySegment.get(id);if(!segment||!block.sourceIds.includes(segment.sourceId))invalid();}
  }
 }
}
