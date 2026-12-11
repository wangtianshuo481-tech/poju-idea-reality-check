import type {CapabilityPackage} from './capability-types';
import type {Run} from './world-types';
export interface CreationSourceRef {kind:'event'|'material';id:string;version:number;hash:string;}
export interface CreationSource extends CreationSourceRef {title:string;text:string;originLabel:string;eligible:boolean;excludedReason?:string;}
export interface CreationSourceList {generation:number;selfId:string;selfVersion:number;sources:CreationSource[];copyNotice:string;}
export interface CreationInput {generation:number;operationId:string;selfId:string;selfVersion:number;name:string;goal:string;creatorName?:string;authorNotes?:string;rightsConfirmed:true;sources:(CreationSourceRef&{quote:string})[];}
export interface CreationResult {status:'running'|'uncertain'|'completed'|'failed';package?:CapabilityPackage;error?:{code:string;message:string};usage?:Run['usage'];sourceBindings?:(CreationSourceRef&{quoteHash:string})[];capabilityReceipt:{generation:number;operationId:string;requestHash:string};}
