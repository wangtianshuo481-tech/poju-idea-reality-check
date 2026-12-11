// 2026-11-11 English and Japanese interface: every AI step still works when the page is not Chinese.
// (1) Through the real HTTP route, header x-poju-lang en/ja adds AI_LANGUAGE_RULE to the request the caller receives;
//     zh or no header does not, and the Chinese request is unchanged ("用简体中文" stays in the product rules).
// (2) English (and Japanese) answers of realistic length are accepted and saved in full: decision frame / routes / next /
//     receipt, coaching plan / grading, teaching draft / simulation, a task reply with quotes of Chinese and English
//     material, situation-and-paths analysis, a deliverable and a wording-only revision, a long report plan and section,
//     an island chat reply (and a backup holding it restores), a private method candidate, a public search summary.
//     The same oversized text written for a Chinese page is still cut or refused exactly as before.
// (3) A known error comes back in English with header en (when the catalog has it).
// Isolated SQLite + synthetic caller only. No real model, no network.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createIslandHost} from '../island-test-host.mjs';

let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
const op=x=>({generation:1,operationId:crypto.randomUUID(),...x}),sha=t=>createHash('sha256').update(t).digest('hex');
const reply=obj=>({status:'completed',usage:{input_tokens:40,output_tokens:60,total_tokens:100},output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(obj)}]}]});
// Synthetic prose of a realistic length (labelled sentences, not real advice).
const EN=['Keep the current job while preparing the portfolio in the evenings','The savings cover about six months of expenses, so a full gap year is risky',
 'Ask the programme office whether the part-time track still has places this year','Build two small case studies before choosing which programme to apply to',
 'Spend twelve hours a week at most, and keep Sunday free for the family','Write down what would change the choice before deciding anything',
 'Compare the cost of each path with what it gives up, not only with what it promises','Check every date against the official notice, not a reposted summary'];
const JA=['今の仕事を続けながら、夜にポートフォリオを準備します','貯金は約半年分の生活費なので、一年まるごと休むのはリスクがあります',
 '今年も社会人コースに枠があるか、事務局に確認しましょう','応募先を決める前に、小さな事例を二つ作ってみます','判断が変わる条件を先に書き出しておきます'];
const prose=(n,tag='x',lang='en')=>{const list=lang==='ja'?JA:EN,end=lang==='ja'?'。':'.';let s='',i=0;while(s.length<n){s+=(s&&lang!=='ja'?' ':'')+list[i%list.length]+(lang==='ja'?`（${tag}${i}）`:` (${tag}${i})`)+end;i++;}return s;};

let script={};const bodies=[];
const h=await createIslandHost({owner:'b33-ai-language',caller:async body=>{const name=body.text?.format?.name??'none';bodies.push({name,body});
 const user=body.input.find(m=>m.role==='user');const ctx=user?JSON.parse(user.content):{};const f=script[name];if(!f)throw new Error('unexpected call '+name);return reply(f(ctx,body));}});
const core=await import(pathToFileURL(join(h.dir,'i18n-core.mjs')).href),{CATALOG}=await import(pathToFileURL(join(h.dir,'i18n-catalog.mjs')).href);
const model=await import(pathToFileURL(join(h.dir,'model.mjs')).href),rr=await import(pathToFileURL(join(h.dir,'reply-reliability.mjs')).href);
const navTypes=await import(pathToFileURL(join(h.dir,'task-navigator-types.mjs')).href),nav=await import(pathToFileURL(join(h.dir,'task-navigator.mjs')).href);
const RULE=core.AI_LANGUAGE_RULE;
const req=async(method,path,body,lang,status=200)=>{const r=await h.http(method,path,body,lang?{headers:{'x-poju-lang':lang}}:{}),v=await r.json();eq(r.status,status,method+' '+path+' '+JSON.stringify(v.error));return v;};
const hasRule=(body,lang)=>body.input.some(m=>m.role==='system'&&m.content===RULE[lang]);
const anyRule=body=>body.input.some(m=>m.role==='system'&&(m.content===RULE.en||m.content===RULE.ja));
const lastBody=name=>[...bodies].reverse().find(b=>b.name===name)?.body;
// A cut ends where a word ended in the original: the kept text is a prefix followed there by a space.
const endsAtWord=(full,cut)=>{const kept=cut.slice(0,-1);return cut.endsWith('…')&&full.startsWith(kept)&&/^\s/.test(full.slice(kept.length));};

try{
 // ===== 0. helpers: Chinese cuts exactly as before; English ends at a word boundary =====
 const long=prose(500,'c');
 eq(model.clipAi(long,120),long.slice(0,120),'Chinese (no language): clipAi is exactly slice');
 eq(model.clipAi(long,120,'zh'),long.slice(0,120),'zh: clipAi is exactly slice');
 const cut=model.clipAi(long,120,'en');ok(cut.length<=120&&cut.endsWith('…'),'English cut stays within the limit and is marked');
 ok(endsAtWord(long,cut),'English cut keeps whole words');eq(model.clipAi('short text',120,'en'),'short text','text within the limit is unchanged');
 eq([model.aiLength(1200),model.aiLength(1200,'zh'),model.aiLength(1200,'en'),model.aiLength(1200,'ja')],[1200,1200,3600,1800],'limit scale per language');

 // ===== 1. the language rule reaches the model only for en/ja (real route) =====
 const situation='我在考虑两年内转去做用户研究。现在月薪一万二，存款只够半年。不知道要不要辞职读研。';
 const enSource='I don’t want to relocate before 2027. The part-time track has 20 places a year.';
 let d=(await req('POST','/decisions',op({situation,sources:[{title:'Programme notice',text:enSource,kind:'paste'}]}))).decision;
 const elementsEn=[
  {kind:'goal',text:prose(170,'g'),evidence:[{sourceId:'situation',quote:'两年内转去做用户研究'}]},
  {kind:'constraint',text:'Does not want to relocate before 2027, which rules out programmes that require moving in the first year of study.',evidence:[{sourceId:'SRC',quote:"I don't want to relocate before 2027"}]},
  {kind:'fact',text:'Savings cover about six months of living costs.',evidence:[{sourceId:'situation',quote:'存款只够半年'}]},
  {kind:'unknown',text:'Is there still a place on the part-time track this year?',evidence:[]}];
 script.decision_frame_v1=ctx=>({title:'Quit to study, or keep working while studying?',elements:elementsEn.map(e=>({...e,evidence:e.evidence.map(v=>({...v,sourceId:v.sourceId==='SRC'?ctx.sources[0].id:v.sourceId}))})),limits:{cashNow:60000,weeklyHours:12,deadlineWeek:null,horizonWeeks:26}});
 for(const lang of [undefined,'zh']){const before=bodies.length;await req('POST',`/decisions/${d.id}/frame`,op({baseVersion:d.version}),lang).then(v=>{d=v.decision;});
  const b=bodies.slice(before).find(x=>x.name==='decision_frame_v1').body;ok(!anyRule(b),'no language rule with '+(lang??'no header'));ok(b.input[0].content.includes('用简体中文'),'the Chinese request still asks for Simplified Chinese ('+(lang??'none')+')');}
 const ownTitle=d.title;
 d=(await req('POST',`/decisions/${d.id}/frame`,op({baseVersion:d.version}),'en')).decision;
 let b=lastBody('decision_frame_v1');ok(hasRule(b,'en'),'header en: AI_LANGUAGE_RULE.en is in the request');ok(!b.input[0].content.includes('用简体中文'),'header en: the "write Simplified Chinese" sentence is left out');
 eq(b.input[1].role,'system','the rule comes right after the task instructions, before the data');
 d=(await req('POST',`/decisions/${d.id}/frame`,op({baseVersion:d.version}),'ja')).decision;b=lastBody('decision_frame_v1');ok(hasRule(b,'ja')&&!hasRule(b,'en'),'header ja: AI_LANGUAGE_RULE.ja is in the request');
 eq(d.title,ownTitle,'the title is not replaced once elements exist');
 const goal=d.elements.find(e=>e.kind==='goal'&&e.text.startsWith('Keep'));ok(goal&&goal.text.length>=170&&goal.text.length<=300,'an English element of realistic length is saved whole');
 eq(goal.status,'stated','an English element quoting the Chinese situation verbatim counts as the owner\'s words');
 const reloc=d.elements.find(e=>e.text.startsWith('Does not want to relocate'));eq(reloc.evidence.length,1,'an English quote with a straight apostrophe still matches the source\'s curly one');

 // ===== 2a. decision routes / next / receipt in English =====
 const live=d.elements.filter(e=>e.status!=='rejected'),gid=goal.id,unk=d.elements.find(e=>e.kind==='unknown').id,cons=reloc.id;
 const nameA='Keep the job and study part-time over two years',nameB='Quit now and take the one-year full-time programme';
 const thesis=prose(900,'t'),detail=prose(1400,'d'),exit=prose(500,'x'),gives=prose(600,'u');
 script.decision_routes_v1=()=>({actions:[
   {key:'a1',title:'Apply to the part-time track and confirm a place before the spring deadline',detail,startWeek:0,weeks:6,hoursPerWeek:6,exclusive:null,money:[{week:0,amount:-300,label:'Application fee for the part-time track'}],preconditions:[unk],dependsOn:[],exitSignal:exit},
   {key:'a2',title:'Study part-time while keeping the current job',detail:prose(700,'d2'),startWeek:6,weeks:40,hoursPerWeek:10,exclusive:null,money:[],preconditions:[gid],dependsOn:['a1'],exitSignal:'Stop if the weekly load goes above twelve hours for a month.'},
   {key:'a3',title:'Quit and study full-time',detail:prose(400,'d3'),startWeek:2,weeks:50,hoursPerWeek:40,exclusive:'fulltime',money:[{week:0,amount:-20000,label:'Tuition'}],preconditions:[cons],dependsOn:[],exitSignal:'Stop if no internship by the end of the first term.'}],
  routes:[{name:nameA,thesis,actionKeys:['a1','a2'],givesUp:gives,dependsOn:[unk]},{name:nameB,thesis:prose(500,'t2'),actionKeys:['a3'],givesUp:'Income for a year.',dependsOn:[gid]}],
  flips:[{elementId:unk,ifText:prose(400,'f'),favors:0,over:1,why:prose(400,'w')}]});
 d=(await req('POST',`/decisions/${d.id}/routes`,op({baseVersion:d.version}),'en')).decision;
 eq(d.routes.map(r=>r.name),[nameA,nameB],'English route names longer than the Chinese 40-character cut are kept whole');
 eq(d.routes[0].thesis,thesis,'a long English thesis is kept whole');eq(d.routes[0].givesUp,gives,'givesUp kept whole');
 eq(d.actions.find(a=>a.title.startsWith('Apply')).detail,detail,'a long English action detail is kept whole');
 eq(d.actions.find(a=>a.title.startsWith('Apply')).exitSignal,exit,'exit signal kept whole');
 eq(d.flips.length,1,'the flip condition is kept');ok(d.flips[0].ifText.length>=400,'flip text kept whole');
 // the same oversized names for a Chinese page are cut exactly as before
 const zhDecision=(await req('POST','/decisions',op({situation:'合成：同一件事，中文页面。'}))).decision;let z=zhDecision;
 script.decision_frame_v1=()=>({title:'合成',elements:[{kind:'goal',text:'合成目标',evidence:[]},{kind:'unknown',text:'合成未知？',evidence:[]}],limits:{cashNow:null,weeklyHours:null,deadlineWeek:null,horizonWeeks:26}});
 z=(await req('POST',`/decisions/${z.id}/frame`,op({baseVersion:z.version}))).decision;
 const zg=z.elements.find(e=>e.kind==='goal').id,zu=z.elements.find(e=>e.kind==='unknown').id;
 script.decision_routes_v1=()=>({actions:[{key:'a1',title:'行动一',detail:'很长'.repeat(400),startWeek:0,weeks:2,hoursPerWeek:2,exclusive:null,money:[],preconditions:[zg],dependsOn:[],exitSignal:''},{key:'a2',title:'行动二',detail:'',startWeek:0,weeks:2,hoursPerWeek:2,exclusive:null,money:[],preconditions:[zu],dependsOn:[],exitSignal:''}],
  routes:[{name:'很长的路线名'.repeat(10),thesis:'押注'.repeat(300),actionKeys:['a1'],givesUp:'',dependsOn:[]},{name:'第二条',thesis:'另一条',actionKeys:['a2'],givesUp:'',dependsOn:[]}],flips:[]});
 z=(await req('POST',`/decisions/${z.id}/routes`,op({baseVersion:z.version}))).decision;
 eq([z.routes[0].name.length,z.routes[0].thesis.length,z.actions[0].detail.length],[40,400,600],'Chinese page: the same cuts as before (40 / 400 / 600)');
 d=(await req('POST',`/decisions/${d.id}/choose`,op({baseVersion:d.version,routeId:d.routes[0].id}))).decision;
 const nextText=prose(2200,'n');
 script.decision_next_v1=ctx=>({actionId:ctx.actions[0].id,title:'Email to the programme office about part-time places',text:nextText});
 d=(await req('POST',`/decisions/${d.id}/next`,op({baseVersion:d.version}),'en')).decision;
 eq(d.nextStep.aiText,nextText,'an English next step (about 2200 characters) is saved whole');eq(d.nextStep.title,'Email to the programme office about part-time places','English next-step title kept');
 // the marker the instructions ask for literally comes in the page language (the live run copied 【待确认：……】 otherwise)
 {const sys=lastBody('decision_next_v1').input.filter(m=>m.role==='system').map(m=>typeof m.content==='string'?m.content:JSON.stringify(m.content)).join('\n');
  ok(sys.includes('[To confirm: …]')&&!sys.includes('【待确认：……】'),'English page: the first-step instruction asks for [To confirm: …], not 【待确认：……】');
  const user=lastBody('decision_next_v1').input.filter(m=>m.role!=='system').map(m=>typeof m.content==='string'?m.content:JSON.stringify(m.content)).join('\n');
  ok(!user.includes('[To confirm'),'only system instructions are changed, never the owner\'s data');}
 const note=prose(450,'r');
 script.decision_receipt_v1=ctx=>({changes:[{op:'answer',elementId:ctx.elements.find(e=>e.kind==='unknown').id,kind:null,text:'Yes: the office confirmed two part-time places are still open this year.'}],note});
 d=(await req('POST',`/decisions/${d.id}/receipts`,op({baseVersion:d.version,text:'The office replied: two part-time places are still open.'}),'en')).decision;
 const rec=d.receipts.at(-1);eq(rec.status,'proposed','an English receipt is read');eq(rec.note,note,'a longer English receipt note is kept whole');eq(rec.proposal.length,1,'the English proposal is kept');

 // ===== 2b. coaching plan and grading in English =====
 const stepEn=(n,src)=>({title:'Step '+n+': write the opening of your self-introduction for a new team',task:prose(1500,'k'+n),product:prose(400,'p'+n),
  criteria:[{text:'Names who the listener is and why this introduction matters to them, in one or two concrete sentences that a reader can check.'},{text:prose(250,'c'+n)}],
  example:prose(4000,'e'+n),hints:[prose(300,'h1'),prose(1200,'h2'),prose(3000,'h3')],branches:[{when:prose(300,'b'),say:prose(1000,'s')}],sourceRefs:src?[{sourceId:src,quote:'I led a team of ten'}]:[]});
 let g=(await req('POST','/coachings',op({mode:'learn',level:'some',goal:'Write a clear self-introduction',sources:[{title:'My notes',text:'I led a team of ten for three years. I want to move into research.',kind:'paste'}]}))).coaching;
 const summaryEn=prose(1200,'m');
 script.coach_plan_v1=ctx=>({goal:'Write a clear self-introduction',start:{summary:summaryEn,basis:ctx.sources[0]?[{sourceId:ctx.sources[0].id,quote:'I led a team of ten for three years'}]:[],assumptions:[prose(400,'a')]},
  steps:[stepEn(1,ctx.sources[0]?.id),stepEn(2)],transfer:{task:prose(1500,'tr'),criteria:[{text:'The opening works for a different audience as well.'}]},retention:{task:prose(800,'rt'),criteria:[{text:'Written again without looking at the steps.'}]}});
 g=(await req('POST',`/coachings/${g.id}/plan`,op({baseVersion:g.version}),'en')).coaching;
 eq(g.steps.length,2,'English steps saved');const s0=g.steps[0],src=stepEn(1);
 eq([s0.task.length,s0.example.length,s0.hints[2].length,s0.criteria[1].text.length,s0.branches[0].say.length],[src.task.length,src.example.length,src.hints[2].length,src.criteria[1].text.length,src.branches[0].say.length],'English task, worked example, full demonstration, criterion and branch are kept whole');
 eq(g.start.summary,summaryEn,'English starting point kept whole');eq(g.start.basis.length,1,'an English verbatim quote of the material is kept');eq(s0.sourceRefs.length,1,'a step quote of English material is kept');
 const feedbackEn=prose(3000,'fb');
 script.coach_grade_v1=ctx=>({results:ctx.criteria.map(c=>({criterionId:c.id,met:true,note:prose(600,'n'),cite:c.text})),feedback:feedbackEn,branchId:null});
 g=(await req('POST',`/coachings/${g.id}/attempts`,op({baseVersion:g.version,target:'step',stepId:s0.id,text:'My listener is the new research team; I explain why my project experience helps them.'}),'en')).coaching;
 let att=g.attempts.at(-1);eq(att.verdict,'pass','an English grading is counted');eq(att.feedback,feedbackEn,'long English feedback is kept whole');
 ok(att.results.every(r=>r.note.length>=600),'English notes are kept whole');eq(att.results[0].cite,s0.criteria[0].text,'an English cite of the criterion stays verbatim');
 // Chinese page: the same oversized plan is cut as before
 let gz=(await req('POST','/coachings',op({mode:'learn',level:'some',goal:'合成目标'}))).coaching;gz=(await req('POST',`/coachings/${gz.id}/plan`,op({baseVersion:gz.version}))).coaching;
 eq([gz.steps[0].example.length,gz.steps[0].hints[2].length,gz.steps[0].task.length],[2000,1500,1200],'Chinese page: example/demonstration/task cut at 2000/1500/1200 as before');

 // ===== 2c. teaching draft and simulation in English =====
 let mth=(await req('POST','/teach/methods',op({title:'Interview review method',sources:[{title:'My review notes',text:'I led a team of ten for three years. After each interview I write down one thing to change.',kind:'paste'}]}))).method;
 script.teach_draft_v1=ctx=>({title:'Interview review',learners:prose(250,'l'),outcome:prose(250,'o'),prerequisites:['Has done at least one interview recently, and kept some notes about it.'],steps:[stepEn(1,ctx.authorMaterials[0].id),stepEn(2)],transfer:{task:prose(1500,'tt'),criteria:[{text:'Finds one change for another interview.'}]},limits:['Not for group interviews where several candidates answer together.']});
 mth=(await req('POST',`/teach/methods/${mth.id}/draft`,op({baseVersion:mth.version,replace:false}),'en')).method;
 eq(mth.content.steps.length,2,'English teaching draft saved');eq(mth.content.steps[0].example.length,stepEn(1).example.length,'an English worked example in a teaching draft is kept whole');
 eq(mth.content.learners,prose(250,'l'),'an English learners line is kept whole (teaching fields allow English length, 2026-11-11)');
 const longResponse=prose(1100,'resp');
 script.teach_simulate_v1=ctx=>({turns:[{stepId:ctx.method.steps[0].id,learner:prose(700,'ln'),response:longResponse,hintLevel:1,branchId:null,passed:false}],issues:[{stepId:null,kind:'other',text:'The first step asks for two things at once; split it into the listener and the example.'}]});
 mth=(await req('POST',`/teach/methods/${mth.id}/simulate`,op({baseVersion:mth.version,persona:'new'}),'ja')).method;
 let turn=mth.simulations.at(-1).turns[0];eq(turn.response,longResponse,'an English response within the Japanese-page limit (1200) is kept whole');
 const tooLong=prose(1600,'resp2');script.teach_simulate_v1=ctx=>({turns:[{stepId:ctx.method.steps[0].id,learner:prose(300,'ln2'),response:tooLong,hintLevel:1,branchId:null,passed:false}],issues:[]});
 mth=(await req('POST',`/teach/methods/${mth.id}/simulate`,op({baseVersion:mth.version,persona:'new'}),'ja')).method;
 turn=mth.simulations.at(-1).turns[0];ok(turn.response.length<=1200&&turn.response.endsWith('…'),'an over-long simulated response is cut within the page-language limit and marked');
 ok(endsAtWord(tooLong,turn.response),'the cut ends at a word boundary, not inside a word');
 ok(hasRule(lastBody('teach_simulate_v1'),'ja'),'teaching simulation with header ja carries the Japanese rule');

 // ===== 2d. a task conversation reply in English (quotes of Chinese and English material) and Japanese =====
 let task=(await req('POST','/temporary-tasks',op({text:'Should I apply this year or work for a year first?'}),'en')).task;
 const zhMat='项目说明：申请截止12月15日；要求提交作品集和两封推荐信。',enMat='My situation: final-year student; I don’t have a portfolio yet; savings are about 500,000 yen.';
 const mz=crypto.randomUUID(),me=crypto.randomUUID();
 task=(await req('POST',`/temporary-tasks/${task.id}/materials`,op({baseVersion:task.version,items:[{id:mz,title:'Programme notice (Chinese)',text:zhMat,hash:sha(zhMat)},{id:me,title:'My situation',text:enMat,hash:sha(enMat)}]}),'en')).task;
 for(const mid of [mz,me])if(!task.materials.find(x=>x.id===mid).selected)task=(await req('POST',`/temporary-tasks/${task.id}/material-selection`,op({baseVersion:task.version,materialId:mid,selected:true}),'en')).task;
 const para=[prose(900,'p1'),prose(900,'p2'),prose(900,'p3')];
 script.island_chat_reply_v4=ctx=>({blocks:[
  {kind:'paragraph',text:'The notice says applications close on December 15 and need a portfolio and two references. '+para[0],sourceIds:[mz],segmentIds:[],grounding:{kind:'source_statement',quotes:[{sourceId:mz,text:'申请截止12月15日'}]}},
  {kind:'paragraph',text:'Your notes say you do not have a portfolio yet. '+para[1],sourceIds:[me],segmentIds:[],grounding:{kind:'source_statement',quotes:[{sourceId:me,text:"I don't have a portfolio yet"}]}},
  {kind:'paragraph',text:para[2],sourceIds:[],segmentIds:[],grounding:{kind:'inference',quotes:[]}}],nextActions:[]});
 task=(await req('POST',`/temporary-tasks/${task.id}/send`,op({baseVersion:task.version,text:'Should I apply this year or work for a year first?'}),'en')).task;
 const sent=lastBody('island_chat_reply_v4');ok(hasRule(sent,'en'),'task reply request carries the English rule');ok(sent.input[0].content.includes('总呈现文字最多3600个系统字符'),'the English reply is allowed 3600 characters (1200 for Chinese)');
 eq(task.run.status,'completed','an English reply of about 2900 characters is accepted ('+JSON.stringify(task.run.error??null)+')');
 const ans=task.messages.at(-1);eq(ans.role,'assistant');ok(ans.text.length>1200&&ans.text.length<=3600,'the saved English reply is longer than the Chinese limit');
 const ev=await req('GET',`/temporary-tasks/${task.id}/messages/${ans.id}/evidence?generation=1`,undefined,'en');
 const quotes=ev.grounding.blocks.flatMap(x=>x.quotes.map(q=>q.text));
 ok(quotes.includes('申请截止12月15日'),'an English answer quoting Chinese material verbatim keeps the exact Chinese quote');
 ok(quotes.includes('I don’t have a portfolio yet'),'an English quote of English material binds to the original words (apostrophe style folded)');
 eq(ev.grounding.blocks.find(x=>x.quotes.some(q=>q.text.startsWith('I don')))?.grounding.kind,'source_statement','the English material statement keeps its label');
 // Japanese reply
 const jaText=prose(1600,'ja','ja');
 script.island_chat_reply_v4=()=>({blocks:[{kind:'paragraph',text:jaText,sourceIds:[mz],segmentIds:[],grounding:{kind:'source_statement',quotes:[{sourceId:mz,text:'要求提交作品集和两封推荐信'}]}}],nextActions:[]});
 task=(await req('POST',`/temporary-tasks/${task.id}/send`,op({baseVersion:task.version,text:'今年応募するべきですか。'}),'ja')).task;
 eq(task.run.status,'completed','a Japanese reply of about 1600 characters is accepted ('+JSON.stringify(task.run.error??null)+')');eq(task.messages.at(-1).text,jaText,'Japanese reply saved whole');
 ok(hasRule(lastBody('island_chat_reply_v4'),'ja'),'Japanese rule present');
 // Chinese page: the same 1300-character answer is still refused (unchanged limit)
 script.island_chat_reply_v4=()=>({blocks:[{kind:'paragraph',text:'合成'.repeat(650),sourceIds:[],segmentIds:[]}],nextActions:[]});
 task=(await req('POST',`/temporary-tasks/${task.id}/send`,op({baseVersion:task.version,text:'中文页面的问题'}))).task;
 eq([task.run.status,task.run.error?.code],['failed','reply_too_long'],'Chinese page: a 1300-character answer is still over the 1200 limit');
 ok(!anyRule(lastBody('island_chat_reply_v4'))&&lastBody('island_chat_reply_v4').input[0].content.includes('总呈现文字最多1200个系统字符'),'Chinese request unchanged');

 // ===== 2e. situation and paths, deliverable, wording-only revision (English) =====
 let t2=(await req('POST','/temporary-tasks',op({text:'Should I apply to the HCI master\'s this year?'}),'en')).task;
 const m2=crypto.randomUUID(),mt='Applications close on Dec 15. A portfolio and two references are required. Tuition is about 800,000 yen a year.';
 t2=(await req('POST',`/temporary-tasks/${t2.id}/materials`,op({baseVersion:t2.version,items:[{id:m2,title:'Programme notice',text:mt,hash:sha(mt)}]}),'en')).task;
 if(!t2.materials[0].selected)t2=(await req('POST',`/temporary-tasks/${t2.id}/material-selection`,op({baseVersion:t2.version,materialId:m2,selected:true}),'en')).task;
 const itemText=prose(330,'it'),summ=prose(800,'su');
 script.situation_paths_v1=()=>({items:[{ref:'i1',kind:'fact',text:itemText,quote:{sourceId:m2,text:'Applications close on Dec 15'}},{ref:'i2',kind:'constraint',text:'A portfolio and two references are required, and there is no portfolio yet.',quote:{sourceId:m2,text:'A portfolio and two references are required'}}],
  questions:[{ref:'q1',text:'Have both referees already agreed to write a letter before the December deadline?',why:'If they have not, applying this year may not be possible at all.'}],
  paths:[{ref:'p1',kind:'path',title:'Apply this year: two months of focused portfolio work',summary:summ,basis:['i1','i2'],cost:prose(320,'co'),prerequisites:'Both referees confirm in time.',uncertainty:'Whether the portfolio is ready by mid-December.',methodUse:''},
   {ref:'p2',kind:'path',title:'Work for a year first, then apply',summary:'Save money and build project experience, and apply next year.',basis:['i1'],cost:'Starting one year later.',prerequisites:'A related job.',uncertainty:'Whether there is time to prepare while working.',methodUse:''}],method:null});
 t2=(await req('POST',`/temporary-tasks/${t2.id}/navigator/analyze`,op({baseVersion:t2.version}),'en')).task;
 let n2=t2.navigator;eq(n2.items[0].text,itemText,'an English situation item longer than the Chinese 300-character cut is kept whole');eq(n2.items[0].origin,'material','and stays bound to the material it quotes');
 eq(n2.paths[0].summary,summ,'a long English path summary is kept whole');ok(n2.paths[0].cost.length>=320,'English path cost kept whole');
 t2=(await req('POST',`/temporary-tasks/${t2.id}/navigator/choose`,op({baseVersion:t2.version,decision:'path',pathRef:'p1'}),'en')).task;
 const titles=['Goal and boundaries for applying this year, with the deadline in mind','Portfolio plan: two small case studies in October and November','Money, references and the fallback if the deadline cannot be met'];
 const sec2='Study 12 hours per week until Dec 15.\nKeep Sunday free for the family.\n'+prose(700,'s2');
 script.navigator_deliverable_v1=()=>({title:'Application plan for the HCI master this year',sections:[{title:titles[0],body:prose(1200,'s1'),basis:['i1']},{title:titles[1],body:sec2,basis:['i2']},{title:titles[2],body:prose(1100,'s3'),basis:['i1']}]});
 t2=(await req('POST',`/temporary-tasks/${t2.id}/navigator/deliver`,op({baseVersion:t2.version,kind:'plan'}),'en')).task;n2=t2.navigator;
 ok(lastBody('navigator_deliverable_v1').input[0].content.includes('不超过3600个字符'),'the English deliverable request states the real character budget');
 eq(n2.deliverable?.sections.map(s=>s.title),titles,'English section titles longer than 60 characters are kept whole');
 const art=(await req('GET',`/temporary-tasks/${t2.id}/artifacts`,undefined,'en')).items.map(x=>x.artifact).find(a=>a.id===n2.deliverable.artifactId);
 ok(art&&art.revisions.at(-1).content.length>3000&&art.revisions.at(-1).content.length<=4000,'an English deliverable of about 3400 characters is saved');
 ok(art.title.startsWith('Application plan for the HCI master'),'English deliverable title kept (within the 80-character result title)');
 // "Make it shorter" in English is a wording-only edit: a dropped number is put back, the rest of the rewrite is kept
 ok(navTypes.isExpressionEdit('Make it shorter and smoother.')&&!navTypes.isExpressionEdit('Make it shorter: the deadline moved to Dec 20.'),'English wording-only requests are recognised; a changed condition is not');
 script.navigator_feedback_v1=ctx=>({explanation:prose(900,'ex'),kept:[],items:[],paths:[],ownerConflicts:[],
  sections:ctx.artifact.sections.map((s,i)=>i===1?{ref:s.ref,action:'revise',reason:'Shorter wording.',title:s.title,body:'Study until Dec 15.\nKeep Sunday free for the family.'}:{ref:s.ref,action:'keep',reason:'',title:s.title,body:''}),diagnosis:'expression'});
 t2=(await req('POST',`/temporary-tasks/${t2.id}/navigator/feedback`,op({baseVersion:t2.version,kind:'revise',text:'Make it shorter and smoother.',artifactId:n2.deliverable.artifactId}),'en')).task;
 const fb=t2.navigator.feedback.at(-1);eq(fb.status,'proposed','an English wording-only revision is proposed ('+JSON.stringify(fb.error??null)+')');eq(fb.proposal.diagnosis,'expression');
 const sc=fb.proposal.sections.find(s=>s.title===titles[1]);ok(sc&&sc.action==='revise'&&sc.after.includes('Study 12 hours per week until Dec 15.'),'the line whose "12 hours" was dropped goes back to the original English sentence');
 ok((sc.factKept??[]).length>=1,'and the change is listed for the owner');ok(fb.proposal.explanation.length>=900,'a long English explanation is kept whole');

 // ===== 2f. long report in English: plan and one section =====
 const lr=await req('POST',`/temporary-tasks/${t2.id}/long-reports`,op({baseVersion:t2.version,text:'Write a three-part report on whether to apply this year.',maxCalls:6}),'en');let la=lr.artifact;
 const ptitles=['Where things stand now: deadlines, materials and money, as written in the notice and in my own notes','What applying this year would take, week by week, until the December deadline','What working for a year first would change, and what it would give up'];
 script.long_report_plan_v1=()=>({sections:ptitles.map((title,i)=>({title,requirements:prose(1000,'rq'+i)}))});
 la=(await req('POST',`/temporary-tasks/${t2.id}/artifacts/${la.id}/long/step`,op({baseVersion:la.version}),'en')).artifact;
 eq(la.longReport.sections.map(s=>s.title),ptitles,'an English plan with titles over 80 and requirements over 500 characters is accepted ('+JSON.stringify(la.longReport.attempts.at(-1).error??null)+')');
 const secText=prose(1950,'ls');
 script.island_long_reply_v4=()=>({blocks:[{kind:'paragraph',text:secText,sourceIds:[],segmentIds:[]}],nextActions:[]});
 la=(await req('POST',`/temporary-tasks/${t2.id}/artifacts/${la.id}/long/step`,op({baseVersion:la.version}),'en')).artifact;
 ok(lastBody('island_long_reply_v4').input.some(m=>m.role==='user'&&typeof m.content==='string'&&m.content.includes('本节最多2100个系统字符（按实际字符计数')),'the English section request states the real section size');
 eq(la.longReport.attempts.at(-1).status,'completed','an English section of about 1950 characters (over the Chinese 1800) is accepted ('+JSON.stringify(la.longReport.attempts.at(-1).error??null)+')');
 ok(la.revisions.at(-1).content.includes(secText),'the section is in the report');
 // Chinese page: the same 1950 characters are still over its 1800 limit
 la=(await req('POST',`/temporary-tasks/${t2.id}/artifacts/${la.id}/long/step`,op({baseVersion:la.version}))).artifact;
 eq(la.longReport.attempts.at(-1).error?.code,'long_report_section_length','Chinese page: 1950 characters are still refused as before');

 // ===== 2g. deterministic checks on English / Japanese wording =====
 const revision={ownerInputs:[{spans:[{text:'我每周最多投入10小时，不接受周末加班，读不读研还没决定。'}]}],requestSpans:[{text:'请翻译成英文'}],targets:[]};
 ok(rr.checkRevisionFidelity('I can spend a maximum of 10 hours per week, with no weekend work, and I haven\'t decided yet whether to apply.',revision),'an English rewrite that keeps the conditions in its own words passes');
 ok(rr.checkRevisionFidelity('毎週最大10時間まで取り組めます。週末の残業はできません。進学するかはまだ決めていません。',revision),'a Japanese rewrite that keeps the conditions passes');
 assert.throws(()=>rr.checkRevisionFidelity('I can spend about 15 hours a week, weekends included, and I have decided to apply.',revision),e=>e.code==='reply_condition_mismatch');checks++;
 rr.checkCapabilityPromises('I can\'t read images. Paste the caption text and I will summarise it.');checks++;
 assert.throws(()=>rr.checkCapabilityPromises('I cannot open links. Send me the screenshot and I\'ll check it.'),e=>e.code==='reply_capability_mismatch');checks++;
 ok(navTypes.lineSimilarity('We will interview 12 users over 3 weeks, focusing on retention.','Interview 12 users over 3 weeks, focusing on retention.')>0.45,'English rewrite of a line is recognised by words');
 ok(navTypes.lineSimilarity('We will interview 12 users over 3 weeks, focusing on retention.','The budget is about 300 dollars for the whole trip.')<0.35,'unrelated English lines are not matched');
 eq([...navTypes.factTokens('Study 3 hours a day until Dec 15.')].sort(),[...navTypes.factTokens('每天学习3小时，直到12月15日。')].sort(),'English and Chinese wording of the same date and duration give the same facts');
 // the owner's request text in English or Japanese is read like the Chinese one; Chinese text reads exactly as before
 eq([nav.spokenMinutes('a 3-minute spoken script'),nav.spokenMinutes('Write a three minute talk','en'),nav.spokenMinutes('3分の口述原稿'),nav.spokenMinutes('３分間で話す原稿','ja'),nav.spokenMinutes('3分钟口述'),nav.spokenMinutes('三分钟口述稿')],[3,3,3,3,3,3],'spoken length is read from English, Japanese and Chinese requests');
 eq([nav.spokenMinutes('给我的稿子打3分'),nav.spokenMinutes('全体の3分の1を削って'),nav.spokenMinutes('写一份口述稿')],[null,null,null],'"3分" as points, a fraction, or no length: not minutes');
 eq(['按检查意见修订研究计划','revise the research plan per the check','Update the plan based on the review comments','チェックの意見で研究計画を修正して','看看这份检查','Thanks for the check','チェックありがとうございます'].map(nav.asksToRevise),[true,true,true,true,false,false,false],'a request to revise the reviewed draft is recognised in all three languages');
 eq(['改短一点','改短一点，截止改成周五','Make it shorter and smoother.','Shorten it, the deadline moved to Friday','もう少し短くして','締め切りが変わったので短くして','表現を自然にして読みやすく整えて'].map(navTypes.isExpressionEdit),[true,false,true,false,true,false,true],'wording-only requests in all three languages; a changed condition is not wording-only');
 eq(['30%的依据是什么？','What is the basis for the 30%?','Where does the 30% come from?','30%の根拠は何ですか','Actually the survey shows only 12%. What is the basis for 30%?'].map(t=>navTypes.normalizeDiagnosis(t,'other')),['evidence','evidence','evidence','evidence','other'],'asking for the basis of a claim is an evidence gap in all three languages; bringing counter-data is not');
 ok(nav.feedbackSpans('The "two case studies" part should say 12 hours, not 3 weeks.').includes('12 hours')&&nav.feedbackSpans('12 hours').length===1&&nav.feedbackSpans('3時間では足りない').includes('3時間'),'English and Japanese numbers with units are spans a remark can point at');
 eq(nav.feedbackSpans('“作品集”要12小时，占30%'),['作品集','12小时','30%'],'Chinese spans unchanged');

 // ===== 2h. the island chat (runs) in English: saved, advanced, and a backup with it restores =====
 const {self:A}=await req('POST','/selves',op({name:'Research path (synthetic)',idea:'Synthetic test self: considering a move into user research.'}),'en');
 const chat=[prose(1400,'r1'),prose(1500,'r2')];
 script.island_chat_reply_v4=()=>({blocks:chat.map(text=>({kind:'paragraph',text,sourceIds:[],segmentIds:[]})),nextActions:[]});
 let {run}=await req('POST','/runs',op({selfId:A.id,baseVersion:A.version,kind:'talk',text:'Compare the two paths for me.',materialIds:[]}),'en');
 eq(run.status,'ready','an English chat reply of about 2900 characters is accepted ('+JSON.stringify(run.error??null)+')');eq(run.beats[0].line,chat.join('\n\n'),'saved whole');
 ok(hasRule(lastBody('island_chat_reply_v4'),'en'),'chat request carries the English rule');
 await req('POST','/runs/'+run.id+'/advance',op({expectedIndex:0}),'en');
 const backup=await h.call('GET','/export'),restore=await createIslandHost({owner:'b33-ai-language-restored'});
 try{await restore.call('POST','/import',op({backup}));const copy=await restore.call('GET','/export');eq(copy.data.events.length,backup.data.events.length,'a backup holding a long English reply restores');ok(copy.data.events.some(e=>e.type==='speech'&&e.text===chat.join('\n\n')),'with the reply text exact');}
 finally{restore.cleanup();}
 // a private method candidate written in English: prose over the package limits is fitted, not refused (Chinese: refused as before)
 const mat=(await req('POST','/materials',op({selfId:A.id,title:'Review notes',text:'I only consider changing the essay; it does not mean I have decided.'}),'en')).material;
 const fromSelf=async lang=>{const l=await req('GET','/capabilities/creation-sources?selfId='+A.id,undefined,lang),s=l.sources.find(x=>x.kind==='material'&&x.id===mat.id);
  return req('POST','/capabilities/from-self',op({selfId:A.id,selfVersion:l.selfVersion,name:'Keep the hedge',goal:'Help rewrite a sentence without turning a consideration into a decision.',rightsConfirmed:true,sources:[{kind:s.kind,id:s.id,version:s.version,hash:s.hash,quote:s.text.slice(0,40)}]}),lang);};
 script.private_method_candidate_v1=ctx=>({description:prose(1500,'pd'),audience:prose(700,'pa'),methods:[{name:'Keep the hedge while giving feedback on a draft sentence',description:prose(900,'md'),appliesTo:prose(700,'ma'),inputs:'The sentence the owner chose.',steps:[prose(700,'st1'),'Rewrite it and say why.'],output:prose(1000,'mo'),limits:'Does not decide for the owner.',sourceIds:ctx.sources.map(s=>s.sourceId),dependencies:['conversation','selected_text'],needsUserMaterial:true}]});
 const madeEn=await fromSelf('en');eq(madeEn.status,'completed','an English method candidate longer than the package fields is saved ('+JSON.stringify(madeEn.error??null)+')');
 const mEn=madeEn.package.content.methods[0];ok(madeEn.package.content.description.length<=1000&&madeEn.package.content.description.endsWith('…')&&mEn.description.length<=600&&mEn.steps[0].length<=500,'its prose is cut at a word boundary within each field');
 eq(mEn.steps[1],'Rewrite it and say why.','short fields are unchanged');
 const madeZh=await fromSelf(undefined);eq([madeZh.status,madeZh.error?.code],['failed','creation_model_contract'],'Chinese page: the same oversized candidate is refused as before');
 // public search summary: the request no longer asks for a Chinese summary when the page is English
 const searchCaller=async body=>{bodies.push({name:'search',body});return{status:'completed',usage:{input_tokens:5,output_tokens:5,total_tokens:10},output:[{type:'web_search_call',status:'completed'},{type:'message',content:[{type:'output_text',text:'Summary in English.',annotations:[{type:'url_citation',url:'https://example.org/notice',title:'Notice'}]}]}]};};
 const found=await model.searchModel({_lang:'en'},'part-time HCI master notice',searchCaller);eq(found.sceneNote,'Summary in English.');
 b=lastBody('search');ok(hasRule(b,'en')&&!b.input[0].content.includes('中文'),'English search request: no "Chinese summary", English rule present');
 await model.searchModel({},'part-time HCI master notice',searchCaller);b=lastBody('search');ok(!anyRule(b)&&b.input[0].content.includes('返回简短中文资料摘要'),'Chinese search request unchanged');

 // ===== 3. a known error in English =====
 const key='请写下这件事的情况（至少几个字）；资料最多6份。';
 for(const lang of ['en','ja']){const r=await h.http('POST','/decisions',op({situation:'x'}),{headers:{'x-poju-lang':lang}}),v=await r.json();eq(r.status,400);eq(v.error.code,'product_input');
  if(CATALOG[key])eq(v.error.message,CATALOG[key][lang==='en'?0:1],'header '+lang+': the error comes back translated');else eq(v.error.message,key,'catalog has no entry yet: the Chinese message is unchanged');}
 const zhErr=await (await h.http('POST','/decisions',op({situation:'x'}))).json();eq(zhErr.error.message,key,'no header: the Chinese message is unchanged');

 console.log(JSON.stringify({passed:true,checks,syntheticProviderCalls:bodies.length,realProviderCalls:0,errorCatalogHasKey:!!CATALOG[key],
  scope:'Real HTTP route + isolated SQLite + synthetic caller: language rule only for en/ja; English/Japanese answers of realistic length accepted and saved for decisions, coaching, teaching, task replies with verbatim quotes, situation/paths, deliverable, wording-only revision, long report, island chat (and its backup restore), method candidate and search summary; Chinese limits unchanged; translated error'}));
}finally{h.cleanup();}
