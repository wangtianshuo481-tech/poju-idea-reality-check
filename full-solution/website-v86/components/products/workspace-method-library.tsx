'use client';
import {useState} from 'react';
import {t} from '../poju/poju-i18n';
import {localDraftScope,u,useU,type UError} from '../unified/u-api';
import {ErrorBox} from '../unified/u-kit';
import {useShelfWrite} from '../unified/u-shelf-write';
import {WorkspaceStartMethods,type StartMethodSelection} from './workspace-start-methods';
/** Choosing a method prepares the existing composer or changes one existing task; it never creates a parallel plan. */
export function WorkspaceMethodLibrary(){
 const [target,setTarget]=useState(''),[pages,setPages]=useState<string[]>([]),[selected,setSelected]=useState<StartMethodSelection|null>(null),[error,setError]=useState<UError|null>(null),[closed,setClosed]=useState(false);
 const tasks=useU<any>('/workspace?view=history'+(pages.length?'&after='+encodeURIComponent(pages.at(-1)!):'')),task=useU<any>(target?'/workspace/conversations/'+target+'/methods':null),write=useShelfWrite('method-library');
 const choose=async(method:StartMethodSelection)=>{
  if(write.busy||write.uncertain)return;setSelected(method);setError(null);
  if(target){if(!task.data||task.error)return;const r=await write.run({method:'POST',path:'/workspace/conversations/'+target+'/methods',body:{action:'select',version:task.data.version,method:{kind:method.kind,id:method.id,revision:method.revision}}});if(r)window.location.hash='#/task/'+target;return;}
  try{const scope=localDraftScope('task-start','prompt'),raw=localStorage.getItem(scope),draft=raw?JSON.parse(raw):{};if(typeof draft.text!=='string')draft.text='';
   draft.method=method;draft.at=Date.now();localStorage.setItem(scope,JSON.stringify(draft));if(localStorage.getItem(scope)!==JSON.stringify(draft))throw Error('storage');window.location.hash='#/';
  }catch{setError(Object.assign(new Error(t('此浏览器未能保存草稿，请暂时不要离开页面。')),{code:'STATE_CONFLICT',status:400} as any));}
 };
 const recover=async()=>{const path=write.pendingRequest?.path,thread=path?.match(/conversations\/([\w-]+)\/methods$/)?.[1];const r=await write.run();if(r&&thread)window.location.hash='#/task/'+thread;};
 return <div className="pj-page rl-methods"><h1>{t('指导方法')}</h1><p>{t('方法用于推进任务，学校与导师提供事实资料，教学练习在独立练习页完成。')}</p><nav className="co-actions"><a href="#/library/objects">{t('学校与导师')}</a><a href="#/library/shared">{t('老师给你的练习')}</a><a href="#/studio">{t('导入或制作技能')}</a></nav>
  <label>{t('继续任务')}<select value={target} disabled={write.busy||write.uncertain} onChange={e=>setTarget(e.target.value)}><option value="">{t('返回任务草稿')}</option>{(tasks.error?[]:tasks.data?.tasks??[]).filter((v:any)=>v.custom).map((v:any)=><option key={v.id} value={v.id}>{v.displayTitle||v.title}</option>)}</select></label>
  <div className="co-actions"><button type="button" className="pj-btn quiet" disabled={!pages.length} onClick={()=>{setTarget('');setPages(pages.slice(0,-1));}}>{t('上一页')}</button><button type="button" className="pj-btn quiet" disabled={!tasks.data?.nextCursor} onClick={()=>{setTarget('');setPages([...pages,tasks.data.nextCursor]);}}>{t('下一页')}</button></div>
  <ErrorBox error={error??task.error??tasks.error??write.error}/>{write.uncertain?<button type="button" className="pj-btn" disabled={write.busy} onClick={()=>void recover()}>{t('确认上次保存结果')}</button>:null}
  {!closed?<WorkspaceStartMethods existingTask={!!target} text="" selected={selected} disabled={write.busy||write.uncertain||!!target&&(!task.data||!!task.error)} onSelect={method=>void choose(method)} onClose={()=>{setClosed(true);window.location.hash=target?'#/task/'+target:'#/';}}/>:null}
 </div>;
}
