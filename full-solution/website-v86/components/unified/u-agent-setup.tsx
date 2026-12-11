'use client';
import {useRef,useState} from 'react';
import {t} from '../poju/poju-i18n';
import {u,useU,type UError} from './u-api';
import {ErrorBox} from './u-kit';
export function BudgetQuickSetup({model,onSaved,compact=false}:{model:string|undefined;onSaved:()=>Promise<void>;compact?:boolean}){
 const q=useU<any>('/settings/budget'),[per,setPer]=useState(''),[monthly,setMonthly]=useState(''),[busy,setBusy]=useState(false),[done,setDone]=useState(false),[error,setError]=useState<UError|null>(null);
 const cfg=q.data?.config,price=cfg?.prices.find((p:any)=>p.model===model),pending=useRef<null|{version:number;config:any}>(null);
 const save=async()=>{if(busy)return;setBusy(true);setError(null);pending.current??={version:q.data.version,config:{...cfg,runLimit:Math.round(Number(per)*1e6),monthlyLimit:Math.round(Number(monthly)*1e6)}};
  try{await u('PUT','/settings/budget',pending.current);pending.current=null;await q.reload();await onSaved();setDone(true);}catch(x){const e=x as UError;if(!['NETWORK','UNKNOWN'].includes(e.code))pending.current=null;setError(e);}finally{setBusy(false);}
 };
 return <section className={"sa-connection"+(compact?' sa-budget-compact':'')}><h2>{t('选择 AI 费用上限')}</h2><p>{t('按实际调用计费，达到上限后停止新请求。保存设置本身不会调用 AI。')}</p>
  {cfg?<><p className="sa-small pj-muted">{t('当前单次任务上限')}：{cfg.runLimit===null?t('未设置'):(cfg.runLimit/1e6)+' '+cfg.currency} · {t('每月上限')}：{cfg.monthlyLimit===null?t('未设置'):(cfg.monthlyLimit/1e6)+' '+cfg.currency}</p>
   {!price?<p>{t('请先在下方价格表中核对所用模型的价格。')}</p>:<><div className="sa-fields"><label>{t('单次指导上限')} ({cfg.currency})<select value={per} disabled={busy||!!pending.current} onChange={e=>{setPer(e.target.value);setDone(false);}}><option value="">{t('请选择')}</option>{[0.1,0.25,1].map(v=><option key={v} value={v}>{v}</option>)}</select></label><label>{t('每月上限')} ({cfg.currency})<select value={monthly} disabled={busy||!!pending.current} onChange={e=>{setMonthly(e.target.value);setDone(false);}}><option value="">{t('请选择')}</option>{[5,10,20].map(v=><option key={v} value={v}>{v}</option>)}</select></label></div><button type="button" className="pj-btn primary sa-spaced" disabled={busy||!pending.current&&(!per||!monthly)} onClick={()=>void save()}>{t(pending.current?'确认上次保存结果':'保存费用上限')}</button></>}
  </>:null}<ErrorBox error={q.error} onRetry={q.reload}/><ErrorBox error={error}/>{done?<p role="status">{t('费用上限已保存，可以回到对话开始指导。')}</p>:null}</section>;
}
