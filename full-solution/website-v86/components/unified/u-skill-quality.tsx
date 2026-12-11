'use client';
import {useState} from 'react';
import {t} from '../poju/poju-i18n';
import {u,type UError} from './u-api';
import {ErrorBox} from './u-kit';
import {ENTRY_KINDS,ENTRY_LABEL,PERSONA_LABEL,entryTargets,type EntryKind} from '../../lib/unified/skill-schema';
import {skillQuality,type QualityFinding,type QualityPart} from '../../lib/unified/skill-quality';
import type {Draft} from '../../lib/unified/skill-draft';
import './u-skill-quality.css';

const labels=():Record<QualityPart,string>=>({audience:t('适用人群与目标'),paths:t('学生起点'),steps:t('操作与交付'),criteria:t('完成标准'),support:t('提示与示范'),sources:t('来源与许可'),independence:t('独立练习'),trials:t('分层试学')});
const messages=():Record<string,string>=>({
 audience_missing:t('写清适合哪些学生，以及需要具备什么条件。'),goal_missing:t('写清学生最终要独立完成的事情。'),
 teaching_not_enabled:t('启用教学设计后，可设置不同起点与独立练习。'),entry_gone:t('这个起点指向的步骤已删除，请重新选择。'),entry_note_missing:t('为这个起点说明先做什么、带什么材料。'),
 steps_missing:t('先添加可执行的指导步骤。'),instruction_missing:t('写清这一步具体做什么。'),why_missing:t('说明这一步为什么有必要。'),deliverable_missing:t('写清学生要交出什么。'),
 presence_only:t('当前只检查是否填写，不能据此判断作品是否正确。'),rubric_incomplete:t('补全评分项、表现等级，并关联到对应步骤。'),review_brief_missing:t('写清人工评阅时要核对的标准。'),
 failure_help_missing:t('补充学生做不下去时的具体处理办法。'),hints_missing:t('准备逐级提示，每次帮助学生推进一点。'),example_missing:t('准备一个有依据的示范，让学生能看懂操作。'),
 source_review:t('说明方法依据，或注明哪些内容是作者自己的经验。'),source_stale:t('这个步骤的出处已变化，请重新核对原文。'),source_rights_unknown:t('核对资料许可；公开可读不等于可以转发。'),
 independent_missing:t('指定一个使用新材料或新情境的独立练习。'),independent_gone:t('指定的独立练习步骤已经不存在。'),independent_duplicate:t('同一个独立练习步骤重复指定了。'),
 transfer_note_missing:t('说明独立练习与前面的示范有什么不同。'),independent_presence_only:t('独立练习需要明确的作品标准或人工评阅。'),
 current_trials_missing:t('保存后运行当前版本的试学用例。'),persona_missing:t('为这种学生准备一份样例作品与预期反馈。'),trial_failed:t('有试学结果不符合预期，请修正后重新运行。'),trial_unchecked:t('有试学轨迹待核对，不能自动视为通过。'),independent_trial_missing:t('用一份样例检验独立练习的完成规则。'),
});
export function SkillQuality({id,draft,set,view,dirty,go,confirm,busy}:{id:string;draft:Draft;set:(key:string,value:unknown)=>void;view:any;dirty:boolean;go:(part:string)=>void;confirm:()=>void;busy:boolean}){
 const [error,setError]=useState<UError|null>(null),[downloading,setDownloading]=useState(false);
 const report=skillQuality(draft,{run:dirty?null:view.tests?.current??null,sources:dirty?undefined:view.sourceState});
 const names=labels(),text=messages(),teaching=draft.teaching,targets=entryTargets(draft);
 const patch=(changes:Partial<NonNullable<Draft['teaching']>>)=>{if(teaching)set('teaching',{...teaching,...changes});};
 const point=(entry:EntryKind,value:string)=>{const next={...draft.entries};if(value)next[entry]=value;else delete next[entry];set('entries',next);};
 const where=(finding:QualityFinding)=>finding.stepId?draft.steps.findIndex(step=>step.id===finding.stepId)+1:0;
 const download=async()=>{setDownloading(true);setError(null);try{
  const result=await u('GET','/skills/'+id+'/quality');const url=URL.createObjectURL(new Blob([JSON.stringify(result,null,2)],{type:'application/json'}));
  const link=document.createElement('a');link.href=url;link.download='skill-quality-'+id+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }catch(error){setError(error as UError);}finally{setDownloading(false);}};
 return <section className="uq-workbench" aria-labelledby="uq-title">
  <header><h2 id="uq-title">{t('指导设计与检查')}</h2><p>{t('把资料变成学生能操作的指导：按起点进入，逐步完成作品，再用新任务检验。')}</p></header>
  <div className="uq-evidence" role="note"><b>{t('当前检查范围')}</b><p>{t('这里检查内容配置、步骤规则和模拟用例。真实学生能否独立完成，以及学习是否改善，还需要用实际作品验证。')}</p></div>
  {!teaching?<div className="uq-start"><p>{t('这份 Skill 目前没有单独的教学设计。原有内容和版本可以继续使用。')}</p><button type="button" className="pj-btn primary" disabled={busy} onClick={()=>set('teaching',{entry_guidance:{},independent_steps:[],transfer_note:''})}>{t('启用教学设计')}</button></div>:<>
   <section className="uq-section"><h3>{t('1. 学生从哪里开始')}</h3><p className="pj-muted us-small">{t('起点由学生选择。跳过的步骤会记为未做，完成标准保持一致。')}</p>
    <div className="uq-entries">{ENTRY_KINDS.map(entry=><div key={entry} className="uq-entry">
     <h4>{t(ENTRY_LABEL[entry])}</h4>
     {entry==='blank'?<p className="us-small">{t('从第一步开始（固定）')}</p>:<select aria-label={t(ENTRY_LABEL[entry])} id={'uq-entry-'+entry} value={draft.entries?.[entry]??''} disabled={busy} onChange={event=>point(entry,event.target.value)}><option value="">{t('不提供这个起点')}</option>{draft.entries?.[entry]&&!draft.steps.some(step=>step.id===draft.entries?.[entry])?<option value={draft.entries[entry]}>{t('原步骤已删除')}</option>:null}{draft.steps.map((step,index)=><option key={step.id} value={step.id}>{t('第 {n} 步',{n:index+1})+' · '+(step.instruction||step.id).slice(0,70)}</option>)}</select>}
     <label className="pj-sr" htmlFor={'uq-note-'+entry}>{t('这个起点的指导说明')}</label><textarea id={'uq-note-'+entry} rows={3} maxLength={600} value={teaching.entry_guidance[entry]??''} disabled={busy||!targets[entry]} placeholder={t('先做什么、带什么已有作品、什么时候需要帮助')} onChange={event=>patch({entry_guidance:{...teaching.entry_guidance,[entry]:event.target.value}})}/>
    </div>)}</div>
   </section>
   <section className="uq-section"><h3>{t('2. 配置独立练习')}</h3><p className="pj-muted us-small">{t('选择最多 3 个步骤。提示和示范先收起；学生请求后才显示，并记录本次使用了帮助。')}</p>
    <fieldset className="uq-checks" disabled={busy}><legend className="pj-sr">{t('独立练习步骤')}</legend>
     {draft.steps.map((step,index)=><label key={step.id}><input type="checkbox" checked={teaching.independent_steps.includes(step.id)} disabled={!teaching.independent_steps.includes(step.id)&&teaching.independent_steps.length>=3} onChange={event=>patch({independent_steps:event.target.checked?[...teaching.independent_steps,step.id]:teaching.independent_steps.filter(id=>id!==step.id)})}/><span>{t('第 {n} 步',{n:index+1})+' · '+(step.instruction||step.id).slice(0,120)}</span></label>)}
     {teaching.independent_steps.filter(id=>!draft.steps.some(step=>step.id===id)).map(id=><label key={id}><input type="checkbox" checked onChange={()=>patch({independent_steps:teaching.independent_steps.filter(value=>value!==id)})}/><span>{t('已删除的步骤：{id}',{id})}</span></label>)}
    </fieldset>
    <label htmlFor="uq-transfer">{t('换了什么材料或情境，学生要独立完成什么？')}</label><textarea id="uq-transfer" rows={3} maxLength={600} value={teaching.transfer_note} disabled={busy} onChange={event=>patch({transfer_note:event.target.value})}/>
    <p className="pj-muted us-small">{t('保留与前面练习相同的核心技能，写清变化；仅检查“填写了内容”不足以判断独立完成。')}</p>
    {view.skill?.provenance?.teaching==='ai_derived'?<button className="pj-btn" type="button" disabled={busy||dirty} onClick={confirm}>{t('我已核对这份教学设计')}</button>:null}
   </section>
  </>}
  <section className="uq-section"><h3>{t('3. 逐项完善指导内容')}</h3><p className="uq-summary">{t('已配置 {ready} 项 · 待补充 {missing} 项 · 待核对 {review} 项',{ready:report.counts.configured,missing:report.counts.missing,review:report.counts.review})}</p>
   <div className="uq-sections">{report.sections.map(section=><article key={section.id} className={'uq-check '+section.state}>
    <h4>{names[section.id]} <small>{section.state==='configured'?t('已配置'):section.state==='missing'?t('待补充'):t('待核对')}</small></h4>
    {section.findings.length?<ul>{section.findings.map((finding,index)=><li key={index}><button type="button" className="pj-link" onClick={()=>go(finding.part)}>{text[finding.code]??t('请核对这一项。')}</button>{where(finding)>0?<span className="uq-location">{t('第 {n} 步',{n:where(finding)})}</span>:null}{finding.entry?<span className="uq-location">{t((ENTRY_LABEL as Record<string,string>)[finding.entry]??(PERSONA_LABEL as Record<string,string>)[finding.entry]??finding.entry)}</span>:null}</li>)}</ul>:<p className="pj-muted us-small">{t('所需配置已填写，内容是否合适仍需作者核对。')}</p>}
   </article>)}</div>
  </section>
  <section className="uq-section"><h3>{t('4. 对照不同学生的试学结果')}</h3><p className="pj-muted us-small">{t('用作者提供的样例经过同一套作品检查。它们是模拟用例，不是真实学生的学习结果。')}</p>
   <div className="uq-table"><table><thead><tr><th>{t('学生类型')}</th><th>{t('样例数')}</th><th>{t('符合预期')}</th><th>{t('不符或待核对')}</th></tr></thead><tbody>{report.trials.personas.map(persona=><tr key={persona.id}><th scope="row">{t((PERSONA_LABEL as Record<string,string>)[persona.id])}</th><td>{persona.cases}</td><td>{persona.passed}</td><td>{persona.failed+persona.pending}</td></tr>)}</tbody></table></div>
   <div className="u-actions"><button type="button" className="pj-btn" onClick={()=>go('tests')}>{t('编写或修改试学用例')}</button><button type="button" className="pj-btn quiet" onClick={()=>go('student')}>{t('从学生视角预览')}</button></div>
  </section>
  <div className="uq-export"><button className="pj-btn" type="button" disabled={dirty||downloading} onClick={()=>void download()}>{downloading?t('正在准备…'):t('下载当前内容检查表')}</button>{dirty?<span className="pj-muted us-small">{t('先保存修改，再下载当前内容的检查表。')}</span>:null}</div><ErrorBox error={error}/>
  {teaching?<details className="uq-advanced"><summary>{t('改为普通流程 Skill')}</summary><p className="pj-muted us-small">{t('保留步骤、资料与作品标准，移除本份草稿的教学起点说明和独立练习配置。已发布版本保持原样。')}</p><button type="button" className="pj-btn quiet" disabled={busy} onClick={()=>set('teaching',null)}>{t('移除教学设计配置')}</button></details>:null}
 </section>;
}
