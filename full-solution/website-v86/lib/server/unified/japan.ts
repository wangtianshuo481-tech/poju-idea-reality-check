// 准备日本升学 · 用方法开始 (2026-11-16). A student picks school or lab cards from the shared library, sees what the task
// will be — the cards (each with its source and check date), the methods, the steps and what they will hand in — adds
// their own materials and what they are applying for, and confirms. The cards are copied into the student's own space
// as a snapshot of the revision they used (a later library batch never changes their task); the steps come from the
// built-in methods, so nothing needs a model to start, save or come back. Only reading the matching year's official
// document lets a requirement be written as checked; the steps say so and the review checks for it. A contact email
// stays a draft for the student to check and send themselves. The same path starts a task from the student's own
// materials with any method ("用我的材料开始").
import {z} from 'zod';
import {type Ctx,type NewRec,get,list,at,uid,replayOp,commit,sha256} from './db';
import {addRoutes,parse} from './api';
import {UnifiedError,uFail} from '../../unified/errors';
import {contentLanguage,fill} from '../../i18n/core';
import {KIND,type MaterialData,type ChunkData} from '../../unified/domain';
import {textMaterialParts} from './cases';
import {startPlan,methodStepX,aiState,type StartInput} from './guide';
import {refCurrent,refForNewTask} from './reflib';
import type {SchoolWithSkill,LabWithSkill} from '../../unified/ref-skills';
import {guideMethod,guideMethods,methodSteps,deliverableFields,joinCriteria,GUIDE_METHODS_ORIGIN,PURPOSE_LABEL,type GuideMethod,type GuideLang,type MethodStep} from '../../unified/guide-methods';
import {OWNERSHIP_TEXT,type SchoolData,type LabData} from '../../unified/ref-library';
import {isLearning,type StepX,type PlanJapan,type PlanMethodRef,type FeedbackX,type AttemptX,type PlanX,type JapanCheck} from '../../unified/guide-logic';
import {evidenceFor,notOriginal,REASON_TEXT,type CheckKey} from '../../unified/evidence-check';
import {refRevision} from './reflib';
import {japanEvidenceAuthority,japanCheckLabel,japanEvidenceState,japanCheckKeys,matchesJapanEvidenceSource} from './japan-evidence';
import {facultyAdmissions,facultySchoolSite,FACULTY_SCHOOL,type FacultyData} from './faculty-pilot';
import {japanSourceRead} from './japan-source-read';
import {readApplicationGuide,answerApplicationGuide,recordApplicationAction} from './japan-application-guide';

const s=(n:number)=>z.string().trim().max(n);
const idS=z.string().min(1).max(100);
const L=(c:Ctx):GuideLang=>contentLanguage(c.lang);

// ——— the method catalogue ————————————————————————————————————————————————————————
function methodView(m:GuideMethod&{purpose?:string},lang:GuideLang){
 return{id:m.id,purpose:m.purpose,purposeLabel:PURPOSE_LABEL[(m.purpose??'general') as keyof typeof PURPOSE_LABEL][lang],title:m.title,description:m.description,goal:m.goal,applicability:m.applicability,
  steps:m.steps,criteria:m.criteria,cautions:m.cautions,example:m.example,deliverable:deliverableFields(m.id,lang)};
}
const catalogue=(c:Ctx)=>({methods:guideMethods(L(c)).map(m=>methodView(m,L(c))),origin:GUIDE_METHODS_ORIGIN,lang:L(c)});
function oneMethod(c:Ctx,id:string){const m=guideMethod(id,L(c));if(!m)uFail('NOT_FOUND','没有这个方法。');return{method:methodView({...m,purpose:guideMethods(L(c)).find(x=>x.id===id)?.purpose},L(c)),origin:GUIDE_METHODS_ORIGIN};}
const refOf=(m:GuideMethod,lang:GuideLang):PlanMethodRef=>({id:m.id,title:m.title,release:GUIDE_METHODS_ORIGIN.release,lang});

// ——— start a task from a method and the student's own materials (用我的材料开始) ————————————————————
const withMethodInput=z.object({methodId:s(60).min(1),title:s(160).min(1),goal:s(2000).default(''),materialIds:z.array(idS).max(20).default([]),
 /** 'deliverable': the student already has a draft: the preparing steps are marked as not done (with the reason) */startAt:z.enum(['beginning','deliverable']).default('beginning'),
 /** 续五: the student's own draft (one of their materials) the work starts from: it fills the hand-in form the first time */draftMaterialId:idS.optional()}).strict();
const SKIP_HAVE_DRAFT={zh:'已经有稿，直接从交稿开始；这一步没有做。',ja:'下書きがあるので提出から始めた。このステップは未実施。',en:'Started from handing in an existing draft; this step was not done.'};
/** The student's own draft, as text (续五): only their own parsed material; at most 20,000 characters are carried. */
async function draftOf(c:Ctx,id:string){
 const m=await get<MaterialData>(c,KIND.material,id);if(!m)uFail('NOT_FOUND','这份稿子不在你的空间里。');
 if((m.data as any).origin==='teach'||(m.data as any).refKey)uFail('VALIDATION_FAILED','初稿要选你自己的资料（不是老师的教材，也不是资料库卡片）。');
 if(m.data.parse.state!=='parsed')uFail('STATE_CONFLICT','这份稿子还没有读取完成；等它读好再开始。');
 const chunks=(await list<ChunkData>(c,KIND.chunk,{parentId:id,limit:2000})).sort((a,b)=>a.data.index-b.data.index);
 const text=chunks.map(x=>x.data.text).join('').trim();if(text.length<4)uFail('VALIDATION_FAILED','这份稿子里没有可用的文字。');
 return{materialId:id,title:m.data.title,text:text.slice(0,20000),cut:text.length>20000};
}
async function withMethod(c:Ctx,body:unknown,op:any){
 const p=parse(withMethodInput,body);const lang=L(c);
 const m=guideMethod(p.methodId,lang);if(!m)uFail('NOT_FOUND','没有这个方法。');
 const draft=p.draftMaterialId?{...(await draftOf(c,p.draftMaterialId)),methodId:m.id}:null;
 const startAt=draft?'deliverable':p.startAt;
 const ms=methodSteps(m,lang);const stamp=at(c);
 const lead=ms.map((x,i)=>{const st=methodStepX(x,'',i);return startAt==='deliverable'&&!x.review?{...st,skipped:{reason:SKIP_HAVE_DRAFT[lang],at:stamp,auto:true}}:st;});
 const materialIds=draft&&!p.materialIds.includes(draft.materialId)?[...p.materialIds,draft.materialId]:p.materialIds;
 return startPlan(c,{title:p.title,goal:p.goal||m.goal,doneWhen:joinCriteria(m.criteria,lang),mode:'coach',learning:isLearning([p.title,p.goal].join(' ')),caseId:null,materialIds,method:null,
  source:{kind:'direct',candidateId:null,runId:null,packageId:null,snapshotId:null,carried:{constraints:[],materialIds,route:null}},frozen:null,lead,generate:false,extra:{guideMethods:[refOf(m,lang)],...(draft?{draftFrom:draft}:{})}},op);
}

// ——— 日本升学: preview and start ————————————————————————————————————————————————
const refInput=z.object({kind:z.enum(['jp_school','jp_lab','jp_faculty']),id:s(80).min(1),rev:z.number().int().min(1).max(999999).optional()}).strict();
const japanInput=z.object({refs:z.array(refInput).min(1).max(4),intent:z.enum(['application','outreach','statement']).default('application'),methodIds:z.array(s(60)).max(4).optional(),
 own:z.object({materialIds:z.array(idS).max(16).default([]),targetYear:s(40).default(''),degree:s(40).default(''),direction:s(200).default(''),category:s(80).default(''),note:s(1000).default(''),
  /** An existing draft from the student's materials or a pasted original in the outreach flow. */
  draftMaterialId:idS.optional(),draftText:z.string().max(20000).refine(text=>text.replace(/\s/g,'').length>=4).optional(),
 }).strict().default({materialIds:[],targetYear:'',degree:'',direction:'',category:'',note:''})}).strict();
/** The methods a 日本升学 task is made of: 申请核对表, 联系邮件, or 志望理由书 (续五: the page offers each on its own). */
const JAPAN_METHODS=['japan-grad-application','lab-outreach','statement-of-purpose'];
type JapanInput=z.infer<typeof japanInput>;
const TXT={
 target:{zh:['入学年月','学位','研究方向','选拔类别'],ja:['入学時期','課程','研究テーマ','選抜区分'],en:['Entry term','Degree','Research direction','Admission category']},
 targetAction:{zh:'先写清申请对象：入学年月、学位、研究方向和选拔类别（选拔类别不确定可以写「不确定」）。',ja:'まず出願の条件を書く：入学時期・課程・研究テーマ・選抜区分（区分が未定なら「未定」）。',en:'First say what you are applying for: entry term, degree, research direction and admission category (write “unsure” if you do not know the category yet).'},
 targetWhy:{zh:'先把申请对象说清楚：后面每一条要求都按它去查。',ja:'まず出願の条件をはっきりさせる。後の確認はすべてこれを基準にする。',en:'Say exactly what you are applying for first: every requirement after this is checked against it.'},
 docFields:{zh:['读到的原件（链接或文件）','原件的年度和选拔类别','从原件核对到的要求'],ja:['読んだ原本（URL・ファイル）','原本の年度と選抜区分','原本で確認した要件'],en:['Official document read (link or file)','Its year and admission category','Requirements checked in it']},
 docWhy:{zh:'资格、日期、导师接收和附件，只能按对应年度、对应选拔类别的校方原件确认。',ja:'資格・日程・教員の受け入れ・提出書類は、該当年度・該当区分の大学の原本でのみ確認できる。',en:'Eligibility, dates, supervisor acceptance and attachments can only be confirmed from the university’s document for that year and category.'},
 docHint1:{zh:'只有读到对应年度、对应选拔类别的原件，才把要求写成「已从当年官网核对」；读不到的写「待核」，并写下一步去哪里查。',ja:'該当年度・区分の原本を読めた項目だけ「当年度の公式で確認済み」と書く。読めない項目は「要確認」とし、次にどこで調べるかを書く。',en:'Only write a requirement as “checked on this year’s official site” after reading the document for that year and category; otherwise mark it “to check” and say where you will look next.'},
 docHint2:{zh:'可以把原件网页用「按链接导入」加进你的资料，或上传 PDF，核对表就能指回原文。',ja:'原本のページは「リンクから取り込み」で資料に追加するか、PDF をアップロードすると、リストから原文に戻れる。',en:'Add the official page to your materials with “import from a link”, or upload the PDF, so your checklist can point back to it.'},
 startHere:{zh:'可以从这里开始：{links}',ja:'ここから始められる：{links}',en:'You can start here: {links}'},
 statusRule:{zh:'每一项写明状态：已从当年官网核对（写出原件位置）/ 本人提供 / 待核（写下一步去哪里查）。',ja:'各項目に状態を書く：当年度の公式で確認済み（原本の場所）／本人提供／要確認（次にどこで調べるか）。',en:'Each item states its status: checked on this year’s official site (with where in the document) / provided by me / to check (with where to look next).'},
 draftRule:{zh:'邮件只是草稿：由你核对后自己决定是否发送；没有确认的接收、名额、附件要求没有写成已确认。',ja:'メールは下書き：自分で確認してから送るかどうか決める。未確認の受け入れ・定員・添付要件を確定事項として書いていない。',en:'The email is a draft for you to check and send yourself; unconfirmed acceptance, places or attachment rules are not written as confirmed.'},
 researchHint:{zh:'研究关联要能在这里核对：{url}',ja:'研究の関連はここで確かめられること：{url}',en:'The research link must be checkable here: {url}'},
 facultyOutreach:{zh:'导师联系邮件',ja:'教員への連絡メール',en:'Email a prospective supervisor'},
 facultyOutreachGoal:{zh:'写给这位导师一封简短的日文联系草稿，说明一条能从原文核对的研究关联。',ja:'この教員に宛てた短い日本語の下書きに、出典をたどれる研究上の接点を一つ示す。',en:'Draft a short Japanese email to this faculty member and explain one research connection you can verify from the source.'},
 facultyRecipient:{zh:'收件对象为「{name}」。日文称呼可用「{salutation}」。发送前请核对校方联络方式。',ja:'宛先は「{name}」です。宛名には「{salutation}」を使えます。送る前に大学が公開する連絡方法を確認してください。',en:'This draft is addressed to {name}. You can use “{salutation}” as the Japanese salutation. Verify how to contact them on the university site before sending.'},
 facultyPrepare:{zh:'打开所选导师的校方档案和研究出处。选一个具体的研究点，对照一段你自己的相关经历。',ja:'選択した教員の公式プロフィールと研究の出典を開く。具体的な研究上の接点を一つ選び、自分の経験と照らし合わせる。',en:'Open the selected faculty profile and research source. Choose one concrete research point and connect it with something you have done.'},
 facultyQuestion:{zh:'只问一项你在校方原件中还没找到答案的具体问题，写清预计入学年月、学位和选拔类别。',ja:'大学の原本で解決しなかった具体的な問いを一つ書き、入学時期・課程・選抜区分を明記する。',en:'Ask one specific question you could not resolve in the university’s documents, with your intended intake, degree and category.'},
 facultyFinish:{zh:'检查导师姓名、称呼、研究出处和待核事项，保留一封本人可以编辑的日文草稿。',ja:'教員の氏名・宛名・研究の出典・要確認事項を見直し、編集できる日本語の下書きを残す。',en:'Check the name, salutation, research source and unresolved questions. Keep an editable Japanese draft.'},
 facultyReview:{zh:'邮件抬头对应本任务锁定的导师，引用可追溯，具体问题清楚，招生、资格与接收状态按证据标记。',ja:'宛名がこのタスクで固定した教員に対応し、引用に出典があり、質問が具体的で、募集・資格・受け入れの状態を根拠に沿って記す。',en:'Address the pinned faculty member, cite traceable research, ask a specific question, and mark admission, eligibility and acceptance according to the evidence.'},
 facultyCaveat:{zh:'「{name}」的校方档案支持身份和公开研究线索。目标年度的申请资格、招生名额、事前联系及接收情况请按研究科的正式要项核对。',ja:'「{name}」の公式プロフィールでは本人と公表された研究内容を確認できます。対象年度の出願資格・募集人数・事前連絡・受け入れは研究科の正式な募集要項で確認してください。',en:'The official profile identifies {name} and their published research. Check the graduate school’s guidelines for your intake for eligibility, places, prior contact and supervisor acceptance.'},
 facultyOrigin:{zh:'资料由平台依据校方档案整理。',ja:'大学公式のプロフィールをもとにプラットフォームが整理した資料です。',en:'The platform compiled this record from the university’s official profile.'},
 facultyDraftTitle:{zh:'本人贴上的导师联系邮件原稿',ja:'自分で貼り付けた教員への連絡メールの原稿',en:'Your pasted faculty contact email original'},
 researchFields:{zh:['研究关联（原句和出处）','我做过的相关工作'],ja:['研究の関連（原文と出典）','自分の関連する経験'],en:['Research link (quoted, with source)','My related work']},
 handChecklist:{zh:'交出申请核对表：{a} {b}',ja:'出願準備リストを提出：{a} {b}',en:'Hand in the application checklist: {a} {b}'},
 handEmail:{zh:'交出日文联系邮件草稿：{a} {b}',ja:'日本語の連絡メール（下書き）を提出：{a} {b}',en:'Hand in the Japanese contact email (draft): {a} {b}'},
 exampleNote:{zh:'（示范为演示资料，人物和研究室为示例。）',ja:'（見本は例示用で、人物と研究室は架空。）',en:'(The example is illustrative; the people and lab are made up.)'},
 title:{zh:'日本大学院申请：{x}',ja:'日本の大学院出願：{x}',en:'Applying to a Japanese graduate school: {x}'},
 doneApp:{zh:'交出一份有出处的申请核对表{email}；有出处和待核的项目分开写清。',ja:'出典つきの出願準備リスト{email}を提出し、確認済みと要確認を分けて書く。',en:'Hand in an application checklist with sources{email}; checked and to-check items are kept apart.'},
 doneEmail:{zh:'和一封给本人核对的日文联系邮件草稿',ja:'と、自分で確認する日本語の連絡メール下書き',en:' and a Japanese contact email draft for you to check'},
 doneEmailOnly:{zh:'写成一封可复制的日文联系邮件草稿；把原件和仍待核的事项分开记录。',ja:'コピーできる日本語の連絡メールの下書きを作り、原本と要確認事項を分けて記録する。',en:'Write a copyable Japanese contact email draft. Keep the originals and the items still to verify separate.'},
 fromPreview:{zh:'开始前你填的申请对象，作为第 1 版保存。',ja:'開始前に入力した出願条件を第1版として保存した。',en:'What you entered before starting is saved as version 1.'},
 pastedDraft:{zh:'本人贴上的研究室联系邮件原稿',ja:'自分で貼り付けた研究室への連絡メールの原稿',en:'Your pasted lab contact email original'},
 skipTargetWithDraft:{zh:'你选择先写邮件。申请对象还未填齐，请在核对项补齐。',ja:'先にメールを作成するため、まだ揃っていない出願条件は確認項目で補ってください。',en:'You chose to work on the email first. Add the missing application details in the verification section.'},
 cardTitle:{zh:'资料卡：{x}',ja:'資料カード：{x}',en:'Library card: {x}'},
 dirHint:{zh:'「{x}」只核到校方目录里的列名：研究主题、老师是否接收学生和招生时间都还待核，邮件和核对表里不要写成已确认；先打开目录和详情页再写研究关联。',ja:'「{x}」は大学の目録で名前が確認できただけ。研究テーマ・教員の受け入れ・募集時期は要確認で、メールやリストで確定事項として書かない。先に目録と詳細ページを開いてから研究の関連を書く。',en:'“{x}” is only checked as a name in the university’s directory: its research topics, whether the supervisor takes students and the admission dates are still to check, so do not write them as confirmed; open the directory and the detail page before writing the research link.'},
 legacyLab:{zh:'「{x}」所在的学校已并入「{y}」：研究室按资料原样保留，申请条件请看继承学校的要项。',ja:'「{x}」の大学は「{y}」に統合された。研究室は資料のまま残すが、出願条件は承継大学の要項で確認する。',en:'The university of “{x}” merged into “{y}”: the lab is kept as recorded; check the admission rules of the university that took it over.'},
};
const pick=<K extends keyof typeof TXT>(k:K,lang:GuideLang)=>TXT[k][lang] as any;
/** How far a Skill's evidence goes, in the student's language. */
export const EVIDENCE_TEXT:Record<string,Record<GuideLang,string>>={
 'institution-record':{zh:'学校身份记录（学校代码与官网）',ja:'大学の身元記録（学校コードと公式サイト）',en:'institution record (school code and official site)'},
 'official-detail':{zh:'已核到校方详情页（具名的研究室页面）',ja:'大学の詳細ページで確認済み（研究室の個別ページ）',en:'checked to an official detail page (the lab’s own page)'},
 'official-directory':{zh:'只核到校方目录里的列名',ja:'大学の目録で名前のみ確認',en:'only listed by name in an official directory'},
 'official-faculty':{zh:'已核到校方导师档案',ja:'大学公式の教員プロフィールで確認済み',en:'verified in the university faculty profile'},
 'official-faculty-roster':{zh:'校方具名教员名录',ja:'大学公式の教員名簿で確認済み',en:'verified by name in the university faculty roster'},
};
/** What a lab only listed in a directory cannot tell yet: kept as 待核 wherever the card is shown. */
const PENDING_FIELDS:Record<GuideLang,string[]>={
 zh:['老师是否接收学生：待核（目录只列名称）','招生时间和选拔类别：待核（看对应年度的募集要项）','具体研究主题：待核（打开目录和详情页）'],
 ja:['教員の受け入れ：要確認（目録は名前のみ）','募集時期と選抜区分：要確認（該当年度の募集要項で）','具体的な研究テーマ：要確認（目録と詳細ページで）'],
 en:['Whether the supervisor takes students: to check (the directory only lists the name)','Admission dates and category: to check (see that year’s application guidelines)','Research topics: to check (open the directory and the detail page)'],
};

/** The 逐个独立 Skill a card carries (续五): its id and version, how far its evidence goes, its steps, standard and sources. */
type CardSkill={id:string;version:string;evidence:string;checkedOn:string;steps:string[];standard:string[];sources:{role:string;title:string;url:string}[]};
type Card={kind:'jp_school'|'jp_lab'|'jp_faculty';id:string;rev:number;title:string;school:{code:string;name:string;prefecture:string;ownership:string;site:SchoolData['site']}|null;
 url:string|null;sourceUrl:string|null;admissionsUrl:string|null;field:string|null;scope:string|null;checkedOn:string|null;cardKind:string|null;successor:{code:string;name:string}|null;batch:string;
 skill:CardSkill|null;path:string|null;evidence:string|null;faculty?:FacultyData;
 /** a lab whose school merged into another: the lab is kept as recorded and the student is told where to apply */schoolSuccessor?:{code:string;name:string}|null};
const cardSkill=(x:any):CardSkill|null=>x&&typeof x.id==='string'?{id:x.id,version:String(x.version??''),evidence:String(x.evidence??''),checkedOn:String(x.checkedOn??''),steps:Array.isArray(x.steps)?x.steps:[],standard:Array.isArray(x.standard)?x.standard:[],sources:Array.isArray(x.sources)?x.sources:[]}:null;
async function cardsOf(c:Ctx,refs:JapanInput['refs'],degree:string,category:string,guards?:StartInput['guards']):Promise<Card[]>{
 const out:Card[]=[];
 // an old card mapped to a Skill opens the Skill (the record it points at now)
 for(const r of refs){const row=await refForNewTask(c,r.kind,r.id,r.rev,guards);
  if(!row)uFail('NOT_FOUND','资料库里没有这张卡，或它已经失效。请重新查一次。');
  if(r.kind==='jp_school'){const d=row.data as SchoolWithSkill;
   out.push({kind:'jp_school',id:row.id,rev:row.rev,title:d.name,school:{code:d.code,name:d.name,prefecture:d.prefecture,ownership:d.ownership,site:d.site},url:d.site?.url??null,sourceUrl:d.site?.sourceUrl??null,
    admissionsUrl:d.skill?.sources.find(s=>s.role==='admissions')?.url??null,field:null,scope:null,checkedOn:d.skill?.checkedOn??null,cardKind:null,successor:d.successor,batch:row.batch,skill:cardSkill(d.skill),path:null,evidence:d.skill?.evidence??null});}
  else if(r.kind==='jp_faculty'){
   const d=row.data as FacultyData;
   const sd=(await refCurrent(c,'jp_school',d.schoolCode))?.data as SchoolData|undefined;
   const homepage=facultySchoolSite(d);
   const niigata=d.schoolCode===FACULTY_SCHOOL;
   const school=sd?{code:sd.code,name:sd.name,prefecture:sd.prefecture,ownership:sd.ownership,site:sd.site}:
    {code:d.schoolCode,name:d.university,prefecture:niigata?'新潟':'',ownership:niigata?'national':'',site:homepage?{url:homepage,sourceUrl:d.profileUrl}:null};
   const local=L(c)==='zh'?null:d.translations?.[L(c) as 'en'|'ja'];
   out.push({kind:'jp_faculty',id:row.id,rev:row.rev,title:d.name,school,url:d.profileUrl,sourceUrl:d.profileUrl,
    admissionsUrl:facultyAdmissions(d,degree,category).url,field:local?.field??d.field,scope:local?.clue??d.clue,
    checkedOn:d.checkedOn,cardKind:'faculty',successor:sd?.successor??null,batch:row.batch,skill:cardSkill({...d.skill,steps:local?.steps??d.skill.steps}),path:null,evidence:d.evidence,faculty:d});
  }
  else{const d=row.data as LabWithSkill;const sch=d.schoolCode?await refCurrent(c,'jp_school',d.schoolCode):null;const sd=sch?.data as SchoolData|undefined;
   out.push({kind:'jp_lab',id:row.id,rev:row.rev,title:`${d.name}（${d.university}）`,school:sd?{code:sd.code,name:sd.name,prefecture:sd.prefecture,ownership:sd.ownership,site:sd.site}:null,url:d.url,sourceUrl:null,admissionsUrl:d.admissionsUrl,field:d.field,scope:d.scope,checkedOn:d.checkedOn,cardKind:d.cardKind,
    successor:null,schoolSuccessor:sd?.successor??null,batch:row.batch,skill:cardSkill(d.skill),path:d.path||null,evidence:d.evidence??null});}
 }
 if(out.some(x=>x.successor))uFail('VALIDATION_FAILED',fill('「{x}」已经并入「{y}」，旧校停止大学院招生。请改选继承学校。',{x:out.find(x=>x.successor)!.title,y:out.find(x=>x.successor)!.successor!.name}));
 return out;
}
/** The card as the student keeps it: what it is, where it came from and what it can and cannot support. */
function cardText(x:Card,lang:GuideLang){
 const own=x.school?OWNERSHIP_TEXT[x.school.ownership as keyof typeof OWNERSHIP_TEXT]?.[lang]??x.school.ownership:'';
 const lines=[`# ${fill(pick('cardTitle',lang),{x:x.title})}`,''];
 if(x.faculty){
  const {title,affiliations,profileUrl}=x.faculty;
  lines.push(`- ${title} · ${affiliations.join(' / ')}`,`- ${fill(pick('facultyCaveat',lang),{name:x.faculty.name})}`,`- ${pick('facultyOrigin',lang)}`,`- ${profileUrl}`);
 }
 if(x.kind==='jp_lab')lines.push(`- ${lang==='en'?'Kind':lang==='ja'?'種類':'类型'}：${x.cardKind==='lab'?(lang==='en'?'research group':lang==='ja'?'研究室':'研究室'):(lang==='en'?'directory or programme':lang==='ja'?'目録・研究プロジェクト':'目录或研究项目')}`);
 if(x.school)lines.push(`- ${lang==='en'?'School':lang==='ja'?'大学':'学校'}：${x.school.name}（${[x.school.code,x.school.prefecture,own].filter(Boolean).join('，')}）`);
 if(x.school?.site)lines.push(`- ${lang==='en'?'Official site':lang==='ja'?'公式サイト':'学校官网'}：${x.school.site.url}${x.school.site.sourceUrl?`（${lang==='en'?'entry from':lang==='ja'?'出典':'入口出处'}：${x.school.site.sourceUrl}）`:''}`);
 if(x.field)lines.push(`- ${lang==='en'?'Research area':lang==='ja'?'研究分野':'研究方向'}：${x.field}`);
 if(x.scope)lines.push(`- ${lang==='en'?'What it covers':lang==='ja'?'範囲':'范围说明'}：${x.scope}`);
 if(x.url&&x.kind==='jp_lab')lines.push(`- ${lang==='en'?'Official page':lang==='ja'?'公式ページ':'官方页面'}：${x.url}`);
 if(x.admissionsUrl)lines.push(`- ${lang==='en'?'Admissions entry':lang==='ja'?'入試情報':'招生入口'}：${x.admissionsUrl}`);
 if(x.path)lines.push(`- ${lang==='en'?'Where in the directory':lang==='ja'?'目録内の位置':'目录内定位'}：${x.path}`);
 if(x.checkedOn)lines.push(`- ${lang==='en'?'Checked on':lang==='ja'?'確認日':'核对日期'}：${x.checkedOn}`);
 if(x.evidence)lines.push(`- ${lang==='en'?'Evidence':lang==='ja'?'根拠の範囲':'证据范围'}：${EVIDENCE_TEXT[x.evidence]?.[lang]??x.evidence}`);
 // a lab only listed in a directory: what the listing cannot tell yet
 if(x.kind==='jp_lab'&&x.evidence==='official-directory')for(const k of PENDING_FIELDS[lang])lines.push(`- ${k}`);
 lines.push(`- ${lang==='en'?'Library record':lang==='ja'?'資料庫の記録':'资料库记录'}：${x.kind}/${x.id} rev ${x.rev}${x.skill?` · Skill ${x.skill.id}（${x.skill.version}）`:''}`);
 if(x.skill){
  lines.push('',`## ${lang==='en'?'How this Skill works':lang==='ja'?'この Skill の手順':'这份 Skill 的做法'}`,...x.skill.steps.map((s,i)=>`${i+1}. ${s}`));
  lines.push('',`## ${lang==='en'?'What it hands in':lang==='ja'?'成果と完了基準':'交付与完成标准'}`,...x.skill.standard);
  lines.push('',`## ${lang==='en'?'Official sources':lang==='ja'?'公式の出典':'官方出处'}`,...x.skill.sources.map(s=>`- ${s.role} · ${s.title}：${s.url}`));
 }
 lines.push('',lang==='en'?'A shared research area only means it is worth a closer look. Whether the lab takes students, prior contact, eligibility, dates and attachments are confirmed only from the university’s documents for the target year and admission category.'
  :lang==='ja'?'研究分野が重なることは、詳しく調べる価値があることを示すだけ。受け入れの有無、事前連絡、出願資格、日程、提出書類は、対象年度・選抜区分の大学の原本で確認する。'
  :'研究方向有交集只说明值得进一步了解。是否招生、事前联系、申请资格、日期和附件，以目标年度、目标选拔类别的校方原件为准。');
 return lines.join('\n');
}
/** The steps of the task: the student's application target, the official document, the checklist, the email draft, and
 *  any other method chosen. */
function facultyMail(base:GuideMethod,d:FacultyData,lang:GuideLang):GuideMethod{
 const label=pick('facultyOutreach',lang),goal=pick('facultyOutreachGoal',lang);
 const recipient=fill(pick('facultyRecipient',lang),{name:d.name,salutation:`${d.name} 先生`});
 return {...base,title:label,description:goal,goal,applicability:pick('facultyPrepare',lang),
  steps:[pick('facultyPrepare',lang),pick('facultyQuestion',lang),recipient,pick('facultyFinish',lang)],criteria:[pick('facultyReview',lang)],
  cautions:fill(pick('facultyCaveat',lang),{name:d.name}),example:{situation:'',finishedWork:''}};
}

function japanSteps(cards:Card[],methodIds:string[],lang:GuideLang):{steps:MethodStep[];methods:GuideMethod[]}{
 const app=guideMethod('japan-grad-application',lang)!;
 const base=guideMethod('lab-outreach',lang)!;
 const faculty=cards.find(x=>x.faculty)?.faculty;
 const out=faculty?facultyMail(base,faculty,lang):base;
 const methods:GuideMethod[]=[];const steps:MethodStep[]=[];
 const useApp=methodIds.includes(app.id),useOut=methodIds.includes(out.id);
 const links=[...new Set(cards.flatMap(x=>[x.admissionsUrl,x.kind==='jp_lab'||x.kind==='jp_faculty'?x.url:null,x.school?.site?.url??null]).filter((u):u is string=>!!u))];
 const lab=cards.find(x=>x.kind==='jp_lab');
 const researchUrl=faculty?.clueSourceUrl??faculty?.profileUrl??lab?.url??null;
 // what the evidence of the chosen Skills does not cover yet, said where the student writes (续五)
 const caveats=[...cards.filter(x=>x.kind==='jp_lab'&&x.evidence==='official-directory').map(x=>fill(pick('dirHint',lang),{x:x.title})),
  ...cards.filter(x=>x.kind==='jp_lab'&&x.schoolSuccessor).map(x=>fill(pick('legacyLab',lang),{x:x.title,y:x.schoolSuccessor!.name})),
  ...(faculty?[fill(pick('facultyCaveat',lang),{name:faculty.name})]:[])];
 const anchor=useApp?app:useOut?out:app;
 // 主线 2026-11-17: its own instruction — the method's first step (找一条研究关联…) is the next step's, not this one's
 steps.push({action:pick('targetAction',lang),why:pick('targetWhy',lang),fields:pick('target',lang),doneWhen:methodSteps(anchor,lang)[0].doneWhen,exitWhen:methodSteps(anchor,lang)[0].exitWhen,example:null,hints:[],kind:'prepare',review:false,methodId:anchor.id,methodStep:1});
 if(useApp){methods.push(app);
  steps.push({action:app.steps[1]+(links.length?'\n'+fill(pick('startHere',lang),{links:links.join(' · ')}):''),why:pick('docWhy',lang),fields:pick('docFields',lang),doneWhen:methodSteps(app,lang)[0].doneWhen,exitWhen:app.cautions,example:null,hints:[pick('docHint1',lang),pick('docHint2',lang),...caveats],kind:'prepare',review:false,methodId:app.id,methodStep:2});
  steps.push({action:fill(pick('handChecklist',lang),{a:app.steps[2],b:app.steps[3]}),why:app.goal,fields:deliverableFields(app.id,lang),doneWhen:joinCriteria([...app.criteria,pick('statusRule',lang)],lang),exitWhen:app.cautions,
   example:app.example.finishedWork+'\n'+pick('exampleNote',lang),hints:[pick('docHint1',lang),...caveats],kind:'try',review:true,methodId:app.id,methodStep:4,criteria:[...app.criteria,pick('statusRule',lang)]});}
 if(useOut){methods.push(out);
  if(!useApp)steps.push({action:out.steps[0]+(researchUrl?'\n'+fill(pick('researchHint',lang),{url:researchUrl}):''),why:out.goal,fields:pick('researchFields',lang),doneWhen:methodSteps(out,lang)[0].doneWhen,exitWhen:out.cautions,example:null,hints:[out.steps[1],...caveats],kind:'prepare',review:false,methodId:out.id,methodStep:1});
  steps.push({action:fill(pick('handEmail',lang),{a:out.steps[2],b:out.steps[3]}),why:out.goal,fields:deliverableFields(out.id,lang),doneWhen:joinCriteria([...out.criteria,pick('draftRule',lang)],lang),exitWhen:out.cautions,
   example:faculty?null:out.example.finishedWork+'\n'+pick('exampleNote',lang),hints:[...(researchUrl?[fill(pick('researchHint',lang),{url:researchUrl})]:[]),out.steps[0],out.steps[1],...caveats],kind:'try',review:true,methodId:out.id,methodStep:4,criteria:[...out.criteria,pick('draftRule',lang)]});}
 for(const id of methodIds){if(id===app.id||id===out.id)continue;const m=guideMethod(id,lang);if(!m)uFail('NOT_FOUND','没有这个方法。');methods.push(m);steps.push(...methodSteps(m,lang));}
 return{steps,methods};
}
async function japanPlan(c:Ctx,p:JapanInput,guards?:StartInput['guards']){
 const lang=L(c);const cards=await cardsOf(c,p.refs,p.own.degree,p.own.category,guards);
 const facultyCards=cards.filter(c=>c.kind==='jp_faculty');
 const faculty=facultyCards[0];
 if(facultyCards.length>1)uFail('VALIDATION_FAILED','每个任务只能选一位导师。');
 if(faculty&&cards.some(x=>x.kind==='jp_school'&&x.id!==faculty.faculty!.schoolCode||x.kind==='jp_lab'&&x.id!==faculty.faculty!.catalogLabId))
  uFail('VALIDATION_FAILED','所选导师与学校或研究室的关联未核实。请重新选择。');
 const methodIds=p.methodIds?.length?p.methodIds:p.intent==='outreach'?['lab-outreach']:p.intent==='statement'?['statement-of-purpose']:
  faculty?['japan-grad-application']:['japan-grad-application','lab-outreach'];
 if(!methodIds.some(id=>JAPAN_METHODS.includes(id)))uFail('VALIDATION_FAILED','日本升学任务要选「日本大学院申请清单」「研究室联系邮件」或「写一版志望理由书」中的至少一个方法。');
 // a contact email is written to a lab: one has to be chosen (续五)
 if(methodIds.includes('lab-outreach')&&!methodIds.includes('japan-grad-application')&&!faculty&&!cards.some(x=>x.kind==='jp_lab'&&x.cardKind==='lab'))uFail('VALIDATION_FAILED','联系邮件要写给一个研究室：请先选一个研究室（不是学校或目录）。');
 for(const id of p.own.materialIds){const m=await get<MaterialData>(c,KIND.material,id);if(!m)uFail('NOT_FOUND','这份资料不在你的空间里。');}
 const {steps,methods}=japanSteps(cards,methodIds,lang);
 if(p.own.draftText!==undefined&&(p.own.draftMaterialId||p.intent!=='outreach'||methodIds[0]!=='lab-outreach'||steps.find(st=>st.review)?.methodId!=='lab-outreach'))
  uFail('VALIDATION_FAILED','直接贴上的原稿用于联系研究室的邮件。请选择直接贴上或已有资料中的一种原稿。');
 const school=faculty?.school??cards.find(x=>x.school)?.school??null,lab=cards.find(x=>x.kind==='jp_lab')??null;
 const name=[school?.name,faculty?.title??lab?.title.replace(/（.*）$/,'')].filter(Boolean).join(' · ')||cards[0].title;
 const email=methodIds.includes('lab-outreach');
 const recipient=email&&faculty?.faculty?{name:faculty.faculty.name,title:faculty.faculty.title,salutation:`${faculty.faculty.name} 先生`,profileUrl:faculty.faculty.profileUrl}:null;
 const doneWhen=methodIds.includes('japan-grad-application')?fill(pick('doneApp',lang),{email:email?pick('doneEmail',lang):''}):
  email?pick('doneEmailOnly',lang):joinCriteria(methods[0].criteria,lang);
 return{lang,cards,methods,steps,methodIds,school,lab,faculty,recipient,title:fill(pick('title',lang),{x:name}).slice(0,160),goal:methods[0].goal,doneWhen,
  missing:(['targetYear','degree','direction','category'] as const).filter(k=>!p.own[k]).map(k=>pick('target',lang)[['targetYear','degree','direction','category'].indexOf(k)])};
}
async function japanPreview(c:Ctx,body:unknown){
 const p=parse(japanInput,body);const x=await japanPlan(c,p);const ai=await aiState(c);
 const own=[];for(const id of p.own.materialIds){const m=await get<MaterialData>(c,KIND.material,id);if(m)own.push({id,title:m.data.title});}
 return{title:x.title,goal:x.goal,doneWhen:x.doneWhen,cards:x.cards,methods:x.methods.map(m=>methodView(m,x.lang)),
  steps:x.steps.map(st=>({instruction:st.action,fields:st.fields,review:st.review,doneWhen:st.doneWhen,methodId:st.methodId})),deliverables:x.steps.filter(st=>st.review).map(st=>({fields:st.fields,methodId:st.methodId})),
  inputs:{targetYear:p.own.targetYear,degree:p.own.degree,direction:p.own.direction,category:p.own.category},missing:x.missing,materials:own,ai:{available:ai.available},origin:GUIDE_METHODS_ORIGIN,...(x.recipient?{recipient:x.recipient}:{})};
}
export async function japanStart(c:Ctx,body:unknown,op:any,options:{stableSnapshots?:boolean;snapshotGeneration?:string}={}){
 const p=parse(japanInput,body);
 if(op){const again=await replayOp(c,op.scope,op.key,op.request);if(again)return again.response;}
 const sourceGuards:NonNullable<StartInput['guards']>=[],x=await japanPlan(c,p,sourceGuards);const lang=x.lang;
 // A pasted original stays on this plan and never becomes a piece of documentary evidence.
 const mainMethod=x.steps.find(st=>st.review)?.methodId??null;
 const draft:PlanX['draftFrom']=p.own.draftText!==undefined?{materialId:null,title:pick(x.faculty?'facultyDraftTitle':'pastedDraft',lang),text:p.own.draftText,cut:false,methodId:mainMethod}:
  p.own.draftMaterialId?{...(await draftOf(c,p.own.draftMaterialId)),methodId:mainMethod}:null;
 // the cards, copied into the student's space at the revision used (the same card and revision is reused, not copied again)
 const refs:PlanJapan['refs']=[];const mats:string[]=[];
 for(const card of x.cards){const key=`${card.kind}:${card.id}:${card.rev}`;
  const have=await c.db.prepare("SELECT id FROM u_records WHERE owner=? AND kind=? AND deleted_at IS NULL AND json_extract(data,'$.refKey')=? LIMIT 1").bind(c.owner,KIND.material,key).first<{id:string}>();
  let id=have?.id??null;
  if(!id){const m=await textMaterialParts(c,{title:fill(pick('cardTitle',lang),{x:card.title}),text:cardText(card,lang),...(options.stableSnapshots?{id:'jref-'+await sha256([key,options.snapshotGeneration??''])}:{}),mime:'text/markdown',license:'unknown',
    source:{type:'url',url:card.url??card.school?.site?.url??'https://www.mext.go.jp/b_menu/toukei/mext_01087.html',finalUrl:card.url??card.school?.site?.url??'',fetchedAt:at(c),contentType:'text/markdown'},refKey:key});
   try{await commit(c,{create:[m.create],extra:m.extra,audit:[m.audit],guards:sourceGuards});}catch(error){const existing=await get<MaterialData>(c,KIND.material,m.id);if(!options.stableSnapshots||!existing||(existing.data as any).refKey!==key)throw error;}id=m.id;}
  refs.push({kind:card.kind,id:card.id,rev:card.rev,title:card.title,materialId:id,...(card.field?{field:card.field}:{})});mats.push(id);}
 const stamp0=at(c);
 const own=p.own;const target=pick('target',lang) as string[];const vals=[own.targetYear,own.degree,own.direction,own.category];
 const haveTarget=vals.every(v=>v.trim().length>=2);
 const lead:StepX[]=x.steps.map((st,i)=>{const s=methodStepX(st,'',i);
  // With a pasted draft, missing target fields can still be filled from JapanChecks after the email starts.
  if(i===0&&own.draftText!==undefined&&!haveTarget)return{...s,skipped:{reason:pick('skipTargetWithDraft',lang),at:stamp0,auto:true}};
  // The preparing steps of the deliverable's method are recorded as not done.
  return draft&&i>0&&!st.review&&st.methodId===mainMethod?{...s,skipped:{reason:SKIP_HAVE_DRAFT[lang],at:stamp0,auto:true}}:s;});
 // what the student entered before starting is their own first version of step 1 (checked by the program)
 const leadAttempt:StartInput['leadAttempt']=haveTarget?(planId,caseId,stepId,st)=>{
  const attemptId=uid(),stamp=at(c);const fields=Object.fromEntries(target.map((k,i)=>[k,vals[i]]));
  const attempt:AttemptX={planId,stepId,n:1,fields,materialIds:[],aiDrafted:false,rulesVersion:`plan-step:${stepId}:preview`,submittedAt:stamp,review:{state:'not_needed',jobId:null,n:0,message:null}};
  const fb:FeedbackX={attemptId,stepId,planId,by:'machine_rule',findings:[],result:'pass',rubricLevels:{},rubricVersion:attempt.rulesVersion,appeal:null,message:pick('fromPreview',lang)};
  const create:NewRec[]=[{kind:KIND.attempt,id:attemptId,parentId:stepId,caseId,state:'own',data:attempt},{kind:KIND.feedback,parentId:stepId,caseId,state:'pass',data:fb}];
  return{create,step:{...st,state:'completed',completion:{by:'artifact_check',at:stamp}}};}:undefined;
 const japan:PlanJapan={intent:p.intent,refs,schoolCode:x.school?.code??null,labId:x.lab?.id??null,targetYear:own.targetYear,degree:own.degree,direction:own.direction,category:own.category,
  ...(x.faculty?{facultyId:x.faculty.id}:{}),...(x.recipient?{recipient:x.recipient}:{})};
 const draftMaterialId=draft?.materialId;
 const materialIds=[...mats,...own.materialIds.filter(id=>!mats.includes(id)),...(draftMaterialId&&!mats.includes(draftMaterialId)&&!own.materialIds.includes(draftMaterialId)?[draftMaterialId]:[])];
 return startPlan(c,{title:x.title,goal:x.goal+(own.note?'\n'+own.note:''),doneWhen:x.doneWhen,mode:'coach',learning:false,caseId:null,materialIds,method:null,
  source:{kind:'direct',candidateId:null,runId:null,packageId:null,snapshotId:null,carried:{constraints:[],materialIds,route:null}},frozen:null,lead,generate:false,leadAttempt,
  guards:sourceGuards,extra:{guideMethods:x.methods.map(m=>refOf(m,lang)),japan,...(draft?{draftFrom:draft}:{})}},op);
}

// ——— 主线 2026-11-17: 待核 → 补资料 → 重新核对 ——————————————————————————————————————————
// A 日本升学 task keeps a short list of what its official documents still have to confirm (when the student applies, whether
// the supervisor takes students, the research topics). The student adds a link or a file for one item; the program finds
// the paragraph about it and checks that the document is for the task's year, degree and admission category
// (evidence-check.ts). Only then does the item read 已核对, with that paragraph; otherwise it stays 待核 and says why and
// where to look next. Saying an original could not be found keeps it 待核 with the student's note. No model is used.
const CHECK_TXT={
 schoolFirst:{zh:'先从学校官网找到与你方向对应的研究科，再找该研究科的招生入口与当年度的募集要项。',ja:'まず大学公式サイトで自分の分野に合う研究科を探し、研究科の入試ページと対象年度の募集要項を確認する。',en:'Find the graduate school for your field on the university site first, then open its admissions page and the guidelines for your intake.'},
 decideTarget:{zh:'先确定预计入学年度、学位和选拔类别，再在对应研究科找募集要项。还不确定时可以先保存官网入口。',ja:'入学予定年度・課程・選抜区分を決めてから、該当研究科で募集要項を探す。未定の場合は公式サイトの入口を記録できる。',en:'First choose a tentative entry year, degree and admission category. If you are unsure, save the official starting point and return when you know.'},
 next:{admission:{zh:'打开招生入口，找 {y} 入学、{d}、{k} 的募集要项，看「出願期間」',ja:'入試情報を開き、{y}入学・{d}・{k}の募集要項で「出願期間」を確認する',en:'Open the admissions page, find the {y} guidelines for {d}, {k}, and read the application period'},
  accept:{zh:'在同一份募集要项里找「事前」「指導教員」；研究室页面写了招生说明的话也看一下',ja:'同じ募集要項で「事前」「指導教員」を探す。研究室ページの募集案内も確認する',en:'Look for 事前 / 指導教員 in the same guidelines, and the lab page’s notes on taking students'},
  topic:{zh:'打开研究室的校方页面，找写研究内容的那一段',ja:'研究室の公式ページで研究内容の段落を探す',en:'Open the lab’s official page and find the paragraph on its research'}},
 faculty:{accept:{zh:'在目标年度的正式要项里找「指導教員」和「事前連絡」，再核实所选导师是否接收。',ja:'対象年度の正式な募集要項で「指導教員」と「事前連絡」を確認し、選んだ教員の受け入れを確認する。',en:'Find the supervision and prior-contact rules for your intake, then verify whether your selected supervisor is taking students.'},
  topic:{zh:'打开这位导师的校方档案，找一段能与自己经历对照的研究描述。',ja:'この教員の大学公式プロフィールを開き、自分の経験に結び付けられる研究内容を一か所選ぶ。',en:'Open this faculty member’s university profile and find a research description you can connect to your experience.'}},
} as const;
type CheckView={key:CheckKey;label:string;status:'pending'|'checked';next:string;nextUrl:string|null;note:string|null;evidence:(NonNullable<JapanCheck['evidence']>&{reasonText:string[]})|null;tries:number};
async function facultyOf(c:Ctx,j:PlanJapan):Promise<FacultyData|null>{
 const ref=j.refs.find(r=>r.kind==='jp_faculty'&&r.id===j.facultyId);
 return ref?(await refRevision(c,'jp_faculty',ref.id,ref.rev))?.data??null:null;
}
async function checkLinks(c:Ctx,j:PlanJapan){
 const faculty=await facultyOf(c,j);
 if(faculty){
  const entry=facultyAdmissions(faculty,j.degree,j.category);
  const school=(await refCurrent(c,'jp_school',faculty.schoolCode))?.data as SchoolData|undefined;
  const fallback=school?.site?.url??facultySchoolSite(faculty)??faculty.profileUrl;
  return{admission:entry.url??fallback,accept:entry.url??fallback,topic:faculty.profileUrl,labAdmissions:!!entry.url&&entry.scope!=='overview'};
 }
 let admissions:string|null=null,lab:string|null=null,site:string|null=null;
 for(const r of j.refs){const row=await refRevision(c,r.kind as any,r.id,r.rev);const x:any=row?.data??{};
  if(r.kind==='jp_lab'&&r.id===j.labId){lab=x.url??null;admissions=x.admissionsUrl??x.skill?.sources?.find((s:any)=>s.role==='admissions')?.url??null;}
  else if(r.kind==='jp_school'){site??=x.site?.url??null;admissions??=x.skill?.sources?.find((s:any)=>s.role==='admissions')?.url??null;}}
 return{admission:admissions??site??lab,accept:admissions??lab??site,topic:lab??site,labAdmissions:!!admissions};
}
/** Who the task's lab is, for research topics: its names and its official pages, at the revision the task used. */
async function labOf(c:Ctx,j:PlanJapan){
 const names:string[]=[],urls:string[]=[];
 for(const r of j.refs.filter(x=>x.kind==='jp_lab')){const row=await refRevision(c,'jp_lab',r.id,r.rev);const x:any=row?.data??{};
  names.push(r.title,x.name??'');for(const u of [x.url,x.directoryUrl,...(x.skill?.sources??[]).filter((s:any)=>s.role==='research'||s.role==='detail').map((s:any)=>s.url)])if(u)urls.push(u);}
 return names.length?{names:names.filter(Boolean),urls}:null;
}
async function checksView(c:Ctx,plan:{id:string;version:number;data:PlanX}){
 const d=plan.data,j=d.japan;if(!j)uFail('VALIDATION_FAILED','这个任务不是日本升学任务，没有核对项。');
 const lang=L(c);const links=await checkLinks(c,j);
 const authority=Object.values(j.checks??{}).some(x=>x.status==='checked')?await japanEvidenceAuthority(c,j):{urls:[]};
 const incomplete=[j.targetYear,j.degree,j.category].some(x=>!x?.trim()||/^(\?|未定|不确定|わからない|unsure|unknown|tbd|not sure)$/i.test(x.trim()));
 const items:CheckView[]=japanCheckKeys(j).map(k=>{const x=j.checks?.[k];
  const next=k==='admission'?(incomplete?CHECK_TXT.decideTarget[lang]:!links.labAdmissions?CHECK_TXT.schoolFirst[lang]:
   fill(CHECK_TXT.next[k][lang],{y:j.targetYear,d:j.degree,k:j.category})):j.facultyId?CHECK_TXT.faculty[k][lang]:CHECK_TXT.next[k][lang];
  // 2026-11-17 (review): an item checked for an earlier target is to check again once the target changed
  const {status,reasons}=japanEvidenceState(j,k,x,authority);
  return{key:k,label:japanCheckLabel(j,k,lang),status,next,nextUrl:links[k],note:x?.note??null,
   evidence:x?.evidence?{...x.evidence,reasons,reasonText:reasons.map(r=>REASON_TEXT[r]?.[lang]??r)}:null,tries:x?.history.length??0};});
 return{planId:plan.id,version:plan.version,targetIncomplete:incomplete,target:{targetYear:j.targetYear,degree:j.degree,direction:j.direction,category:j.category},manualCheck:j.manualCheck??null,items,
  counts:{checked:items.filter(x=>x.status==='checked').length,pending:items.filter(x=>x.status==='pending').length}};
}
const checkKeyS=z.enum(['admission','accept','topic']);
const checkIdS=z.string().regex(/^[\w-]{1,100}$/);
async function planFor(c:Ctx,id:string){const p=await get<PlanX>(c,KIND.plan,id);if(!p)uFail('NOT_FOUND','这个任务不在你的空间里。');
 if(p.data.state==='archived'||p.data.state==='completed')uFail('STATE_CONFLICT','任务已经结束，不能再改核对项。');
 if(!p.data.japan)uFail('VALIDATION_FAILED','这个任务不是日本升学任务。');return p;}
function keyOf(d:PlanX,key:string):CheckKey{const k=checkKeyS.safeParse(key);if(!k.success||!japanCheckKeys(d.japan).includes(k.data))uFail('VALIDATION_FAILED','这个任务没有这一项。');return k.data;}
async function addEvidence(c:Ctx,id:string,key:string,body:unknown){
 const p=parse(z.object({materialId:checkIdS,baseVersion:z.number().int().positive().optional()}).strict(),body);
 const plan=await planFor(c,id);const j=plan.data.japan!;const k=keyOf(plan.data,key);
 if(p.baseVersion&&p.baseVersion!==plan.version)uFail('VERSION_CONFLICT','任务已经有更新，请刷新后再补。');
 const m=await get<MaterialData>(c,KIND.material,p.materialId);if(!m)uFail('NOT_FOUND','这份资料不在你的空间里。');
 // 2026-11-17 (review): only an original counts — not a library card, a teacher's file, the student's draft or their own text
 const why=notOriginal(m.data as any,m.id,plan.data.draftFrom?.materialId);
 if(why)uFail('VALIDATION_FAILED',why==='card'?'资料库卡片不是原件：请补校方的网页或文件。':why==='draft'?'这是你的初稿，不是校方原件：请补校方的网页或文件。':why==='teach'?'这是老师的教材，不是校方原件：请补校方的网页或文件。':'这是你自己写的资料，不是校方原件：请按网址导入校方页面，或上传校方的文件。');
 if(m.data.parse.state!=='parsed')uFail('STATE_CONFLICT','这份资料还在读取；读好以后再补。');
 const text=(await list<ChunkData>(c,KIND.chunk,{parentId:m.id,limit:2000})).sort((a,b)=>a.data.index-b.data.index).map(x=>x.data.text).join('');
 if(text.trim().length<4)uFail('VALIDATION_FAILED','这份资料里没有可读的文字。');
 const src:any=(m.data as any).source??{};const docUrl=src.finalUrl||src.url||null;
 const faculty=await facultyOf(c,j);
 const target={targetYear:j.targetYear,degree:j.degree,category:j.category,lab:faculty?null:await labOf(c,j),
  faculty:faculty?{name:faculty.name,profileUrl:faculty.profileUrl}:null};
 const ev=evidenceFor(k,text,target,docUrl);const stamp=at(c);
 if(ev.status==='checked'&&!matchesJapanEvidenceSource(docUrl,k,await japanEvidenceAuthority(c,j))){
  ev.status='pending';
  ev.reasons.push('source_unconfirmed');
 }
 if(faculty&&k==='accept'){ev.status='pending';ev.reasons.push('faculty_acceptance_manual');}
 const prev=j.checks?.[k]??null;
 const next:JapanCheck={status:ev.status,note:prev?.note??null,evidence:{materialId:m.id,title:m.data.title,url:docUrl,para:ev.para,excerpt:ev.excerpt,matches:ev.matches,reasons:ev.reasons,at:stamp,target:{targetYear:j.targetYear,degree:j.degree,category:j.category}},
  history:[...(prev?.history??[]),{at:stamp,status:ev.status,materialId:m.id,reasons:ev.reasons,note:null}].slice(-20)};
 const have=plan.data.materialIds??[];const materialIds=have.includes(m.id)?have:[...have,m.id];
 await commit(c,{change:[{rec:plan,data:{...plan.data,materialIds,japan:{...j,checks:{...(j.checks??{}),[k]:next}}}}],
  audit:[{action:'japan.check.evidence',kind:KIND.plan,id:plan.id,meta:{key:k,materialId:m.id,status:ev.status,reasons:ev.reasons}}]});
 return checksView(c,(await get<PlanX>(c,KIND.plan,plan.id))!);
}
async function markUnfound(c:Ctx,id:string,key:string,body:unknown){
 const p=parse(z.object({note:z.string().trim().min(2).max(400),baseVersion:z.number().int().positive().optional()}).strict(),body);
 const plan=await planFor(c,id);const j=plan.data.japan!;const k=keyOf(plan.data,key);
 if(p.baseVersion&&p.baseVersion!==plan.version)uFail('VERSION_CONFLICT','任务已经有更新，请刷新后再改。');
 const stamp=at(c);const prev=j.checks?.[k]??null;
 // the item stays 待核: a note never checks anything; an earlier document is kept as it was read, and an item a document
 // had already checked goes back to 待核 only through a new document, not a note
 if(prev?.status==='checked'&&japanEvidenceState(j,k,prev,await japanEvidenceAuthority(c,j)).status==='checked')
  uFail('STATE_CONFLICT','这一项已经按原件核对过；要改，请补一份新的原件。');
 const next:JapanCheck={status:'pending',note:p.note,evidence:prev?.evidence??null,history:[...(prev?.history??[]),{at:stamp,status:'pending' as const,materialId:null,reasons:['not_found_yet'],note:p.note}].slice(-20)};
 await commit(c,{change:[{rec:plan,data:{...plan.data,japan:{...j,checks:{...(j.checks??{}),[k]:next}}}}],audit:[{action:'japan.check.unfound',kind:KIND.plan,id:plan.id,meta:{key:k}}]});
 return checksView(c,(await get<PlanX>(c,KIND.plan,plan.id))!);
}
/** 2026-11-17 (review): the student changes the application target of a started task (a category decided later, another
 *  entry term). Items checked against the old target read 待核 again (checksView); nothing else of the task changes. */
async function setTarget(c:Ctx,id:string,body:unknown){
 const p=parse(z.object({targetYear:s(40),degree:s(40),direction:s(200),category:s(80)}).strict(),body);
 const plan=await planFor(c,id);const j=plan.data.japan!;
 const next={targetYear:p.targetYear.trim(),degree:p.degree.trim(),direction:p.direction.trim(),category:p.category.trim()};
 if(next.targetYear===j.targetYear&&next.degree===j.degree&&next.direction===j.direction&&next.category===j.category)return checksView(c,plan);
 await commit(c,{change:[{rec:plan,data:{...plan.data,japan:{...j,...next}}}],audit:[{action:'japan.target',kind:KIND.plan,id:plan.id,meta:{before:{targetYear:j.targetYear,degree:j.degree,direction:j.direction,category:j.category},after:next}}]});
 return checksView(c,(await get<PlanX>(c,KIND.plan,plan.id))!);
}

/** Save the learner's next check as their own note. It does not change a source or mark a claim checked. */
async function saveManualCheck(c:Ctx,id:string,body:unknown){
 const {baseVersion,...input}=parse(z.object({question:s(500).min(1),source:s(500).default(''),action:s(500).min(1),baseVersion:z.number().int().positive()}).strict(),body);
 const plan=await planFor(c,id);const japan=plan.data.japan!;
 const repeats=(saved:PlanJapan['manualCheck'])=>saved?.question===input.question&&saved.source===input.source&&saved.action===input.action;
 if(repeats(japan.manualCheck))return checksView(c,plan);
 if(baseVersion!==plan.version)uFail('VERSION_CONFLICT','内容已经有新的变化，没有保存这次修改。');
 const manualCheck={...input,at:at(c)};
 try{
  await commit(c,{change:[{rec:plan,data:{...plan.data,japan:{...japan,manualCheck}}}],audit:[{action:'japan.manual_check',kind:KIND.plan,id}]});
 }catch(e){
  if(!(e instanceof UnifiedError&&e.code==='VERSION_CONFLICT'))throw e;
  const current=await planFor(c,id);
  if(repeats(current.data.japan?.manualCheck))return checksView(c,current);
  throw e;
 }
 return checksView(c,(await get<PlanX>(c,KIND.plan,id))!);
}

/** Append one imported original without replacing a stale copy of the learner's material list. */
async function attachSourceReadMaterial(c:Ctx,id:string,body:unknown,op:any){
 const p=parse(z.object({materialId:checkIdS,baseVersion:z.number().int().positive()}).strict(),body);
 const plan=await planFor(c,id);
 if(plan.data.state!=='active')uFail('STATE_CONFLICT','当前状态不允许这项操作。请刷新查看最新状态。');
 const material=await get<MaterialData>(c,KIND.material,p.materialId);
 if(!material)uFail('NOT_FOUND','这份资料不在你的空间里。');
 if(notOriginal(material.data as any,material.id,plan.data.draftFrom?.materialId))uFail('VALIDATION_FAILED','当前状态不允许这项操作。请刷新查看最新状态。');
 const ids=plan.data.materialIds??[],attached=ids.includes(material.id);
 if(!attached&&p.baseVersion!==plan.version)uFail('VERSION_CONFLICT','资料更新了，请先刷新后再确认。');
 if(!attached&&ids.length>=20)uFail('VALIDATION_FAILED','内容不完整或超出范围，没有保存。');
 const response={planId:plan.id,version:plan.version+(attached?0:1),materialId:material.id};
 const r=await commit(c,{...(attached?{}:{change:[{rec:plan,data:{...plan.data,materialIds:[...ids,material.id]}}]}),
  guards:[{sql:'EXISTS(SELECT 1 FROM u_records WHERE owner=? AND kind=? AND id=? AND version=? AND deleted_at IS NULL)',vals:[c.owner,KIND.material,material.id,material.version]}],op,
  audit:[{action:'japan.source_read.material',kind:KIND.plan,id:plan.id,meta:{materialId:material.id,alreadyAttached:attached}}]},()=>response);
 return r.replayed?r.response:response;
}

addRoutes([
 {method:'GET',path:'/guidance/:id/japan/application-guide',handler:(c,r)=>readApplicationGuide(c,r.params.id)},
 {method:'POST',path:'/guidance/:id/japan/application-guide/answers',idempotency:'required',handler:(c,r)=>answerApplicationGuide(c,r.params.id,r.body,r.op)},
 {method:'POST',path:'/guidance/:id/japan/application-guide/actions/:actionId/result',idempotency:'required',handler:(c,r)=>recordApplicationAction(c,r.params.id,r.params.actionId,r.body,r.op)},
 {method:'POST',path:'/guidance/:id/japan/source-read/material',idempotency:'required',handler:(c,r)=>attachSourceReadMaterial(c,r.params.id,r.body,r.op)},
 {method:'GET',path:'/guidance/:id/japan/source-read',handler:async(c,r)=>{const p=await get<PlanX>(c,KIND.plan,r.params.id);if(!p)uFail('NOT_FOUND','这个任务不在你的空间里。');return (await japanSourceRead(c,p,r.query.get('stepId')??undefined)).view;}},
 {method:'GET',path:'/guidance/:id/japan/checks',handler:async(c,r)=>{const p=await get<PlanX>(c,KIND.plan,r.params.id);if(!p)uFail('NOT_FOUND','这个任务不在你的空间里。');return checksView(c,p);}},
 {method:'POST',path:'/guidance/:id/japan/target',handler:(c,r)=>setTarget(c,r.params.id,r.body)},
 {method:'POST',path:'/guidance/:id/japan/manual-check',handler:(c,r)=>saveManualCheck(c,r.params.id,r.body)},
 {method:'POST',path:'/guidance/:id/japan/checks/:key/evidence',handler:(c,r)=>addEvidence(c,r.params.id,r.params.key,r.body)},
 {method:'POST',path:'/guidance/:id/japan/checks/:key/unfound',handler:(c,r)=>markUnfound(c,r.params.id,r.params.key,r.body)},
 {method:'GET',path:'/guide-methods',handler:c=>Promise.resolve(catalogue(c))},
 {method:'GET',path:'/guide-methods/:id',handler:(c,r)=>Promise.resolve(oneMethod(c,r.params.id))},
 {method:'POST',path:'/guidance/with-method',idempotency:'optional',handler:(c,r)=>withMethod(c,r.body,r.op)},
 {method:'POST',path:'/japan/preview',handler:(c,r)=>japanPreview(c,r.body)},
 {method:'POST',path:'/japan/start',idempotency:'required',handler:(c,r)=>japanStart(c,r.body,r.op)},
]);
