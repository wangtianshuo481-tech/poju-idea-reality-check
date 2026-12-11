import type { WorkspaceIndexItem, WorkspaceRecordDetail } from './workspace-index-types';
export type ManuscriptDesignation = 'kept' | 'final';
export interface ManuscriptReference {manuscriptId:string;revisionId:string;}
export const MANUSCRIPT_CONTINUATION_HEADING='请继续修改这份保留稿（稿件 ';
export function manuscriptContinuationMarker(ref:ManuscriptReference){return `${MANUSCRIPT_CONTINUATION_HEADING}${ref.manuscriptId}，版本 ${ref.revisionId}）。`;}
const manuscriptMarkerPattern=/请继续修改这份保留稿（稿件 [\w-]{1,100}，版本 [\w-]{1,100}）。/g;
export function manuscriptMarkers(text:string){return [...text.matchAll(manuscriptMarkerPattern)].map(match=>match[0]);}
export function withoutManuscriptMarkers(text:string){return text.replace(manuscriptMarkerPattern,'');}
export function displayManuscriptMarkers(text:string){return text.replace(manuscriptMarkerPattern,'【已选择保留稿件】');}
/** Each revision keeps its original source. Owner edits are immutable text
 * snapshots; saving them does not supply them to a model or memory. */
export interface ManuscriptRevision {
  id: string;
  sourceEventId: string;
  sourceHash: string;
  parentRevisionId: string | null;
  restoredFromRevisionId?: string;
  content?: string;
  contentHash?: string;
  editor?: 'owner' | 'ai';
  suggestionId?: string;
  designation: ManuscriptDesignation;
  createdAt: string;
}
export interface Manuscript {
  id: string;
  selfId: string;
  title: string;
  currentRevisionId: string;
  version: number;
  revisions: ManuscriptRevision[];
  createdAt: string;
  updatedAt: string;
}
export interface ManuscriptListItem extends WorkspaceIndexItem {
  kind: 'manuscript';
  currentRevisionId: string;
  sourceEventId: string;
  designation: ManuscriptDesignation;
  revisionCount: number;
}
export interface ManuscriptPage {
  ownerKey: string;
  generation: number;
  selfId: string;
  items: ManuscriptListItem[];
  nextCursor: string | null;
  hasMore: boolean;
  scopeNote: string;
}
/** What the owner may still do with a kept version whose source reply is now review-only. AI actions never resume here. */
export interface ManuscriptRights { ownerEdit: boolean; fullExport: boolean; ownTextExport: boolean; aiActions: boolean; basis: string }
export interface ManuscriptDetail {
  ownerKey: string;
  generation: number;
  selfId: string;
  manuscript: Manuscript;
  selectedRevisionId: string;
  source: WorkspaceRecordDetail;
  rights?: ManuscriptRights;
  /** Lines of the selected version the owner wrote, present only when the version is restricted. */
  ownText?: string;
}
export interface ManuscriptMutation {
  operationId: string;
  requestHash: string;
  ownerKey: string;
  generation: number;
  selfId: string;
  manuscript: Manuscript;
}
export interface ManuscriptSuggestion {
  id:string; selfId:string; manuscriptId:string; revisionId:string; baseVersion:number;
  selfVersion:number; lifecycleVersion:number; start:number; end:number; selectionHash:string;
  instruction:string; status:'planning'|'completed'|'failed'|'cancelled'; result?:string;
  error?:{code:string;message:string}; usage?:{inputTokens:number;outputTokens:number;totalTokens:number};
  version:number; createdAt:string; updatedAt:string;
}
