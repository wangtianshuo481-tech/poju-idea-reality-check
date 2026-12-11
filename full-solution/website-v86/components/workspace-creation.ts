import type {Self,Material} from '../lib/world-types';
import type {SelfWorkspace} from '../lib/studio-types';
import {canonicalCreationRequest,creationRequestHash} from '../lib/studio-types';
import {validateMaterialBatchReceipt} from './material-batch-import';
import {validateMaterialProvenance,provenanceTextHash,type MaterialProvenanceV1} from '../lib/material-provenance';

const PROJECT='appgprj_6ae6151636a48191ab10f6bab3298873';
const record=(value:unknown):value is Record<string,unknown>=>Boolean(value&&typeof value==='object'&&!Array.isArray(value));
const validId=(value:unknown):value is string=>typeof value==='string'&&/^[\w-]{1,100}$/.test(value);
export const creationRecoveryKey=(ownerKey:string,generation:number)=>`studio:creation:${PROJECT}:${ownerKey}:${generation}`;
export interface CreationMarker {version:1;ownerKey:string;generation:number;operationId:string;requestHash:string;}
export interface FrozenCreation {marker:CreationMarker;body:Record<string,unknown>;materialHashes:Record<string,string>;}
export const canonicalCreationJSON=canonicalCreationRequest;
export const creationHash=creationRequestHash;
export function parseCreationMarker(value:unknown,ownerKey:string,generation:number):CreationMarker|null{
 if(!record(value)||Object.keys(value).sort().join(',')!=='generation,operationId,ownerKey,requestHash,version'||value.version!==1||value.ownerKey!==ownerKey||value.generation!==generation||!validId(value.operationId)||value.operationId.length<8||typeof value.requestHash!=='string'||!/^[a-f0-9]{64}$/.test(value.requestHash))return null;
 return value as unknown as CreationMarker;
}
export async function validateWorkspaceCreation(value:unknown,marker:CreationMarker,frozen?:FrozenCreation):Promise<{self:Self;workspace:SelfWorkspace;materialCount:number;materials:Material[]}>{
 if(!record(value)||!record(value.creationReceipt)||value.creationReceipt.operationId!==marker.operationId||value.creationReceipt.generation!==marker.generation||value.creationReceipt.requestHash!==marker.requestHash||!record(value.self)||!validId(value.self.id)||!record(value.workspace)||!validId(value.workspace.id)||value.workspace.selfId!==value.self.id)throw new Error('创建回执的操作、资料代际或分身归属不一致。输入保留，尚未确认创建结果。');
 const self=value.self as unknown as Self,workspace=value.workspace as unknown as SelfWorkspace;
 if(frozen){if(canonicalCreationRequest(frozen.marker)!==canonicalCreationRequest(marker)||await creationRequestHash(frozen.body)!==marker.requestHash)throw new Error('冻结的建立请求或PDF来源记录与原操作摘要不一致；没有确认或重发。');const expected=frozen.body;if(expected.existingSelfId&&self.id!==expected.existingSelfId)throw new Error('回执不是原来要启用的分身，尚未确认结果。');if(workspace.profileId!==expected.profileId||workspace.profileVersion!==expected.profileVersion)throw new Error('回执中的身份版本与本人选择不一致。');const items=expected.initialMaterials as Array<{clientItemId:string;title:string;text:string;provenance?:MaterialProvenanceV1}>|undefined;
  if(items?.length){await validateMaterialBatchReceipt(value.initialMaterialBatch,{operationId:marker.operationId,generation:marker.generation,selfId:self.id,items,hashes:frozen.materialHashes});}
  else if(value.initialMaterialBatch!==undefined)throw new Error('回执带有本次未选择的材料，尚未确认结果。');
 }
 const batch=value.initialMaterialBatch;
 if(batch!==undefined&&(!record(batch)||batch.operationId!==marker.operationId||batch.generation!==marker.generation||batch.selfId!==self.id||!Array.isArray(batch.receipts)||!Array.isArray(batch.materials)||batch.receipts.length!==batch.materials.length||batch.materials.some(material=>!record(material)||material.selfId!==self.id)))throw new Error('创建材料的回执归属不一致，尚未确认结果。');
 if(record(batch)&&Array.isArray(batch.receipts)&&Array.isArray(batch.materials)){
  if(batch.receipts.length<1||batch.receipts.length>3)throw new Error('创建材料的回执数量不一致，尚未确认结果。');
  const items:{clientItemId:string;title:string;text:string;provenance?:MaterialProvenanceV1}[]=[],hashes:Record<string,string>={},seen=new Set<string>();
  for(const receipt of batch.receipts){if(!record(receipt)||!validId(receipt.clientItemId)||seen.has(receipt.clientItemId)||!validId(receipt.materialId)||typeof receipt.contentHash!=='string'||!/^[a-f0-9]{64}$/.test(receipt.contentHash))throw new Error('创建材料的逐份来源回执不完整，尚未确认结果。');seen.add(receipt.clientItemId);const material=batch.materials.find(item=>record(item)&&item.id===receipt.materialId);if(!record(material)||typeof material.text!=='string'||!material.text.trim()||material.text.length>12000||typeof material.title!=='string'||!material.title.trim()||material.title.length>200||await provenanceTextHash(material.text)!==receipt.contentHash)throw new Error('创建材料的正文摘要无法核对，尚未确认结果。');if(material.provenance!==undefined)await validateMaterialProvenance(material.text,material.provenance as MaterialProvenanceV1);items.push({clientItemId:receipt.clientItemId,title:material.title,text:material.text,...(material.provenance!==undefined?{provenance:material.provenance as MaterialProvenanceV1}:{})});hashes[receipt.clientItemId]=receipt.contentHash;}
  // A recovered marker has no private request body on this device. The server's
  // read-only operation endpoint binds its original request hash; here we still
  // verify every returned body and declared PDF coordinate before displaying it.
  await validateMaterialBatchReceipt(batch,{operationId:marker.operationId,generation:marker.generation,selfId:self.id,items,hashes});
 }
 return {self,workspace,materialCount:record(batch)&&Array.isArray(batch.receipts)?batch.receipts.length:0,materials:record(batch)&&Array.isArray(batch.materials)?batch.materials as Material[]:[]};
}
