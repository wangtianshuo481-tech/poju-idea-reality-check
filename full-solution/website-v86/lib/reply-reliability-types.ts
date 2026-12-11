import type {ModelGrounding,BoundGrounding} from './grounding-types';
/** A next step is a manual interface entry, never an executed tool or permission. */
export const REPLY_NEXT_ACTIONS=['paste_text','select_material','review_sources','edit_draft','open_public_search'] as const;
export type ReplyNextAction=typeof REPLY_NEXT_ACTIONS[number];
export interface ReplyBlock {kind:'paragraph'|'code';text:string;sourceIds:string[];segmentIds:string[];grounding?:ModelGrounding;}
export interface ReplyEvidenceBlock {kind:ReplyBlock['kind'];start:number;end:number;textHash:string;sourceIds:string[];segmentIds:string[];grounding?:BoundGrounding;}
export interface ReplyChecks {version:1;kind:'deterministic';checkedConstraints:number;coverage:'explicit_revision_patterns_only';semanticVerification:'not_performed';}
export interface ReplyEvidence {version:1|2;contract:'blocks_v3'|'blocks_v4';blocks:ReplyEvidenceBlock[];nextActions:ReplyNextAction[];checks?:ReplyChecks;}
export interface ReplySourceSegment {id:string;sourceId:string;segmentId:string;page?:number;start:number;end:number;textHash:string;}
export interface RuntimeCapability {id:string;state:'available'|'needs_input'|'manual_action_only'|'unavailable';description:string;nextAction?:ReplyNextAction;}
