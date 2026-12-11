export const DELETED_MATERIAL_TEXT='〔此材料原文已永久清除〕';
export const DELETED_MATERIAL_TITLE='已清除材料';
export interface MaterialDeletionMark {version:1;contentHash:string;deletedAt:string;}
export interface MaterialDeletionRecord {materialId:string;selfId:string;contentHash:string;deletedAt:string;operationId:string;generation:number;retainedMaterialIds:string[];}
export interface MaterialDeletionCounts {materialVersions:number;operationReceipts:number;activeRuns:number;retainedEvents:number;retainedMemories:number;independentPackages:number;retainedCopies:number;}
export interface MaterialDeletionPreview {
 kind:'material-deletion-preview';ownerKey:string;generation:number;materialId:string;selfId:string;
 title:string;version:number;contentHash:string;baseRevision:number;lifecycleVersion:number;
 counts:MaterialDeletionCounts;canDelete:boolean;blockedReason?:string;retainedCopies:{materialId:string;selfId:string;title:string;scope?:'temporary-task'}[];
 scope:'all_generations_same_material';historyRetained:true;externalBackupsPreserved:true;
}
export interface MaterialDeletionReceipt {
 kind:'material-deletion';ownerKey:string;generation:number;materialId:string;selfId:string;
 operationId:string;requestHash:string;deletedAt:string;contentHash:string;counts:MaterialDeletionCounts;
 scope:'all_generations_same_material';historyRetained:true;externalBackupsPreserved:true;
}
