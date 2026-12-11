'use client';
import {useEffect,useRef,useState} from 'react';
import {t} from '../poju/poju-i18n';
import {u,newKey,type UError} from './u-api';
import {ErrorBox} from './u-kit';
import type {LearnerContext} from '../../lib/unified/guide-tutor';
import './u-tutor.css';

export const emptyLearnerContext=():LearnerContext=>({goal:'',startingPoint:'',constraints:'',minutes:null});
export const hasLearnerContext=(v:LearnerContext)=>!!(v.goal.trim()||v.startingPoint.trim()||v.constraints.trim()||v.minutes);
export function LearnerContextFields({value,onChange,disabled=false,prefix}:{value:LearnerContext;onChange:(v:LearnerContext)=>void;disabled?:boolean;prefix:string}){
 const set=(key:keyof LearnerContext,next:string|number|null)=>onChange({...value,[key]:next});
 return <div className="ut-context-fields">
  <label htmlFor={prefix+'-goal'}>{t('你希望达成什么目标？')}<textarea id={prefix+'-goal'} rows={2} maxLength={600} value={value.goal} disabled={disabled} placeholder={t('例如：完成申请准备，或学会一项新技能。')} onChange={e=>set('goal',e.target.value)}/></label>
  <label htmlFor={prefix+'-start'}>{t('你已经做过哪些准备？')}<textarea id={prefix+'-start'} rows={2} maxLength={1000} value={value.startingPoint} disabled={disabled} placeholder={t('如已有资料、已完成的部分；没有准备也可以留空。')} onChange={e=>set('startingPoint',e.target.value)}/></label>
  <label htmlFor={prefix+'-constraints'}>{t('有哪些安排或条件需要考虑？')}<textarea id={prefix+'-constraints'} rows={2} maxLength={600} value={value.constraints} disabled={disabled} placeholder={t('例如：只用手机、暂时没有软件、术语还不熟')} onChange={e=>set('constraints',e.target.value)}/></label>
  <label htmlFor={prefix+'-minutes'}>{t('这次可用时间（分钟，可留空）')}<input id={prefix+'-minutes'} type="number" inputMode="numeric" min={1} max={240} value={value.minutes??''} disabled={disabled} onChange={e=>set('minutes',e.target.value===''?null:Number(e.target.value))}/></label>
  <p className="pj-muted us-small">{t('这些信息用于当前任务的指导，不会改变完成要求，也不会自动发给老师。')}</p>
 </div>;
}
export function LearnerContextPanel({plan,reload}:{plan:any;reload:()=>Promise<void>}){
 const fromPlan=()=>({...emptyLearnerContext(),...(plan.learnerContext??{})});
 const [value,setValue]=useState<LearnerContext>(fromPlan),[dirty,setDirty]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState<UError|null>(null),[saved,setSaved]=useState(false);
 const locked=useRef(false),pending=useRef<{key:string;body:{version:number;context:LearnerContext|null}}|null>(null);
 useEffect(()=>{if(!dirty&&!pending.current)setValue(fromPlan());},[plan.version,dirty]);
 const change=(v:LearnerContext)=>{setValue(v);setDirty(true);setSaved(false);};
 const save=async(clear=false)=>{if(locked.current)return;locked.current=true;setBusy(true);setError(null);
  pending.current??={key:newKey(),body:{version:plan.version,context:clear?null:{goal:value.goal,startingPoint:value.startingPoint,constraints:value.constraints,minutes:value.minutes}}};
  try{await u('POST',`/guidance/${plan.id}/learner-context`,pending.current.body,{idem:pending.current.key});const cleared=pending.current.body.context===null;pending.current=null;setDirty(false);setSaved(true);if(cleared)setValue(emptyLearnerContext());await reload();}
  catch(e){const err=e as UError;if(err.code!=='NETWORK'&&err.code!=='IDEMPOTENCY_CONFLICT')pending.current=null;setError(err);}finally{locked.current=false;setBusy(false);}
 };
 const unavailable=plan.state!=='active';
 return <details className="ut-context-panel"><summary>{t('我的目标和准备情况（可选）')}</summary>
  {plan.learnerContext?.goal?<p className="us-small">{plan.learnerContext.goal}</p>:null}
  <LearnerContextFields value={value} onChange={change} disabled={busy||unavailable||!!pending.current} prefix={'learner-'+plan.id}/>
  <div className="u-actions">
   <button className="pj-btn" type="button" disabled={busy||unavailable||(!dirty&&!pending.current)} onClick={()=>void save()}>{pending.current?t('确认上次保存结果'):t('保存目标和准备情况')}</button>
   {plan.learnerContext?<button className="pj-btn quiet" type="button" disabled={busy||unavailable||!!pending.current} onClick={()=>void save(true)}>{t('清除目标和准备情况')}</button>:null}
  </div>
  {saved?<p className="pj-muted us-small" role="status">{t('目标和准备情况已保存，后续指导会参考这些内容。')}</p>:null}
  <ErrorBox error={error} onRetry={error?.code==='VERSION_CONFLICT'?()=>void reload():undefined}/>
 </details>;
}
