// 指导方法库 (2026-11-16): Guidary's 11 guidance methods, each in Chinese, Japanese and English, offered to every student
// as built-in methods. Grouped by what the student is doing (申请 / 学习 / 研究 / 通用). A method becomes the steps of a
// plan without any model: its first steps are things to do now, each saving a short result; the last step hands in the
// method's work and is reviewed against the method's own criteria. Titles and the method's own text stay as written in
// the method's language; only the platform's labels below are ours. Pure: no I/O.
import {GUIDE_METHODS_DATA,GUIDE_METHODS_SHA256} from './guide-methods-data';
import {contentLanguage,isLang} from '../i18n/core';

export type GuideLang='zh'|'ja'|'en';
export type GuideMethod={id:string;category:string;title:string;description:string;goal:string;applicability:string;steps:readonly string[];criteria:readonly string[];cautions:string;example:{situation:string;finishedWork:string}};
export const GUIDE_METHODS_ORIGIN={origin:GUIDE_METHODS_DATA.origin,release:GUIDE_METHODS_DATA.release,sourceCommit:GUIDE_METHODS_DATA.sourceCommit,exampleStatus:GUIDE_METHODS_DATA.exampleStatus,sha256:GUIDE_METHODS_SHA256};
export const GUIDE_METHOD_IDS=GUIDE_METHODS_DATA.locales.zh.map(m=>m.id);
export type GuidePurpose='application'|'learning'|'research'|'general';
/** what a student is doing when they would reach for each method */
export const GUIDE_PURPOSE:Record<string,GuidePurpose>={'japan-grad-application':'application','lab-outreach':'application','statement-of-purpose':'application',interview:'application',
 'document-learning':'learning','research-weekly-report':'research','project-pitch':'research','clear-message':'general','meeting-followup':'general','draft-revision':'general','deadline-plan':'general'};
export const PURPOSE_LABEL:Record<GuidePurpose,Record<GuideLang,string>>={application:{zh:'申请',ja:'出願',en:'Applying'},learning:{zh:'学习',ja:'学習',en:'Learning'},research:{zh:'研究',ja:'研究',en:'Research'},general:{zh:'通用',ja:'汎用',en:'General'}};
import {EMAIL_FIELDS} from './field-examples';
const asLang=(l:string):GuideLang=>isLang(l)?contentLanguage(l):'zh';
export function guideMethod(id:string,lang:string='zh'):GuideMethod|null{
 const L=GUIDE_METHODS_DATA.locales[asLang(lang)]??GUIDE_METHODS_DATA.locales.zh;
 return(L.find(m=>m.id===id)??null) as GuideMethod|null;
}
export function guideMethods(lang:string='zh'):(GuideMethod&{purpose:GuidePurpose})[]{
 return(GUIDE_METHODS_DATA.locales[asLang(lang)] as readonly GuideMethod[]).map(m=>({...m,purpose:GUIDE_PURPOSE[m.id]??'general'}));
}

/** What each method's last step hands in (the fields of that step), in the student's language. */
const DELIVERABLE:Record<string,Record<GuideLang,string[]>>={
 'japan-grad-application':{zh:['申请核对表','今天先做的一件事'],ja:['出願準備リスト','今日やること'],en:['Application checklist','First thing today']},
 // 主线 2026-11-17: the email in the parts a student edits one by one, and the official facts it quotes with their sources
 // (the program looks each quote up in the task's materials)
 'lab-outreach':EMAIL_FIELDS,
 'statement-of-purpose':{zh:['志望理由书'],ja:['志望理由書'],en:['Statement of purpose']},
 'research-weekly-report':{zh:['周报'],ja:['週報'],en:['Weekly report']},
 'document-learning':{zh:['复述','换个例子'],ja:['自分の言葉で','別の例'],en:['In my own words','A new example']},
 'clear-message':{zh:['邮件正文'],ja:['メール本文'],en:['Message']},
 'project-pitch':{zh:['介绍稿'],ja:['紹介原稿'],en:['Pitch script']},
 interview:{zh:['回答稿','追问与补充'],ja:['回答','追加質問への答え'],en:['Answer','Follow-up answer']},
 'meeting-followup':{zh:['会后整理'],ja:['会議後のまとめ'],en:['Follow-up notes']},
 'draft-revision':{zh:['修订稿','改了哪里、为什么'],ja:['修正版','どこをなぜ直したか'],en:['Revised draft','What changed and why']},
 'deadline-plan':{zh:['倒排计划','今天先做的一件事'],ja:['逆算計画','今日やること'],en:['Backward plan','First thing today']},
};
const T={
 stepResult:{zh:'这一步的结果',ja:'このステップの結果',en:'Result of this step'},
 prepDone:{zh:'写下这一步的结果，下一步能接着用（每栏至少两个字）。',ja:'このステップの結果を書き、次のステップで使えるようにする（各欄2文字以上）。',en:'Write down the result of this step so the next step can use it (at least two characters per field).'},
 prepExit:{zh:'做不下去时，写下卡在哪里，先看最后一步的示范。',ja:'進めないときは、どこで止まったかを書き、最後のステップの見本を見る。',en:'If you get stuck, write down where, and look at the example in the last step.'},
 why:{zh:'方法「{t}」的第 {n} 步：{g}',ja:'「{t}」のステップ{n}：{g}',en:'Step {n} of “{t}”: {g}'},
 hand:{zh:'交出成果：{s}',ja:'成果を提出：{s}',en:'Hand in the work: {s}'},
};
const fillT=(s:string,v:Record<string,string|number>)=>s.replace(/\{(\w+)\}/g,(_,k)=>String(v[k]??''));
export const deliverableFields=(id:string,lang:string='zh')=>(DELIVERABLE[id]??{zh:['成果'],ja:['成果'],en:['Work']})[asLang(lang)];

/** A plan step made from a method (kept apart from model steps so it is always available). */
/** Criteria as one done standard: in Chinese and Japanese joined with 「；」 without doubling the full stop (2026-11-16 walk). */
export const joinCriteria=(xs:readonly string[],lang:string='zh')=>lang==='en'?xs.join(' '):xs.map(x=>x.trim().replace(/[。；;]+$/,'')).filter(Boolean).join('；')+'。';
export type MethodStep={action:string;why:string;fields:string[];doneWhen:string;exitWhen:string;example:string|null;hints:string[];kind:'prepare'|'try';review:boolean;methodId:string;methodStep:number;
 /** 2026-11-16 (walk): the criteria one by one, so a review says which one each point is about (doneWhen joins them) */
 criteria?:string[]};
/** The method as steps: every step but the last saves a short result (checked by the program); the last hands in the
 *  method's work, with the method's example, reviewed against its criteria. */
export function methodSteps(m:GuideMethod,lang:string='zh'):MethodStep[]{
 const L=asLang(lang);const n=m.steps.length;const out:MethodStep[]=[];
 for(let i=0;i<n-1;i++)out.push({action:m.steps[i],why:fillT(T.why[L],{t:m.title,n:i+1,g:m.goal}),fields:[T.stepResult[L]],doneWhen:T.prepDone[L],exitWhen:T.prepExit[L],example:null,hints:[],kind:'prepare',review:false,methodId:m.id,methodStep:i+1});
 out.push({action:fillT(T.hand[L],{s:m.steps[n-1]}),why:fillT(T.why[L],{t:m.title,n,g:m.goal}),fields:deliverableFields(m.id,L),doneWhen:joinCriteria(m.criteria,L),exitWhen:m.cautions,
  example:m.example.finishedWork,hints:[m.example.situation].filter(Boolean),kind:'try',review:true,methodId:m.id,methodStep:n,criteria:[...m.criteria]});
 return out;
}
