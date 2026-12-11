'use client';
import {useState,useEffect,useRef} from 'react';
import {localDraftScope,u,useU,type UError} from './u-api';
import {useShelfWrite} from './u-shelf-write';

export function useArtifactStore(thread:string,authorizationEpoch=0){
 const scope=localDraftScope('artifact-store',thread),path='/workspace/conversations/'+thread,query=useU<any>(path+'/artifacts',[scope,authorizationEpoch]);
 const [older,setOlder]=useState<any[]>([]),[next,setNext]=useState<number|null|undefined>(undefined),[loading,setLoading]=useState(false),[error,setError]=useState<UError|null>(null),[saved,setSaved]=useState<Record<string,any>>({}),[located,setLocated]=useState<any[]>([]);
 const write=useShelfWrite('artifact:'+thread);
 const pageBasis=useRef(query.data);
 useEffect(()=>{pageBasis.current=query.data;setOlder([]);setNext(undefined);},[query.data]);
 useEffect(()=>{setOlder([]);setNext(undefined);setSaved({});setLocated([]);setError(null);},[scope,authorizationEpoch]);
 const items=query.error||error&&['NOT_FOUND','STATE_CONFLICT'].includes(error.code)?[]:query.data?.items?[...new Map([...query.data.items,...located,...(pageBasis.current===query.data?older:[])].map((a:any)=>[a.key,saved[a.key]?.version>=a.version?saved[a.key]:a])).values()]:null;
 const more=async()=>{if(loading)return;const offset=next===undefined?query.data?.nextOffset:next;if(offset==null)return;setLoading(true);setError(null);
  try{const r=await u<any>('GET',path+'/artifacts?offset='+offset);if(localDraftScope('artifact-store',thread)!==scope)return;setOlder(a=>[...a,...r.items]);setNext(r.nextOffset);}catch(e){setError(e as UError);}finally{setLoading(false);}
 };
 const save=async(request?:{method:'POST';path:string;body:unknown;localSnapshot?:{key:string;body:string}})=>{setError(null);const submitted=write.pendingRequest??request;const r=await write.run(request);if(!r||localDraftScope('artifact-store',thread)!==scope)return null;
  try{const artifactPath=path+'/'+r.messageId+'/artifacts/'+r.index,fresh=await u<any>('GET',artifactPath);
   // The acknowledged immutable revision may already have been superseded by another client.
   const acknowledged=fresh.version===r.version?fresh:await u<any>('GET',artifactPath+'/revisions/'+r.version);
   if(localDraftScope('artifact-store',thread)!==scope)return null;setSaved(a=>({...a,[fresh.key]:fresh}));void query.reload();
   return{...fresh,acknowledgedVersion:r.version,acknowledgedBody:acknowledged.body,submitted};
  }catch(e){setError(e as UError);void query.reload();return null;}
 };
 const locate=async(messageId:string,index:number)=>{const result=await u<any>('GET',path+'/'+messageId+'/artifacts/'+index);if(localDraftScope('artifact-store',thread)!==scope)return null;setLocated(a=>[...a.filter(x=>x.key!==result.key),result]);return result;};
 return{locate,items,nextOffset:next===undefined?query.data?.nextOffset:next,more,loading,save,write,error:error??query.error,reload:query.reload,path};
}
