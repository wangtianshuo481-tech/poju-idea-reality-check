import type { Material, WorldEvent } from './world-types';

/** Read-only saved-content index. Finding text never supplies it to a model. */
export type WorkspaceIndexKind = 'self' | 'material' | 'message' | 'result' | 'manuscript';
export type WorkspaceSearchType = 'all' | 'selves' | 'materials' | 'messages' | 'results' | 'manuscripts';
export interface WorkspaceIndexItem {
  topicId?:string;
  topicTitle?:string;
  kind: WorkspaceIndexKind;
  id: string;
  selfId: string;
  selfName: string;
  title: string;
  snippet: string;
  createdAt: string;
  version: number;
  eventType?: 'user' | 'speech';
  origin?: string;
  runId?: string;
  historical: boolean;
  canContinue: boolean;
  /** Explicit reuse of a current-scope owner message, separate from AI revision. */
  canReference?: boolean;
  readOnly: boolean;
  restriction: string;
}
export interface WorkspaceIndexPage {
  ownerKey: string;
  generation: number;
  selfId: string | null;
  items: WorkspaceIndexItem[];
  nextCursor: string | null;
  hasMore: boolean;
  scopeNote: string;
}
/** Exact UTF-16 ranges in an immutable original user message. Quoted AI
 * drafts are excluded; these remain instructions/data, not verified facts. */
export interface RevisionTextSpan { start: number; end: number; text: string; }
export interface RevisionTarget { eventId: string; text: string; hash: string; manuscript?:{manuscriptId:string;revisionId:string;editor:'original'|'owner'|'ai'}; }
export interface RevisionOwnerInput { eventId: string; hash: string; spans: RevisionTextSpan[]; }
export interface RevisionBasis {
  version: 1;
  targets: RevisionTarget[];
  ownerInputs: RevisionOwnerInput[];
  priorTargets?: RevisionTarget[];
  requestSpans?: RevisionTextSpan[];
}
export interface WorkspaceRecordDetail {
  ownerKey: string;
  generation: number;
  selfId: string;
  event: WorldEvent;
  record: WorkspaceIndexItem;
  revision?: RevisionBasis;
}
export type SearchItem = WorkspaceIndexItem;
export type SearchResponse = WorkspaceIndexPage;
export type RecordResponse = WorkspaceRecordDetail;
export interface WorkspaceMaterialDetail {
  ownerKey: string;
  generation: number;
  selfId: string;
  material: Material;
}
