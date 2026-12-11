'use client';
import {useRef,useState} from 'react';
import {t} from '../poju/poju-i18n';
import {u,newKey,type UError} from './u-api';
import {useShelfWrite} from './u-shelf-write';
import {ErrorBox} from './u-kit';
import {learningEvidence} from '../../lib/unified/learning-evidence';
import './u-skill-quality.css';

export function TeachingSupport({plan,step,reload,disabled}:{plan:any;step:any;reload:()=>Promise<void>;disabled:boolean}){
 const write=useShelfWrite('teaching-support:'+plan.id+':'+step.id),busy=write.busy,error=write.error;
 const teaching=step.teaching;if(!teaching)return null;
 const request=async(kind:'hint'|'example'|'coached')=>{const r=await write.run(write.uncertain?undefined:{method:'POST',path:`/guidance/${plan.id}/steps/${step.id}/support`,body:{version:step.version,kind,acceptAssisted:!!teaching.independent}});if(r)await reload();};
 const hintsLeft=(step.supportAvailable?.hints??0)-teaching.help.hints;
 const exampleLeft=step.supportAvailable?.example&&!teaching.help.example;
 return <section className="uq-help" aria-label={t('分层指导')}>
  {teaching.entryNote?<div className="uq-entry-advice"><b>{t('按你选择的起点')}</b><p>{teaching.entryNote}</p></div>:null}
  <h3>{teaching.independent?t('独立练习'):t('分层提示与示范')}</h3>
  {teaching.independent?<><p>{teaching.transferNote}</p><p className="pj-muted us-small">{teaching.assisted?t('本步已记录帮助请求。提交时会保存当时的记录，之前的作品不变。'):t('先试着自己完成。需要帮助时可以查看，系统会记录本步的帮助请求。')}</p></>:null}
  {step.hints?.length?<ol className="uq-help-list">{step.hints.map((hint:string,index:number)=><li key={index}>{hint}</li>)}</ol>:null}
  {step.example?<details open><summary>{t('已查看的示范')}</summary><pre className="ug-pre">{step.example}</pre></details>:null}
  <div className="u-actions">
   {hintsLeft>0?<button className="pj-btn" type="button" disabled={busy||disabled||write.uncertain} onClick={()=>void request('hint')}>{teaching.independent&&!teaching.assisted?t('查看提示并记录帮助'):t('查看下一级提示')}</button>:null}
   {exampleLeft?<button className="pj-btn" type="button" disabled={busy||disabled||write.uncertain} onClick={()=>void request('example')}>{teaching.independent&&!teaching.assisted?t('查看示范并记录帮助'):t('查看示范')}</button>:null}
   {teaching.independent&&!teaching.assisted&&!hintsLeft&&!exampleLeft?<button className="pj-btn" type="button" disabled={busy||disabled||write.uncertain} onClick={()=>void request('coached')}>{t('转为指导练习并记录帮助')}</button>:null}
  </div>
  {teaching.help.hints>0?<p className="pj-muted us-small">{t('已请求 {n} 级提示',{n:teaching.help.hints})}</p>:null}
  <ErrorBox error={error} onRetry={error?.code==='VERSION_CONFLICT'?()=>void reload():undefined}/>
 </section>;
}
export function TeachingAttemptEvidence({attempt}:{attempt:any}){
 const evidence=attempt.teachingEvidence;if(!evidence)return null;
 return <div className="uq-attempt-evidence">
  <b>{evidence.task==='independent'?t('独立练习的本次提交记录'):t('指导练习的本次提交记录')}</b>
  <p>{evidence.status==='ai_drafted'?t('这份作品标为 AI 代拟，不作为独立作品。'):evidence.status==='supported'?t('本次提交前请求过帮助。'):evidence.status==='revision'?t('这是收到前次反馈后的修订稿。'):t('本次首次提交前，未请求本步提示、示范或 AI 帮助。')}</p>
  <p>{t('提示 {n} 级 · 示范 {example} · AI 帮助请求 {ai}',{n:evidence.hintsRequested,example:evidence.exampleRequested?t('有'):t('无'),ai:evidence.aiRequested?t('有'):t('无')})}</p>
  <small>{t('只记录本平台的请求，不核验站外帮助，也不据此宣称已经学会。')}</small>
 </div>;
}

export function TeachingLearningEvidence({steps}:{steps:any[]}){
 const evidence=learningEvidence(steps);if(!steps.some(s=>s.teaching))return null;
 return <details className="uq-help"><summary>{t('学习过程与作品记录')}</summary><p>{t('独立首次尝试 {n} 次',{n:evidence.independentAttempts})} · {t('有帮助的尝试 {n} 次',{n:evidence.assistedAttempts})} · {t('修改提交 {n} 次',{n:evidence.revisionAttempts})}</p><p>{t('这些记录只反映平台内的作品和帮助请求；外部帮助、实际掌握和迁移效果尚未测量。')}</p><ul>{evidence.rows.map(r=><li key={r.attemptId}><a href={'#step-'+r.stepId}>{t('第 {n} 版',{n:r.n})}</a> · {t(r.task==='independent'?'独立练习':'指导练习')} · {t(r.status==='ai_drafted'?'AI 代拟':r.status==='supported'?'已请求帮助':r.status==='revision'?'修改提交':'未请求平台内帮助')}</li>)}</ul></details>;
}
