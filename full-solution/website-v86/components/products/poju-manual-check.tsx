'use client';

import {useEffect,useRef} from 'react';
import {t} from '../poju/poju-i18n';
import './poju-manual-check.css';

export type CheckDraft={question:string;source:string;action:string};

export const manualCheckText=()=>({
 unavailable:t("当前无法启动个人推演。可以先准备一次核查，或查看示例流程。"),
 unknown:t("暂时查不到推演服务状态。可以先准备一次核查，或查看示例流程。"),
 open:t("准备一次核查"),
 title:t("给自己留一个可执行的核查"),
 why:t("先找一项会改变你选择的事实。这里由你填写，系统不会查证、比较方向或调用 AI。"),
 question:t("哪项事实会改变你的选择？"),
 questionHint:t("例如：现有预算是否允许先做一个短期试点？"),
 source:t("从哪里查，或找谁确认？（选填）"),
 sourceHint:t("例如：预算原表、现行条款、带日期的正式回复。"),
 action:t("接下来十分钟可以做什么？"),
 actionHint:t("例如：打开本期预算表，记下额度与所在页，或起草一条询问。"),
 download:t("下载待核记录"),
 where:t("文件下载到你的设备。刷新前请下载。"),
 report:t("待核记录"),
 status:t("本人填写，事实待核。"),
 situation:t("我的处境"),
 avoid:t("不想要的结果"),
 resources:t("可以投入的时间和钱"),
 filename:t("待核记录.txt"),
});

function downloadCheck(parts:[string,string][],heading:string,status:string,filename:string){
 const sections=parts.filter(([,value])=>value.trim()).map(([label,value])=>label+'\n'+value.trim());
 const href=URL.createObjectURL(new Blob([heading+'\n'+status+'\n\n'+sections.join('\n\n')+'\n'],{type:'text/plain;charset=utf-8'}));
 const link=document.createElement('a');
 link.href=href;
 link.download=filename;
 document.body.appendChild(link);
 link.click();
 link.remove();
 window.setTimeout(()=>URL.revokeObjectURL(href),2000);
}

export function ManualCheck({value,onChange,situation,constraints,resources,save}:{value:CheckDraft;onChange:(draft:CheckDraft)=>void;situation:string;constraints:string;resources:string;save?:{onSave:()=>void;busy:boolean}}){
 const text=manualCheckText();
 const firstField=useRef<HTMLTextAreaElement>(null);
 useEffect(()=>firstField.current?.focus(),[]);
 const update=(field:keyof CheckDraft,entry:string)=>onChange({...value,[field]:entry});
 const canDownload=!!(value.question.trim()&&value.action.trim());
 const download=()=>downloadCheck([[text.situation,situation],[text.avoid,constraints],[text.resources,resources],
  [text.question,value.question],[text.source,value.source],[text.action,value.action]],text.report,text.status,text.filename);
 return <section id="pd-manual-check" className="pd-manual-check" aria-labelledby="pd-manual-title">
  <h3 id="pd-manual-title">{text.title}</h3>
  <p className="pd-muted">{text.why}</p>
  <label className="pd-field"><span>{text.question}</span><textarea ref={firstField} aria-required="true" rows={2} maxLength={500} value={value.question} placeholder={text.questionHint} onChange={e=>update('question',e.target.value)}/></label>
  <label className="pd-field"><span>{text.source}</span><textarea rows={2} maxLength={500} value={value.source} placeholder={text.sourceHint} onChange={e=>update('source',e.target.value)}/></label>
  <label className="pd-field"><span>{text.action}</span><textarea aria-required="true" rows={2} maxLength={500} value={value.action} placeholder={text.actionHint} onChange={e=>update('action',e.target.value)}/></label>
  <div className="pd-row">
   {save?<button type="button" className="pj-btn primary" disabled={!canDownload||save.busy} onClick={save.onSave}>{t('保存核查到这件事')}</button>:null}
   <button type="button" className={'pj-btn'+(save?'':' primary')} disabled={!canDownload} onClick={download}>{text.download}</button>
   {!save?<span className="pd-muted">{text.where}</span>:null}
  </div>
 </section>;
}
