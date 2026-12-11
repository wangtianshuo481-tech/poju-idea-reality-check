'use client';
import {Plus} from 'lucide-react';
import {t} from '../poju/poju-i18n';
import {useShelfWrite} from './u-shelf-write';
import {localDraftScope} from './u-api';
export const workspaceSelectionKey=()=>localDraftScope('workspace','selected-plan');
export function openWorkspacePlan(id:string){try{localStorage.setItem(workspaceSelectionKey(),id);}catch{}window.location.hash='#/japan/plan/'+encodeURIComponent(id);}
export function AddReferenceSkill({ref}:{ref:{kind:'jp_school'|'jp_lab'|'jp_faculty';id:string;rev:number}}){
 const write=useShelfWrite('workspace:'+ref.kind+':'+ref.id+':'+ref.rev);
 const add=async()=>{const result=await write.run({method:'POST',path:'/workspace/skills/add',body:{ref}});if(result?.planId)openWorkspacePlan(result.planId);};
 return <span className="uw-add"><button type="button" className="pj-btn primary" aria-label={t(write.uncertain?'确认上次添加结果':'添加到工作台')} disabled={write.busy} onClick={()=>void add()}><Plus size={16} aria-hidden="true"/>{write.busy?t('正在接入…'):t(write.uncertain?'确认上次添加结果':'添加到工作台')}</button>{write.error?<span role="alert" className="pj-warn us-small">{write.error.message}</span>:null}</span>;
}
