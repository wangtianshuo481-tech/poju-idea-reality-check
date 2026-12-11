'use client';
import {useCallback,useEffect,useRef,useState,type Dispatch,type SetStateAction} from 'react';
import {currentProduct,localDraftScope,useSpace} from './u-api';

export type CatalogueDiscoveryState={
 kind:'jp_school'|'lab'|'directory'|'jp_faculty';q:string;pref:string;ownership:string;ev:string;
 offset:number;pageSize:number;scopeSchool:{code:string;name:string;siteUrl?:string|null}|null;
 cluster:string;facultyEvidence:string;query:string;
};
type SessionStore=Pick<Storage,'getItem'|'setItem'>;
const fields=['kind','q','pref','ownership','ev','offset','pageSize','scopeSchool','cluster','facultyEvidence','query'];
const clusters=['','optics-electronics','materials-physics','mechanical-energy','civil-architecture','computing-information','chemistry-environment','other'];
const evidence=['','named-master-guidance','exact-linked-lab'];
const code=(v:unknown):v is string=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,19}$/.test(v);
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const only=(v:Record<string,unknown>,keys:string[])=>Object.keys(v).every(k=>keys.includes(k));
const small=(v:unknown,n:number):v is string=>typeof v==='string'&&v.length<=n&&!/[\u0000-\u001f\u007f]/.test(v);
const pageSize=(v:unknown):v is number=>v===20||v===50;
const offset=(v:unknown):v is number=>typeof v==='number'&&Number.isInteger(v)&&v>=0&&v<=20000;
const pref=(v:unknown)=>v===''||typeof v==='string'&&/^(?:0[1-9]|[1-3][0-9]|4[0-7])$/.test(v);
const ownership=(v:unknown)=>['','national','public','private'].includes(v as string);
const proof=(v:unknown)=>['','official-detail','official-directory'].includes(v as string);
const safeSite=(v:unknown)=>{
 if(v===null||v===undefined)return true;
 if(!small(v,2048)||!v)return false;
 try{const u=new URL(v);return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password&&!!u.hostname;}catch{return false;}
};

/** The submitted GET is separate from unsent input. Stored content can never supply a URL, header or write. */
function validQuery(query:unknown,state:CatalogueDiscoveryState):query is string{
 if(!small(query,2048)||!query||/^[/?#]|^[a-z]+:/i.test(query))return false;
 const p=new URLSearchParams(query),seen=new Set<string>();
 const apiKind=state.kind==='lab'||state.kind==='directory'?'jp_lab':state.kind;
 const allowed=apiKind==='jp_school'?['kind','limit','offset','q','school','pref','own','has']
  :apiKind==='jp_lab'?['kind','limit','offset','q','school','lkind','ev','has']
  :['kind','limit','offset','q','school','cluster','facultyEvidence'];
 for(const [key] of p){if(seen.has(key)||!allowed.includes(key))return false;seen.add(key);}
 if(p.get('kind')!==apiKind||p.get('limit')!==String(state.pageSize)||p.get('offset')!==String(state.offset))return false;
 if(p.has('q')&&!small(p.get('q'),100))return false;
 if(p.has('school')&&!code(p.get('school')))return false;
 if((p.get('school')??null)!==(state.scopeSchool?.code??null))return false;
 if(p.has('pref')&&!pref(p.get('pref'))||p.has('own')&&!ownership(p.get('own'))||p.has('ev')&&!proof(p.get('ev')))return false;
 if(p.has('cluster')&&!clusters.includes(p.get('cluster')!))return false;
 if(p.has('facultyEvidence')&&!evidence.includes(p.get('facultyEvidence')!))return false;
 if(p.has('has')&&p.get('has')!=='skill')return false;
 if(apiKind==='jp_lab'&&p.get('lkind')!==state.kind)return false;
 return true;
}

/** Validate only small discovery controls; result rows, text bodies and credentials are never persisted. */
export function parseCatalogueDiscoveryState(value:unknown):CatalogueDiscoveryState|null{
 if(!object(value)||!only(value,fields)||fields.some(k=>!(k in value)))return null;
 const s=value as unknown as CatalogueDiscoveryState;
 if(!['jp_school','lab','directory','jp_faculty'].includes(s.kind)||!small(s.q,100)||!pref(s.pref)||!ownership(s.ownership)||!proof(s.ev)
  ||!offset(s.offset)||!pageSize(s.pageSize)||!clusters.includes(s.cluster)||!evidence.includes(s.facultyEvidence))return null;
 if(s.scopeSchool!==null){const school=s.scopeSchool;
  if(!object(school)||!only(school,['code','name','siteUrl'])||!code(school.code)||!small(school.name,200)||!school.name.trim()||!safeSite(school.siteUrl))return null;
 }
 if(!validQuery(s.query,s))return null;
 return{kind:s.kind,q:s.q,pref:s.pref,ownership:s.ownership,ev:s.ev,offset:s.offset,pageSize:s.pageSize,
  scopeSchool:s.scopeSchool?{code:s.scopeSchool.code,name:s.scopeSchool.name,...(s.scopeSchool.siteUrl===undefined?{}:{siteUrl:s.scopeSchool.siteUrl})}:null,
  cluster:s.cluster,facultyEvidence:s.facultyEvidence,query:s.query};
}

const usableKey=(key:unknown):key is string=>typeof key==='string'&&/^poju:catalogue-discovery:(?!unselected:).+:(?:real|demo):session:(?:all|poju|teach|selves)$/.test(key);
export function catalogueDiscoverySessionKey():string|null{
 const key=localDraftScope('catalogue-discovery','session')+':'+(currentProduct()??'all');
 return usableKey(key)?key:null;
}
function browserStore():SessionStore|null{try{return typeof sessionStorage==='undefined'?null:sessionStorage;}catch{return null;}}
export function readCatalogueDiscoveryState(key:string|null,storage:SessionStore|null=browserStore()):CatalogueDiscoveryState|null{
 if(!usableKey(key)||!storage)return null;
 try{const raw=storage.getItem(key);if(!raw||raw.length>7000)return null;const saved:unknown=JSON.parse(raw);
  return object(saved)&&only(saved,['version','state'])&&saved.version===1?parseCatalogueDiscoveryState(saved.state):null;
 }catch{return null;}
}
export function writeCatalogueDiscoveryState(key:string|null,value:unknown,storage:SessionStore|null=browserStore()):boolean{
 if(!usableKey(key)||!storage)return false;
 const state=parseCatalogueDiscoveryState(value);if(!state)return false;
 try{storage.setItem(key,JSON.stringify({version:1,state}));return true;}catch{return false;}
}

/** Same-tab discovery memory. Identity changes synchronously expose defaults, before any GET effect can use old input. */
export function useCatalogueDiscoveryState(defaults:CatalogueDiscoveryState,enabled:boolean,restoreOnEntry=true):[CatalogueDiscoveryState,Dispatch<SetStateAction<CatalogueDiscoveryState>>]{
 useSpace();
 const key=catalogueDiscoverySessionKey(),identity=(enabled?'saved:':'temporary:')+(key??'unselected');
 const fresh=useRef(defaults);fresh.current=defaults;
 const [slot,setSlot]=useState(()=>({identity,value:defaults,loaded:false,edited:false}));
 const value=slot.identity===identity?slot.value:defaults;
 useEffect(()=>{
  if(catalogueDiscoverySessionKey()!==key)return;
  const restored=enabled&&restoreOnEntry?readCatalogueDiscoveryState(key):null;
  setSlot(prior=>prior.identity===identity&&prior.edited?{...prior,loaded:true}
   :{identity,value:restored??fresh.current,loaded:true,edited:false});
 },[identity,key,enabled,restoreOnEntry]);
 useEffect(()=>{
  if(enabled&&slot.loaded&&slot.identity===identity&&catalogueDiscoverySessionKey()===key)writeCatalogueDiscoveryState(key,slot.value);
 },[slot,identity,key,enabled]);
 const update=useCallback<Dispatch<SetStateAction<CatalogueDiscoveryState>>>((change)=>{
  // A handler from a previously selected account/space/product cannot set another identity's search or saved entry.
  if(catalogueDiscoverySessionKey()!==key)return;
  setSlot(prior=>{const base=prior.identity===identity?prior.value:fresh.current;
   return{identity,value:typeof change==='function'?change(base):change,loaded:prior.identity===identity&&prior.loaded,edited:true};});
 },[identity,key]);
 return[value,update];
}
