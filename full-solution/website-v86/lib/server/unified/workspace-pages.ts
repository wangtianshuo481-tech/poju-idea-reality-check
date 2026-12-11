import {uFail} from '../../unified/errors';
export function pageCursor(owner:string,scope:string,query:string,row:{created_at:string;id:string}){
 return btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify([owner,scope,query,row.created_at,row.id]))));
}
export function readPageCursor(raw:string|null,owner:string,scope:string,query:string):{stamp:string;id:string}|null{
 if(!raw)return null;
 try{if(raw.length>4000)throw Error();const v=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(raw),x=>x.charCodeAt(0))));if(!Array.isArray(v)||v.length!==5||v[0]!==owner||v[1]!==scope||v[2]!==query||typeof v[3]!=='string'||v[3].length>40||Number.isNaN(Date.parse(v[3]))||typeof v[4]!=='string'||!/^[\w-]{1,160}$/.test(v[4]))throw Error();return{stamp:v[3],id:v[4]};}catch{uFail('VALIDATION_FAILED','当前状态不允许这项操作。请刷新查看最新状态。');}
}
