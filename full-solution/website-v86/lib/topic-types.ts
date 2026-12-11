/** Missing topicId in old records is the retained legacy conversation, never a
 * new topic. New topics share only explicitly authorized self-wide context. */
export const LEGACY_TOPIC = 'legacy';
export interface Topic { id:string; selfId:string; title:string; status:'active'|'archived'; version:number; epoch:number; createdAt:string; updatedAt:string; legacy?:true; }
export interface TopicSelection { topicId?:string; topicEpoch?:number; }
export interface TopicList { ownerKey:string; generation:number; selfId:string; topics:Topic[]; }
export interface TopicMutation { ownerKey:string; generation:number; selfId:string; topic:Topic; operationId:string; requestHash:string; }
export const topicIdOf = (value:{topicId?:string}|undefined|null) => value?.topicId ?? LEGACY_TOPIC;
/** Existing legacy draft rows keep id=selfId. New topic UUIDs are globally
 * unique and import validation rejects collisions with any other object ID. */
export const topicDraftId = (selfId:string,topicId?:string) => topicId ?? selfId;
