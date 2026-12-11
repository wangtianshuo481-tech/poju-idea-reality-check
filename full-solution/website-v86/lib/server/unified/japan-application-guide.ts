// A source-backed guide, not a blank checklist assignment. GET is read-only; every learner choice is an explicit,
// idempotent, version-checked write. Personal preparation never changes official eligibility or finishes the task.
import {z} from 'zod';
import {get,list,commit,sha256,at,recordVersionGuard,type Ctx,type Rec} from './db';
import {KIND,type MaterialData} from '../../unified/domain';
import {parse} from './api';
import {uFail,UnifiedError} from '../../unified/errors';
import type {PlanX,StepX} from '../../unified/guide-logic';
import {contentLanguage} from '../../i18n/core';
import type {GuideLang} from '../../unified/guide-methods';
import {applicationProgramOptions,applicationProgramOption,japanApplicationGuideStepLanguage,type ApplicationGuideState,type ApplicationGoalId,type ApplicationProgramId,type ApplicationOption} from '../../unified/japan-application-guide';
import {japanSourceRead} from './japan-source-read';
import {aiState} from './guide';
import {prepareApplicationResearch,applicationResearchStatus} from './japan-application-research';
const C={
 programPrompt:{zh:'你想先了解哪个研究科？',ja:'まずどの大学院について知りたいですか？',en:'Which graduate school would you like to explore first?'},
 programHelp:{zh:'系统会整理对应的校方资料。还没确定也可以先了解可选方向。',ja:'選んだ大学院の公式資料をシステムが整理します。未定でも選べる分野から始められます。',en:'The system will organize its official sources. You can explore the available fields if you have not decided yet.'},
 goalPrompt:{zh:'你现在最想完成什么？',ja:'今、いちばん進めたいことは何ですか？',en:'What would you most like to work on now?'},
 goalHelp:{zh:'选择一个目标，系统会给出接下来可以直接做的事。',ja:'目標を一つ選ぶと、次にできる具体的な作業を案内します。',en:'Choose a goal and the system will suggest one concrete action at a time.'},
 requirements:{zh:'了解申请条件',ja:'出願条件を知りたい',en:'Understand application requirements'},
 labs:{zh:'寻找研究室或导师',ja:'研究室・教員を探したい',en:'Find a research group or supervisor'},
 materials:{zh:'准备申请材料',ja:'出願書類を準備したい',en:'Prepare application materials'},
 found:{zh:'已找到对应的校方说明；是否满足条件还需结合你的情况判断。',ja:'対象となる大学の説明が見つかりました。条件を満たすかは本人の状況と照らす必要があります。',en:'A matching university explanation was found. Whether you meet it still depends on your circumstances.'},
 pending:{zh:'系统尚未确认目标年度、课程和申请方式对应的正式要求。',ja:'対象年度・課程・選抜区分に合う正式な要件はまだ確認できていません。',en:'The system has not yet confirmed the formal requirements for this intake, course and admission category.'},
 period:{zh:'申请时间',ja:'出願期間',en:'Application period'},eligibility:{zh:'申请资格',ja:'出願資格',en:'Eligibility'},documents:{zh:'需要提交的材料',ja:'提出書類',en:'Required documents'},supervisor:{zh:'导师联系要求',ja:'指導教員への連絡',en:'Supervisor contact'},language:{zh:'语言成绩要求',ja:'語学成績の要件',en:'Language requirements'},exam:{zh:'考试与选拔',ja:'試験・選抜',en:'Exams and selection'},
 recorded:{zh:'已记录你的准备情况；这不代表材料已经提交或招生要求已经满足。',ja:'本人の準備状況を記録しました。書類の提出や出願要件の充足を意味しません。',en:'Your preparation status has been recorded. This does not mean a document was submitted or an admission requirement was met.'},
 retryTitle:{zh:'重新读取这个研究科的官方资料',ja:'この大学院の公式資料を再度読み込む',en:'Retry reading this graduate school’s official sources'},
 retryWhy:{zh:'上一次读取没有完成。系统会重新处理，不需要你抄写网页内容。',ja:'前回の読み込みが完了しませんでした。ページの転記は不要です。',en:'The previous read did not complete. The system will retry; you do not need to transcribe the page.'},
 retryInstruction:{zh:'选择“已完成”后，系统会在后台重新读取；你可以继续准备个人材料。',ja:'「完了」を選ぶとバックグラウンドで再読み込みします。個人の準備は続けられます。',en:'Choose Done to start the background retry. You can continue your personal preparation.'},
 help:{zh:'可以先选择最接近你当前情况的选项。还没有这些材料也没关系，系统会保留待准备状态，不会当作申请失败。',ja:'今の状況に最も近い選択肢を選べます。書類がまだなくても、準備中として残り、不合格とは扱いません。',en:'Choose the option closest to your current situation. Missing materials remain preparation tasks; they do not mean your application has failed.'},
 researchHelp:{zh:'系统读取失败时会显示原因并保留已有结果。稍后可以重试；不会把旧年度资料当作你的目标年度要求。',ja:'読み込みに失敗した場合は理由と既存の結果を残します。後で再試行でき、過年度の資料を対象年度の要件とは扱いません。',en:'If the read fails, the reason and existing results stay available. You can retry later; older guidelines are not treated as requirements for your intake.'},
} as const;
type CopyKey=keyof typeof C;const cp=(key:CopyKey,l:GuideLang)=>C[key][l];
const local=(l:GuideLang,zh:string,ja:string,en:string)=>({zh,ja,en})[l];
export type ApplicationGuideAction={id:string;key:string;title:string;why:string;instructions:string[];kind:'choice'|'research_retry'|'personal_work';options:ApplicationOption[];valueRequired:boolean;allowText?:boolean;textPrompt?:string;previousText?:string;help:string|null};
function errorState():never{return uFail('STATE_CONFLICT','当前状态不允许这项操作。请刷新查看最新状态。');}
async function loadApplicationPlan(c:Ctx,id:string,write=false){
 const p=await get<PlanX>(c,KIND.plan,id);if(!p)uFail('NOT_FOUND','这个任务不在你的空间里。');
 if(!p.data.japan)errorState();
 const steps=await list<StepX>(c,KIND.step,{parentId:id,limit:200});
 if(!steps.some(s=>japanApplicationGuideStepLanguage(p.data,s.data)))errorState();
 if(write&&p.data.state!=='active')errorState();
 return p;
}
const stateOf=(p:Rec<PlanX>):ApplicationGuideState=>p.data.japan!.applicationGuide??{release:1,programId:null,goalId:null,answers:{},actions:{},history:[],startedAt:p.createdAt,updatedAt:p.updatedAt};
const questionFor=(p:Rec<PlanX>,s:ApplicationGuideState,l:GuideLang)=>(!s.programId||s.programId==='other')?{key:'program',prompt:cp('programPrompt',l),help:cp('programHelp',l),options:applicationProgramOptions(p.data.japan!.schoolCode,l,p.data.japan!.degree)}:!s.goalId?{key:'goal',prompt:cp('goalPrompt',l),help:cp('goalHelp',l),options:(['requirements','labs','materials'] as const).map(id=>({id,label:cp(id,l)}))}:null;
const option=(id:string,l:GuideLang,zh:string,ja:string,en:string):ApplicationOption=>({id,label:local(l,zh,ja,en)});
async function actionsFor(c:Ctx,p:Rec<PlanX>,s:ApplicationGuideState,l:GuideLang,research:any):Promise<ApplicationGuideAction[]>{
 const j=p.data.japan!;
 const basis=(await sha256({program:s.programId,goal:s.goalId,target:[j.targetYear,j.degree,j.direction,j.category]})).slice(0,12);
 const make=(key:string,title:string,why:string,instructions:string[],options:ApplicationOption[],kind:ApplicationGuideAction['kind']='choice'):ApplicationGuideAction=>({id:kind==='choice'?`ag-profile-${key}`:`ag-${basis}-${key}`,key,title,why,instructions,options,kind,valueRequired:options.length>0,help:null});
 const knownDirection=j.direction.trim()&&!/^(不确定|还没确定|未定|unsure|unknown|tbd)$/i.test(j.direction.trim());
 const directionOptions:ApplicationOption[]=[...(knownDirection?[{id:'existing-direction',label:local(l,'沿用之前选择的研究方向：','これまでに選んだ研究分野を使う：','Use the research area already chosen: ')+j.direction}]:[]),option('compare-related',l,'想比较相近的研究方向','近い研究分野を比較したい','Compare related research areas'),option('explore-program',l,'先了解这个研究科的研究领域','この大学院の研究分野をまず知りたい','Explore this graduate school’s research areas first'),option('unsure',l,'还没确定','まだ決めていない','Not decided yet')];
 const direction=make('research-direction',local(l,'确认接下来怎样了解研究方向','次に研究分野をどう調べるか確認する','Choose how to explore your research area next'),local(l,'可以沿用你已经选择的方向，也可以先了解或比较所选研究科的研究领域，不需要重新填写。','すでに選んだ分野を使うことも、志望する大学院の分野を先に調べたり比較したりすることもできます。再入力は不要です。','You can use the area you already chose, or first explore and compare the selected school’s fields. You do not need to enter it again.'),[local(l,'选择最符合你当前想法的一项。这个选择用于安排下一步，不代表确定导师或研究题目。','今の考えに近いものを選びます。次の進め方のための選択で、教員や研究題目の決定ではありません。','Choose the option closest to your current preference. This guides the next step without committing you to a supervisor or research topic.')],directionOptions);
 const transcript=make('academic-record',local(l,'确认你目前的成绩单准备情况','現在の成績証明書の準備状況を確認する','Check your current transcript preparation'),local(l,'成绩单来自你自己的学校。先知道手头有什么，系统才能安排后续准备，不必现在填写整张申请表。','成績証明書は在籍・出身校の資料です。手元の状況を把握してから準備を進めます。','Your transcript comes from your own institution. Knowing what you already have helps plan the next preparation step.'),[local(l,'查看你现有的文件或学校办事系统，选择最接近实际情况的一项。现在不要求上传。','手元のファイルや学校の窓口システムを確認し、実際に近い項目を選びます。今すぐのアップロードは不要です。','Check your files or your institution’s student portal and choose the closest status. No upload is required now.')],[option('have',l,'已有学校出具的成绩单','学校発行の成績証明書がある','I have an institution-issued transcript'),option('request',l,'需要向学校申请','学校への発行申請が必要','I need to request one from my institution'),option('unsure',l,'还不清楚在哪里办理','発行窓口がまだ分からない','I do not yet know where to request it')]);
 const language=make('language-record',local(l,'确认你现有的语言成绩或学习记录','現在の語学成績・学習記録を確認する','Check your existing language results or study records'),local(l,'先记录你已经具备的材料。具体考试种类、分数和有效期由校方当年的正式要求决定。','手元の資料を先に確認します。試験の種類・点数・有効期間は対象年度の正式要件によります。','Start with what you already have. The required test, score and validity period depend on the university’s formal guidelines.'),[local(l,'选择当前情况。没有成绩也可以继续，不会被自动判断为不符合申请资格。','現在の状況を選びます。成績がなくても続けられ、出願資格なしとは自動判定しません。','Choose your current status. You can continue without results; the system will not automatically label you ineligible.')],[option('have',l,'已有正式语言成绩','正式な語学試験の成績がある','I have official language test results'),option('preparing',l,'正在准备考试','試験を準備中','I am preparing for a test'),option('none',l,'目前没有语言成绩','現時点では試験成績がない','I do not currently have language test results'),option('unsure',l,'需要先了解有哪些选择','まず選択肢を知りたい','I need to understand the options first')]);
 const experience=make('research-experience',local(l,'确认你可以用来介绍自己的研究或项目经历','自己紹介に使える研究・プロジェクト経験を確認する','Identify experience you can use to introduce yourself'),local(l,'之后联系导师或准备研究说明时，可以从你的真实经历开始，不必编造研究成果。','教員への連絡や研究説明は、本人の実際の経験から始められます。','A future supervisor email or research statement can start from your actual experience.'),[local(l,'选出最符合你当前情况的一项。具体内容可以在下一次整理时再补充。','現在の状況に最も合う項目を選びます。具体的な内容は後で整理できます。','Choose the closest description. You can organize the details later.')],[option('research',l,'做过研究或毕业论文','研究・卒業論文の経験がある','I have research or thesis experience'),option('project',l,'做过课程、实验或工作项目','授業・実験・仕事のプロジェクト経験がある','I have course, laboratory or work-project experience'),option('starting',l,'还没有，想从基础准备','まだなく、基礎から準備したい','I am starting from the basics'),option('later',l,'暂时不填写','今は回答しない','I prefer to answer later')]);
 const study=make('current-study',local(l,'确认你目前处于哪个学习阶段','現在の学習段階を確認する','Confirm your current stage of study'),local(l,'这里问的是你现在的学习情况，不是想申请的学位。之后的准备会据此调整。','志望課程ではなく、現在の在学・修了状況です。その状況に合わせて準備を進めます。','This is your current study situation, rather than the degree you want to apply for. Preparation will use this context.'),[local(l,'选择最接近你目前情况的一项。还没确定时可以先保留。','現在の状況に最も近い項目を選びます。分からない場合は未定を選べます。','Choose the closest description of your situation. You can leave it undecided if needed.')],[option('bachelor-studying',l,'本科在读','学部在学中','Currently studying for a bachelor’s degree'),option('bachelor-graduate',l,'已本科毕业','学部卒業済み','Completed a bachelor’s degree'),option('master-studying',l,'硕士在读','修士課程在学中','Currently studying for a master’s degree'),option('master-graduate',l,'已硕士毕业','修士課程修了済み','Completed a master’s degree'),option('doctoral',l,'博士在读或已毕业','博士課程在学中・修了済み','Doctoral student or graduate'),option('other',l,'其他学习阶段','その他','Another stage of study'),option('unsure',l,'暂时不填写','今は回答しない','I prefer to answer later')]);
 const ordered=s.goalId==='labs'?[direction,experience,transcript,language]:s.goalId==='materials'?[transcript,language,experience,direction]:[transcript,direction,language,experience];
 ordered.unshift(study);
 const workPrefix=`ag-${basis}-personal-work-`;
 const priorWork=Object.entries(s.actions).filter(([id,x])=>id.startsWith(workPrefix)&&x.outcome==='done').sort((a,b)=>a[1].at.localeCompare(b[1].at));
 const personalMaterials=(await list<MaterialData>(c,KIND.material,{limit:2000})).filter(m=>!(m.data as any).refKey&&(m.data as any).origin!=='teach'&&(m.data.license==='own_work'&&!m.data.source&&m.data.hash&&m.data.parse.state!=='awaiting_upload'));
 const closedWork=Object.entries(s.actions).filter(([id,x])=>id.startsWith(workPrefix)&&['done','later'].includes(x.outcome));
 const workRound=Math.max(0,...closedWork.map(([id])=>Number(id.split('-').at(-1))||0))+1;
 const work=make(`personal-work-${workRound}`,closedWork.length?local(l,'继续完善你的个人材料','自分の資料をさらに整える','Continue improving your personal material'):local(l,'整理一份能展示你本人经历的材料','自分の経験を示す資料を一つ用意する','Prepare one piece of work that shows your own experience'),local(l,'申请材料应当来自你的真实经历。系统负责整理校方要求，你只需要提供自己的内容。','出願書類には本人の実際の経験を使います。大学の要件はシステムが整理し、本人の内容だけを用意します。','Application material should reflect your actual experience. The system organizes university requirements; you supply your own work.'),[local(l,'可以选择或上传自己的简历、研究草稿或成绩单；也可以先用两三句话写一段真实的学习、实验或项目经历，以及你想进一步了解的研究方向。','自分の履歴書・研究の下書き・成績証明書を選択またはアップロードできます。または、学習・実験・プロジェクトの実際の経験と、さらに知りたい研究分野を2～3文で書いて始められます。','Choose or upload your CV, research draft or transcript. Alternatively, start with two or three sentences about a real study, laboratory or project experience and the research area you want to explore.')],personalMaterials.map(m=>({id:m.id,label:m.data.title})),'personal_work');
 work.allowText=true;work.valueRequired=true;work.textPrompt=local(l,'写一段你自己的经历或研究兴趣（可代替上传文件）','自分の経験・研究への関心を書く（ファイルの代わりに使えます）','Write about your own experience or research interest (instead of uploading a file)');work.previousText=priorWork.at(-1)?.[1].personalText;ordered.push(work);
 if(research?.state==='failed'){const retry=make('research-retry',cp('retryTitle',l),cp('retryWhy',l),[cp('retryInstruction',l)],[],'research_retry');retry.id+='-'+String(research.jobId??research.id).slice(0,12);ordered.unshift(retry);}
 return ordered;
}
export async function applicationGuideView(c:Ctx,plan:Rec<PlanX>,researchOverride?:any){
 const j=plan.data.japan!,l=contentLanguage(c.lang),state=stateOf(plan),question=questionFor(plan,state,l);
 const research=researchOverride===undefined?await applicationResearchStatus(c,plan):researchOverride;
 const actions=question?[]:await actionsFor(c,plan,state,l,research);
 const completed=(a:ApplicationGuideAction)=>a.kind!=='personal_work'&&['done','later'].includes(state.actions[a.id]?.outcome??'');
 const next=actions.find(a=>!completed(a))??null;
 const offeredAction=next?{...next,help:state.actions[next.id]?.outcome==='need_help'?cp(next.kind==='research_retry'?'researchHelp':'help',l):null}:null;
 const previousWorkClosed=next?.kind==='personal_work'&&Object.entries(state.actions).some(([id,x])=>id.startsWith(next.id.replace(/\d+$/,''))&&['done','later'].includes(x.outcome));
 const nextPersonalAction=previousWorkClosed&&!state.actions[next!.id]?offeredAction:null;
 const currentAction=nextPersonalAction?null:offeredAction;
 const lastClosed=nextPersonalAction?Object.entries(state.actions).filter(([id,x])=>id.startsWith(nextPersonalAction.id.replace(/\d+$/,''))&&['done','later'].includes(x.outcome)).sort((a,b)=>Number(a[0].split('-').at(-1))-Number(b[0].split('-').at(-1))).at(-1)?.[1]:null;
 const reviewMessage=lastClosed?lastClosed.outcome==='later'?local(l,'已暂时跳过。你可以稍后继续完善自己的材料。','今回はスキップしました。自分の資料は後から整えられます。','Skipped for now. You can return to your personal material later.'):local(l,'已保存你的材料。需要时可以继续完善。','自分の資料を保存しました。必要なときに編集を続けられます。','Your personal material is saved. You can continue editing when needed.'):null;
 let source:any;try{source=(await japanSourceRead(c,plan)).view;}catch(e){if(!(e instanceof UnifiedError&&e.code==='VALIDATION_FAILED'))throw e;source={sources:[],identity:j.refs.map(r=>({kind:r.kind,id:r.id,rev:r.rev,title:r.title})),target:{targetYear:j.targetYear,degree:j.degree,direction:j.direction,category:j.category}};}
 const selectedProgram=state.programId?applicationProgramOption(j.schoolCode,state.programId,l,j.degree):null;
 if(selectedProgram?.url){const selectedSource={title:selectedProgram.label,url:selectedProgram.url,role:'admissions',checkedOn:selectedProgram.checkedOn??null,scope:selectedProgram.scope??null,origin:'platform_update',selectedProgram:true,programId:selectedProgram.id,sourceUrl:selectedProgram.sourceUrl??null};source.sources=[selectedSource,...source.sources.filter((s:any)=>s.url!==selectedProgram.url)];}
 const personalAnswers=actions.filter(a=>a.kind==='choice'&&state.actions[a.id]?.value).map(a=>{const v=state.actions[a.id];return{key:a.key,question:a.title,label:a.title,optionId:v.value!,valueLabel:a.options.find(o=>o.id===v.value)?.label??(a.key==='research-direction'?({materials:local(l,'材料科学','材料科学','Materials science'),physics:local(l,'物理学','物理学','Physics'),chemistry:local(l,'化学','化学','Chemistry'),other:local(l,'其他方向','その他の分野','Another area')} as Record<string,string>)[v.value!]??v.value!:v.value!),status:v.outcome};});
 const ownWorks=Object.entries(state.actions).filter(([id,x])=>id.includes('-personal-work-')&&x.outcome==='done').sort((a,b)=>a[1].at.localeCompare(b[1].at));
 const latestWork=ownWorks.at(-1)?.[1],latestMaterial=latestWork?.value?await get<MaterialData>(c,KIND.material,latestWork.value):null;
 const learnerProfile={program:{id:state.programId,label:state.programId?applicationProgramOption(j.schoolCode,state.programId,l,j.degree)?.label??null:null},goal:{id:state.goalId,label:state.goalId?cp(state.goalId,l):null},personalAnswers,latestOwnDraft:latestWork?{text:latestWork.personalText??null,materialTitle:latestMaterial?.data.title??null}:null,learnerContext:plan.data.learnerContext??null};
 const requirements=(['period','eligibility','documents','supervisor','language','exam'] as const).map(key=>{const found=research?.requirements?.find((x:any)=>x.key===key&&x.status==='found');return{key,label:cp(key,l),status:found?'checked':'pending',detail:found?cp('found',l):cp('pending',l),sourceUrl:found?.url??null,quote:found?.quote??null};});
 const personal=actions.filter(a=>a.kind!=='research_retry').map(a=>({key:a.id,label:a.title,status:state.actions[a.id]?.outcome==='done'?'personal_done':'pending',detail:state.actions[a.id]?.outcome==='done'?cp('recorded',l):state.actions[a.id]?.outcome==='later'?local(l,'已暂缓，可以之后继续。','後回しにしました。後から続けられます。','Deferred; you can return to it later.'):local(l,'按上方引导完成即可，不需要编写核对表。','上の案内に沿って進めます。準備リストの作成は不要です。','Follow the action above; you do not need to write a checklist.'),sourceUrl:null,quote:null}));
 return{planId:plan.id,version:plan.version,stage:question?(question.key==='program'?'choose_program':'choose_goal'):currentAction?.kind==='personal_work'&&Object.keys(state.actions).some(id=>id.includes('-personal-work-')&&state.actions[id].outcome==='done')?'review':currentAction?'act':'review',question,currentAction,nextPersonalAction,reviewMessage,checklist:[...requirements,...personal],research,
  progress:{done:actions.filter(a=>a.kind==='choice'&&state.actions[a.id]?.outcome==='done').length,total:actions.filter(a=>a.kind==='choice').length,deferred:actions.filter(a=>a.kind==='choice'&&state.actions[a.id]?.outcome==='later').length,workVersions:ownWorks.length},
  learnerProfile,personalWork:Object.entries(state.actions).filter(([id,x])=>id.includes('-personal-work-')&&x.outcome==='done').map(([id,x])=>({id,...x})),sourceDetails:{sources:source.sources,identity:source.identity,target:source.target},ai:await aiState(c)};
}
export async function readApplicationGuide(c:Ctx,id:string){return applicationGuideView(c,await loadApplicationPlan(c,id));}
const answerInput=z.object({baseVersion:z.number().int().positive(),questionKey:z.enum(['program','goal']),optionId:z.string().max(60)}).strict();
export async function answerApplicationGuide(c:Ctx,id:string,body:unknown,op:any){
 const p=parse(answerInput,body),plan=await loadApplicationPlan(c,id,true),l=contentLanguage(c.lang),state=stateOf(plan);
 if(p.baseVersion!==plan.version)uFail('VERSION_CONFLICT','资料更新了，请先刷新后再确认。');
 const question=questionFor(plan,state,l);if(!question||question.key!==p.questionKey||!question.options.some(x=>x.id===p.optionId))errorState();
 const stamp=at(c),next:ApplicationGuideState={...state,programId:p.questionKey==='program'?p.optionId as ApplicationProgramId:state.programId,goalId:p.questionKey==='goal'?p.optionId as ApplicationGoalId:state.goalId,
  answers:{...state.answers,[p.questionKey]:{optionId:p.optionId,at:stamp}},history:[...(state.history??[]),{kind:'answer',key:p.questionKey,value:p.optionId,at:stamp}].slice(-80) as ApplicationGuideState['history'],updatedAt:stamp};
 const nextPlan={...plan.data,japan:{...plan.data.japan!,applicationGuide:next}};
 const research=p.questionKey==='program'?await prepareApplicationResearch(c,{...plan,data:nextPlan},p.optionId):null;
 const response=await applicationGuideView(c,{...plan,version:plan.version+1,data:nextPlan},research?.view);
 const saved=await commit(c,{change:[{rec:plan,data:nextPlan},...(research?.change??[])],create:research?.create??[],extra:research?.extra??[],op,audit:[{action:'japan.application_guide.answer',kind:KIND.plan,id:plan.id,meta:{questionKey:p.questionKey,optionId:p.optionId}}]},()=>response);
 return saved.replayed?saved.response:response;
}
const resultInput=z.object({baseVersion:z.number().int().positive(),outcome:z.enum(['done','need_help','later']),value:z.string().trim().max(100).optional(),personalText:z.string().max(2000).optional()}).strict();
export async function recordApplicationAction(c:Ctx,id:string,actionId:string,body:unknown,op:any){
 const p=parse(resultInput,body),plan=await loadApplicationPlan(c,id,true),state=stateOf(plan),l=contentLanguage(c.lang);
 if(p.baseVersion!==plan.version)uFail('VERSION_CONFLICT','资料更新了，请先刷新后再确认。');
 if(questionFor(plan,state,l))errorState();
 const researchView=await applicationResearchStatus(c,plan),actions=await actionsFor(c,plan,state,l,researchView);
 const action=actions.find(a=>a.kind==='personal_work'||!['done','later'].includes(state.actions[a.id]?.outcome??''));if(!action||action.id!==actionId)return errorState();
 let workMaterial:Rec<MaterialData>|null=null;
 if(action.kind==='personal_work'&&p.outcome==='done'&&p.value){workMaterial=await get<MaterialData>(c,KIND.material,p.value);if(!workMaterial||(workMaterial.data as any).refKey||(workMaterial.data as any).origin==='teach'||!(workMaterial.data.license==='own_work'&&!workMaterial.data.source&&workMaterial.data.hash&&workMaterial.data.parse.state!=='awaiting_upload'))uFail('VALIDATION_FAILED','内容不完整或超出范围，没有保存。');}
 if(action.kind==='personal_work'&&p.outcome==='done'&&!workMaterial&&!(p.personalText?.trim()))uFail('VALIDATION_FAILED','内容不完整或超出范围，没有保存。');
 if(action.kind!=='personal_work'&&p.personalText)uFail('VALIDATION_FAILED','内容不完整或超出范围，没有保存。');
 if(action.kind!=='personal_work'&&p.outcome==='done'&&action.valueRequired&&!action.options.some(x=>x.id===p.value))uFail('VALIDATION_FAILED','内容不完整或超出范围，没有保存。');
 if(action.kind!=='personal_work'&&p.value&&!action.options.some(x=>x.id===p.value))uFail('VALIDATION_FAILED','内容不完整或超出范围，没有保存。');
 const stamp=at(c),next:ApplicationGuideState={...state,actions:{...state.actions,[action.id]:{outcome:p.outcome,...(p.value?{value:p.value}:{}),...(p.personalText?{personalText:p.personalText}:{}),at:stamp}},history:[...(state.history??[]),{kind:'action',key:action.id,value:p.outcome+(p.value?':'+p.value:''),at:stamp}].slice(-80) as ApplicationGuideState['history'],updatedAt:stamp};
 const existingMaterials=plan.data.materialIds??[];if(p.outcome==='done'&&workMaterial&&!existingMaterials.includes(workMaterial.id)&&existingMaterials.length>=20)uFail('VALIDATION_FAILED','内容不完整或超出范围，没有保存。');
 const nextPlan={...plan.data,...(p.outcome==='done'&&workMaterial?{materialIds:existingMaterials.includes(workMaterial.id)?existingMaterials:[...existingMaterials,workMaterial.id]}:{}),japan:{...plan.data.japan!,applicationGuide:next}};
 const research=action.kind==='research_retry'&&p.outcome==='done'&&state.programId?await prepareApplicationResearch(c,{...plan,data:nextPlan},state.programId):null;
 const response=await applicationGuideView(c,{...plan,version:plan.version+1,data:nextPlan},research?.view);
 const saved=await commit(c,{change:[{rec:plan,data:nextPlan},...(research?.change??[])],create:research?.create??[],extra:research?.extra??[],op,...(workMaterial?{guards:[recordVersionGuard(c.owner,workMaterial.kind,workMaterial.id,workMaterial.version)]}:{}),audit:[{action:'japan.application_guide.action',kind:KIND.plan,id:plan.id,meta:{actionId:action.id,outcome:p.outcome}}]},()=>response);
 return saved.replayed?saved.response:response;
}
