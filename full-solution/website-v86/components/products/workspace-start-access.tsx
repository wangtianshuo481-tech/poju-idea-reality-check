'use client';
import {useRef,useState} from 'react';
import {t,tx} from '../poju/poju-i18n';
import {localDraftScope,type UError} from '../unified/u-api';
import {useShelfWrite} from '../unified/u-shelf-write';
import {ErrorBox} from '../unified/u-kit';
import {ServiceRecovery} from '../unified/u-service-recovery';
export type StartHealth={configured:boolean;priced:boolean;budgeted:boolean;kind?:string;model?:string|null;access?:{allowed:boolean;canClaim?:boolean;reason?:string|null;counts?:{unknown?:number}}};

/** Resolves allowance at the draft, without creating a task or spending a generation. */
export function WorkspaceStartAccess({health,ready,loading,error,onRefresh,onReady}:{health?:StartHealth|null;ready:boolean;loading:boolean;error:UError|null;onRefresh:()=>Promise<unknown>;onReady:()=>void}){
 const claim=useShelfWrite('usage-trial'),[claimed,setClaimed]=useState(false),[refreshing,setRefreshing]=useState(false),claiming=useRef(false);
 const scope=localDraftScope('task-start','prompt');
 const claimTrial=async()=>{if(claiming.current)return;claiming.current=true;setRefreshing(true);const original=scope,initiator=typeof document==='undefined'?null:document.activeElement;
  try{const result=await claim.run(claim.uncertain?undefined:{method:'POST',path:'/usage/trial',body:{}});if(localDraftScope('task-start','prompt')!==original||!result)return;setClaimed(true);await onRefresh();if(localDraftScope('task-start','prompt')===original&&(typeof document==='undefined'||document.activeElement===initiator||document.activeElement===document.body))onReady();}
  finally{claiming.current=false;if(localDraftScope('task-start','prompt')===original)setRefreshing(false);}
 };
 if(ready&&!claim.uncertain)return claimed?<p className="ws-access-note" role="status">{t('体验已领取，目标、资料和所选方法都已保留。')}</p>:null;
 if(!health&&!error)return null;
 const canClaim=!error&&!!health?.configured&&health.access?.canClaim;
 return <div className="ws-start-access" aria-live="polite">
  <ErrorBox error={error} onRetry={()=>void onRefresh()}/>
  {canClaim||claim.uncertain?<>
   <p>{health?.access?.reason?tx(health.access.reason):t('领取体验后即可开始。')}{' '}{t('目标和资料会留在这里，领取后由你确认开始。')}</p>
   <button className="pj-btn primary" type="button" disabled={claim.busy||loading||refreshing} onClick={()=>void claimTrial()}>{t(claim.busy||refreshing?'正在核对体验…':claim.uncertain?'确认上次领取结果':'领取体验并回到草稿')}</button>
   <ErrorBox error={claim.error}/>
  </>:<ServiceRecovery health={error?null:health} serviceUnavailable={!!error} loading={loading} onRefresh={onRefresh} compact showReporter={false}/>}
 </div>;
}
