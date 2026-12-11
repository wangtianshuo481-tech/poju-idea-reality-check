// 准备日本升学 · 用方法开始 (2026-11-16): the method catalogue in three languages; a 日本升学 task from library cards —
// preview (cards with sources, methods, steps, deliverables, what is missing), a merged school sent to its successor, the
// start (the student's entries as version 1, the cards copied at the revision used and reused, one task for a double
// press), a later library batch not touching the task, no model needed to start and save, and the review when a model
// is there; and 用我的材料开始 with a method, starting from an existing draft.
// In-memory database, synthetic identity, clock and model; no network.
import assert from 'node:assert/strict';
import {createUnifiedHost,reply} from '../b34/unified-host.mjs';

let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
let now=Date.parse('2026-11-16T04:00:00.000Z');const clock={now:()=>now};
const ENV={ISLAND_ALLOWED_ACCOUNTS:'operator-a,student-s'};
const h=await createUnifiedHost({owner:'student-s',clock});h.state.env={...h.state.env,...ENV};
const code=async p=>{try{await p;return'OK';}catch(e){return e.code??String(e.message);}};
const OP={owner:'operator-a'};

// a small library (operator)
const SCHOOLS=[{id:'F115110105046',name:'新潟大学',prefectureCode:'15',prefecture:'新潟',ownership:'national'},
 {id:'F127210111989',name:'大阪公立大学',prefectureCode:'27',prefecture:'大阪',ownership:'public'},
 {id:'F127210107878',name:'大阪市立大学',prefectureCode:'27',prefecture:'大阪',ownership:'public'}];
const SITES={F115110105046:{sourceUrl:'https://ror.org/04ww21r56',url:'https://www.niigata-u.ac.jp/'},F127210111989:{sourceUrl:'https://www.dnc.ac.jp/kyotsu/daigaku_jouhou.html',url:'https://www.omu.ac.jp/'}};
const CARD={id:'niigata-optical-properties',university:'新潟大学',name:'光物性研究室',field:'光电材料 · 半导体薄膜',scope:'工学部材料科学项目的研究室主页，可了解薄膜和光学测量方向。',url:'https://www.eng.niigata-u.ac.jp/~tsuboi/',admissionsUrl:'https://www.ias.niigata-u.ac.jp/admissions/guidelines/',kind:'lab',checkedOn:'2026-11-16'};
async function batch(cards){const b=(await h.ok('POST','/ref/imports',{label:'x'},OP)).batch;
 await h.ok('POST',`/ref/imports/${b.id}/schools`,{schools:SCHOOLS,sites:SITES,legacy:{F127210107878:'F127210111989'}},OP);await h.ok('POST',`/ref/imports/${b.id}/labs`,{cards},OP);
 await h.ok('POST',`/ref/imports/${b.id}/finish`,{complete:['jp_school','jp_lab']},OP);}
await batch([CARD]);

// ——— the method catalogue ———
const zh=await h.ok('GET','/guide-methods');
eq([zh.methods.length,zh.origin.release,zh.origin.sourceCommit],[11,17,'803ca208f80ffb460096e969f9a611905699fae2'],'11 methods from Guidary 17, with the source commit');
eq([...new Set(zh.methods.map(m=>m.purpose))].sort(),['application','general','learning','research'],'grouped by what the student is doing');
const ja=await h.ok('GET','/guide-methods/lab-outreach',undefined,{lang:'ja'});
eq([ja.method.title,ja.method.deliverable,ja.method.purposeLabel],['研究室への連絡メール',['件名','宛名','自己紹介','研究との接点','具体的な質問','結びと署名','引用した大学の事実と出典'],'出願'],'the same method in Japanese, with its own fields (主线 2026-11-17: the email in the parts a student edits, and the facts it quotes)');
const en=await h.ok('GET','/guide-methods/japan-grad-application',undefined,{lang:'en'});eq(en.method.title,'Plan a Japan graduate application','and in English, as the method wrote it');
eq(await code(h.ok('GET','/guide-methods/nope')),'NOT_FOUND','an unknown method');

// ——— preview ———
const REF=[{kind:'jp_lab',id:'niigata-optical-properties'}];
const OWN={targetYear:'2027年4月',degree:'修士',direction:'薄膜光学测量',category:'一般选拔'};
let pv=await h.ok('POST','/japan/preview',{refs:REF,own:OWN});
eq(pv.cards.map(x=>[x.kind,x.rev,x.school.name,x.admissionsUrl,x.checkedOn]),[['jp_lab',1,'新潟大学','https://www.ias.niigata-u.ac.jp/admissions/guidelines/','2026-11-16']],'the card, its school, its admissions entry and when it was checked');
eq(pv.methods.map(m=>m.id),['japan-grad-application','lab-outreach'],'applying brings the checklist and the email methods');
eq(pv.steps.map(x=>x.review),[false,false,true,true],'two short steps, then the two pieces of work, each reviewed');
eq(pv.deliverables.map(x=>x.fields[0]),['申请核对表','邮件主题'],'what will be handed in');
eq([pv.missing,pv.title],[[],'日本大学院申请：新潟大学 · 光物性研究室'],'nothing missing; the task is named after the school and lab');
ok(pv.steps[1].instruction.includes('https://www.ias.niigata-u.ac.jp/admissions/guidelines/'),'the official-document step starts from the card’s admissions entry');
ok(pv.steps[2].doneWhen.includes('已从当年官网核对')&&pv.steps[3].doneWhen.includes('由你核对后自己决定是否发送'),'checked vs to-check is part of the standard; the email stays a draft');
eq((await h.ok('POST','/japan/preview',{refs:REF,own:{targetYear:'2027年4月'}})).missing,['学位','研究方向','选拔类别'],'what is still missing is named');
eq((await h.ok('POST','/japan/preview',{refs:REF,intent:'outreach'})).methods.map(m=>m.id),['lab-outreach'],'contacting the lab alone');
let e=await code(h.ok('POST','/japan/preview',{refs:[{kind:'jp_school',id:'F127210107878'}]}));eq(e,'VALIDATION_FAILED','a merged school is not offered as a target');
const merged=await h.http('POST','/japan/preview',{refs:[{kind:'jp_school',id:'F127210107878'}]});ok(merged.body.error.message.includes('大阪公立大学'),'and the message names the successor');
// 续五: 志望理由书 is one of the three things the 日本升学 page offers on its own; another method alone is not a 日本升学 task
eq(await code(h.ok('POST','/japan/preview',{refs:REF,methodIds:['interview']})),'VALIDATION_FAILED','a 日本升学 task needs one of its three methods');
eq(await code(h.ok('POST','/japan/preview',{refs:REF,intent:'statement',methodIds:['statement-of-purpose']})),'OK','a 志望理由书 on its own is one');
const pvEn=await h.ok('POST','/japan/preview',{refs:REF,own:OWN},{lang:'en'});eq(pvEn.deliverables.map(x=>x.fields[0]),['Application checklist','Subject'],'the preview follows the page language');

// ——— start (no model connected) ———
const st=await h.ok('POST','/japan/start',{refs:REF,own:OWN},{idem:'jp-start-0001'});
const again=await h.ok('POST','/japan/start',{refs:REF,own:OWN},{idem:'jp-start-0001'});
eq(again.plan.id,st.plan.id,'a double press makes one task');
let plan=await h.ok('GET','/guidance/'+st.plan.id);
eq([plan.steps.length,plan.steps[0].state,plan.steps[0].attempts[0].fields.入学年月,plan.steps[0].attempts[0].feedback[0].result],[4,'completed','2027年4月','pass'],'what the student entered is their version 1 of step 1');
eq(plan.plan.currentStepId,plan.steps[1].id,'the task starts at the official-document step');
// 2026-11-16 (walk): one rubric item per criterion, the status rule and the draft rule last, so a review names which one
{const r3=plan.steps[2].rubric??[],r4=plan.steps[3].rubric??[];
 eq([r3.map(r=>r.id).join(),r3.length>=3,r3.at(-1)?.criterion.includes('已从当年官网核对'),r4.at(-1)?.criterion.includes('由你核对后自己决定是否发送')],[r3.map((_,i)=>'c'+(i+1)).join(),true,true,true],'each criterion is its own rubric item; the status rule and the draft rule are criteria too');
 eq(plan.steps[2].rule,{type:'rubric',rubric_ids:r3.map(r=>r.id),pass_level:2},'and the step is passed only when every one is met');}
eq([plan.plan.japan.refs[0].rev,plan.plan.japan.targetYear,plan.plan.guideMethods.map(m=>m.id)],[1,'2027年4月',['japan-grad-application','lab-outreach']],'the card at its revision, the target and the methods are kept with the task');
{const md=(await h.ok('GET','/guidance/'+st.plan.id+'/export')).markdown;ok(md.includes('## 日本升学资料')&&md.includes('资料库第 1 版')&&md.includes('- 申请对象：2027年4月')&&/所用方法：日本大学院申请清单（Guidary 第 \d+ 版）/.test(md),'the export carries the cards at their revision, the target and the methods (2026-11-16 walk)');}
eq(plan.plan.generation.state,'none','nothing waits for a model');
const matId=plan.plan.japan.refs[0].materialId;ok(plan.plan.materialIds.includes(matId),'the card is one of the task’s materials');
const mats=(await h.ok('GET','/materials')).materials;const mat=mats.find(m=>m.id===matId);
eq([mat.refKey,mat.license],['jp_lab:niigata-optical-properties:1','unknown'],'a snapshot of that revision in the student’s own space, not shared');
// the same card again reuses the snapshot
const st2=await h.ok('POST','/japan/start',{refs:REF,intent:'outreach'},{idem:'jp-start-0002'});
const plan2=await h.ok('GET','/guidance/'+st2.plan.id);eq(plan2.plan.japan.refs[0].materialId,matId,'bringing the same card again reuses the snapshot');
eq([plan2.steps.length,plan2.steps[0].state],[3,'not_started'],'without entries step 1 waits for the student');
// A pasted original is kept exactly in the outreach plan, distinct from official materials and submissions.
const original='  件名：研究室についてのご相談\r\n\r\n先生\r\n資料で確認していない研究テーマの仮説です。\r\n ';
const raw={refs:REF,intent:'outreach',own:{draftText:original,direction:'光学測定'}};
const rawPreview=await h.ok('POST','/japan/preview',raw,{lang:'ja'});
ok(rawPreview.missing.includes('入学時期')&&!JSON.stringify(rawPreview).includes('仮説です。'),'preview identifies missing inputs without echoing the original');
eq(await code(h.ok('POST','/japan/preview',{...raw,own:{...raw.own,draftMaterialId:matId}})),'VALIDATION_FAILED','the two original sources are mutually exclusive');
eq(await code(h.ok('POST','/japan/preview',{...raw,intent:'statement'})),'VALIDATION_FAILED','direct paste is only for outreach');
eq(await code(h.ok('POST','/japan/preview',{...raw,methodIds:['lab-outreach','japan-grad-application']})),'VALIDATION_FAILED','a pasted original cannot target a checklist as the primary deliverable');
eq(await code(h.ok('POST','/japan/preview',{...raw,own:{draftText:'x'.repeat(20001)}})),'VALIDATION_FAILED','overlong paste is rejected intact');
const rawStartKey={idem:'jp-start-pasted',lang:'ja'};
const rawStart=await h.ok('POST','/japan/start',raw,rawStartKey);
eq((await h.ok('POST','/japan/start',raw,rawStartKey)).plan.id,rawStart.plan.id,'retrying the same paste creates one task');
const rawPath='/guidance/'+rawStart.plan.id;
const rawPlan=await h.ok('GET',rawPath);
eq(rawPlan.plan.draftFrom,{materialId:null,title:'自分で貼り付けた研究室への連絡メールの原稿',text:original,cut:false,methodId:'lab-outreach'},'original whitespace and line endings are frozen exactly');
eq(rawPlan.plan.materialIds,[matId],'a pasted original does not create or select an evidence material');
eq([rawPlan.plan.currentStepId,rawPlan.steps[0].skipped?.auto,rawPlan.steps[1].skipped?.auto,rawPlan.steps[0].attempts.length],
 [rawPlan.steps[2].id,true,true,0],'can continue into the email with missing target, without inventing a completed preparation');
const checksPath=rawPath+'/japan/checks';
const checkWrite=rawPath+'/japan/manual-check';
const ck0=await h.ok('GET',checksPath);
eq([ck0.target.direction,ck0.targetIncomplete,ck0.manualCheck],['光学測定',true,null],'view preserves the direction for later editing');
const check={question:'先に相談が必要ですか。',source:'大学公式の募集要項で確認予定',action:'研究科の案内の該当段落を探す。',baseVersion:ck0.version};
const [saved,twin]=await Promise.all([h.ok('POST',checkWrite,check),h.ok('POST',checkWrite,check)]);
const ck1=await h.ok('GET',checksPath);
eq([ck1.version,saved.version,twin.version],[ck0.version+1,ck0.version+1,ck0.version+1],'concurrent identical manual saves write one plan version');
eq(ck1.items,ck0.items,'a manual check cannot turn a documentary item into verified evidence');
eq((await h.ok('GET',rawPath)).plan.japan.manualCheck,ck1.manualCheck,'the check belongs to this plan across reads');
eq(await code(h.ok('POST',checkWrite,{...check,action:'古い画面から変更する。'})),'VERSION_CONFLICT','a stale, changed manual check never overwrites what was saved');
eq(await code(h.ok('POST',checkWrite,check,OP)),'NOT_FOUND','another simulated account cannot alter the student’s manual check');
const rawFields=Object.fromEntries(rawPlan.steps[2].artifact.fields.map(k=>[k,'私が記入した下書きです。']));
rawFields['引用した大学の事実と出典']='「資料で確認していない研究テーマの仮説です。」';
await h.ok('POST',rawPath+'/attempts',{stepId:rawPlan.steps[2].id,fields:rawFields},{idem:'jp-att-pasted'});
const rawAttempt=(await h.ok('GET',rawPath)).steps[2].attempts[0];
eq(rawAttempt.facts[0].note,'not_found','the same words in the original do not qualify as official facts');
// saving without a model: the short steps are checked by the program
const s2=plan.steps[1];
await h.ok('POST',`/guidance/${st.plan.id}/attempts`,{stepId:s2.id,fields:{'读到的原件（链接或文件）':'https://www.ias.niigata-u.ac.jp/admissions/guidelines/','原件的年度和选拔类别':'2027年度 修士 一般选拔（待核：页面没读到）','从原件核对到的要求':'还没读到原件，全部待核'}},{idem:'jp-att-0002'});
plan=await h.ok('GET','/guidance/'+st.plan.id);eq([plan.steps[1].state,plan.plan.currentStepId],['completed',plan.steps[2].id],'the short step is saved and checked without a model');
const s3=plan.steps[2];
await h.ok('POST',`/guidance/${st.plan.id}/attempts`,{stepId:s3.id,fields:{申请核对表:'项目|内容|状态\n募集要项|2027年度修士|待核',今天先做的一件事:'打开募集要项页面'}},{idem:'jp-att-0003'});
plan=await h.ok('GET','/guidance/'+st.plan.id);eq(plan.steps[2].state,'awaiting_feedback','the checklist is saved; its review waits until AI is there');

// ——— a later library batch does not touch the task ———
now+=86_400_000;await batch([{...CARD,scope:'改过的范围说明。'}]);
eq((await h.ok('GET','/ref/items/jp_lab/niigata-optical-properties')).item.rev,2,'the card has a new revision');
plan=await h.ok('GET','/guidance/'+st.plan.id);eq(plan.plan.japan.refs[0].rev,1,'the task still points at the revision it used');
eq((await h.ok('GET','/ref/items/jp_lab/niigata-optical-properties?rev=1')).item.data.scope,CARD.scope,'which is still readable');

// ——— with a model: the checklist is reviewed against the method's criteria ———
const calls=[];
h.setDeps({caller:async body=>{const name=body.text?.format?.name;const input=JSON.parse(body.input.at(-1).content);calls.push({name,input});
 if(name==='guide_review')return reply({issues:[{criterion_id:'done_when',location:'申请核对表',quote:'募集要项|2027年度修士|待核',problem:'只有一项',suggestion:'按资格、日期、附件逐项列出'}],levels:[{criterion_id:'done_when',level:1}],state:'needs_revision',basis:'太少',
  achieved:'写了目标年度和学位。',focus:{location:'申请核对表',quote:'募集要项|2027年度修士|待核',point:'只有一项，看不出要核对哪些要求。',next:'按资格、日期、附件分行列出。'}});
 throw new Error('unexpected '+name);}});
await h.ok('PUT','/settings/budget',{version:0,config:{version:0,currency:'USD',runLimit:50_000_000,monthlyLimit:500_000_000,updatedAt:null,prices:[{model:'synthetic-test-model',currency:'USD',inputPerMillion:750000,cachedInputPerMillion:null,outputPerMillion:4500000,searchPerCall:null,source:'测试用价格',checkedOn:'2026-11-16'}]}});
await h.ok('POST',`/guidance/${st.plan.id}/attempts/${plan.steps[2].attempts[0].id}/review`);await h.drain();
plan=await h.ok('GET','/guidance/'+st.plan.id);const fb=plan.steps[2].attempts[0].feedback.filter(f=>f.by==='model_review').at(-1);
eq([fb.result,fb.focus.quote],['needs_revision','募集要项|2027年度修士|待核'],'the review quotes the student’s checklist');
const rin=calls.find(x=>x.name==='guide_review').input;ok(rin.step.done_when.includes('已从当年官网核对'),'and checks it against the method’s criteria and the status rule');

// ——— 用我的材料开始 with a method, starting from an existing draft ———
const w=await h.ok('POST','/guidance/with-method',{methodId:'draft-revision',title:'改好研究计划书初稿',goal:'让导师读完知道我想做什么',startAt:'deliverable'},{idem:'wm-start-0001',lang:'ja'});
const wp=await h.ok('GET','/guidance/'+w.plan.id);
eq([wp.steps.length,wp.steps.slice(0,3).every(x=>x.skipped?.auto),wp.plan.currentStepId===wp.steps[3].id,wp.steps[3].artifact.fields],[4,true,true,['修正版','どこをなぜ直したか']],'an existing draft starts at handing in; the steps before are marked not done, in the page language');
eq(wp.plan.guideMethods[0].id,'draft-revision','the method is kept with the task');
const w2=await h.ok('POST','/guidance/with-method',{methodId:'research-weekly-report',title:'这周的周报'},{idem:'wm-start-0002'});
const wp2=await h.ok('GET','/guidance/'+w2.plan.id);eq([wp2.steps.length,wp2.steps[0].rule.type,wp2.steps[3].rule.type,wp2.plan.currentStepId===wp2.steps[0].id],[4,'required_fields','rubric',true],'from the beginning: a step to do now first');

console.log(JSON.stringify({passed:true,checks,realProviderCalls:0,networkRequests:0}));
