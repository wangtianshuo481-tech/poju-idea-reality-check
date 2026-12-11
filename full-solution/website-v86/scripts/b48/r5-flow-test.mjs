// 续五 (2026-11-16): the student's one page and the teacher's hand-over, through the API —
//  · where a point of feedback is in a version (段/句/表格行) and a checklist's statuses (已核对 / 本人提供 / 待核), pure;
//  · 准备日本升学: a 志望理由书 task on its own, started from the student's existing draft (it fills the hand-in, the
//    preparing steps are marked not done), an email that needs a lab, a lab only listed in a directory keeps 待核,
//    starting twice with one key makes one task, and the work export (the latest version, its check status, the
//    library records at the revision used and their official sources);
//  · 交给老师看: a learner sends one version of a shared practice; its author reads only that, for their own version;
//    another teacher and the learner's other work stay out; a withdrawn share sends nothing new;
//  · a teacher drafts a practice from a shared library Skill (source and revision kept, passing it on needs a statement);
//  · the licence backfill from the original ZIP (with METHODLET_ZIP_DIR: the two real Methodlet ZIPs) — a ZIP that is not
//    the same package is refused;
//  · /selves owns 准备日本升学 and 用我的材料开始; /teach owns 共享的升学 Skill.
// In-memory database, synthetic identities and clock; no network, no model.
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {createUnifiedHost} from '../b34/unified-host.mjs';

let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
const code=async p=>{try{await p;return'OK';}catch(e){return e.code??String(e.message);}};
const sha=b=>createHash('sha256').update(b).digest('hex');
const {pinpoint}=await import('../../lib/unified/pinpoint.ts');
const {checklistStatus}=await import('../../lib/unified/ref-skills.ts');
const P=await import('../../components/products/product-context.ts');

// ——— pure ————————————————————————————————————————————————————————————————————————————
const ESSAY='我在本科做过薄膜测量实验。结果误差很大。\n\n我想在研究室继续这个问题！所以申请修士。';
eq(pinpoint(ESSAY,'结果误差很大'),{para:1,sentence:2,row:null},'a quote: paragraph 1, sentence 2');
eq(pinpoint(ESSAY,'所以申请修士'),{para:2,sentence:2,row:null},'paragraph 2, sentence 2');
eq(pinpoint(ESSAY,'不在文中的话'),null,'a quote that is not in this version: no place');
const TABLE='| 项目 | 状态 | 出处 |\n|---|---|---|\n| 出愿期间 | 待核 | 下一步：募集要项 PDF 第 2 页 |\n| TOEFL | 本人提供 | 我 2026-06 考了 85 |\n| 研究计划书 | 已从当年官网核对 | https://example.ac.jp/guide.pdf 第 5 页 |';
eq([pinpoint(TABLE,'TOEFL').row,pinpoint(TABLE,'TOEFL').sentence],[2,null],'a table: the data row (header and separator not counted)');
const cs=checklistStatus(TABLE);
eq(cs.counts,{checked:1,self:1,pending:1,none:0},'three lines, one of each status; the header is not an item');
eq(cs.items.find(x=>x.status==='pending').next,'募集要项 PDF 第 2 页','a line to check says where to look next');
eq(checklistStatus('- 出愿资格：待核（已核对去年版）').counts.pending,1,'待核 wins over 已核对 on the same line');
eq([checklistStatus('- 报名费：not checked on this year').counts.pending,checklistStatus('- 出愿期间：未核对').counts.pending,checklistStatus('- 推荐信：未确认').counts.pending],[1,1,1],'a negation (not checked / 未核对 / 未确认) is still to check');
eq([P.ownerOf('#/japan'),P.ownerOf('#/japan/plan/p1'),P.ownerOf('#/own'),P.ownerOf('#/refs')],['selves','selves','selves','teach'],'/selves owns 准备日本升学 and 用我的材料开始; /teach owns the shared Skills');
eq(P.ownerOf('#/japan/outreach'),'selves','first-contact outreach stays in the student view');

// ——— the library: schools, an old lab card, and Skills (one lab only listed in a directory) ————————————————
let now=Date.parse('2026-11-16T10:00:00.000Z');const clock={now:()=>now};
const ENV={ISLAND_ALLOWED_ACCOUNTS:'student-s,author-a,learner-b,teacher-c'};
const h=await createUnifiedHost({owner:'student-s',clock});h.state.env={...h.state.env,...ENV};
const {commit}=await import('../../lib/server/unified/db.ts');
const {textMaterialParts}=await import('../../lib/server/unified/cases.ts');
const ctx=owner=>({db:h.db,owner,account:owner,demo:false,lang:'zh',env:ENV,requestId:'t',now:clock.now});
const material=async(owner,title,text)=>{const c=ctx(owner);const m=await textMaterialParts(c,{title,text,mime:'text/plain',license:'own_work',source:null});await commit(c,{create:[m.create],extra:m.extra,audit:[m.audit]});return m.id;};
{const b=(await h.ok('POST','/ref/imports',{label:'学校'})).batch;
 await h.ok('POST',`/ref/imports/${b.id}/schools`,{schools:[{id:'F115110105046',name:'新潟大学',prefectureCode:'15',prefecture:'新潟',ownership:'national'}],sites:{F115110105046:{url:'https://www.niigata-u.ac.jp/',sourceUrl:'https://ror.org/04ww21r56'}},legacy:{}});
 await h.ok('POST',`/ref/imports/${b.id}/finish`,{});
 const md=(id,ev,entity,field,url)=>`---\nname: ${id}\ndescription: "说明"\nmetadata:\n  version: "2026-11-16"\n  school_code: "F115110105046"\n  entity_key: "${id}"\n  evidence_depth: "${ev}"\n---\n\n# ${entity} · 新潟大学\n\n## 何时使用\n\n说明。\n\n## 这次已确认到哪里\n\n- 实体：${entity}\n- 研究领域线索：${field}\n- 校方出处范围：${ev==='official-detail'?'已核对校方具名的独立研究室条目。':'只核到目录列名。'}\n\n## 工作步骤\n\n1. 打开校方出处。\n2. 写一个研究匹配点。\n\n## 交付与完成标准\n\n交付一页研究匹配简报。\n\n## 官方出处\n\n- research · [研究入口](<${url}>)\n- admissions · [招生入口](<https://www.niigata-u.ac.jp/admissions/>)\n- university · [新潟大学](<https://www.niigata-u.ac.jp/>)\n`;
 const U=`---\nname: jp-university-f115110105046\ndescription: "核对"\nmetadata:\n  version: "2026-11-16"\n  school_code: "F115110105046"\n  entity_key: "F115110105046"\n  evidence_depth: "institution-record"\n---\n\n# 新潟大学 升学资料核对\n\n## 何时使用\n\n核对。\n\n## 这次已确认到哪里\n\n- 实体：新潟大学\n\n## 工作步骤\n\n1. 确认目标。\n\n## 交付与完成标准\n\n交付一页清单。\n\n## 官方出处\n\n- university · [新潟大学 机构入口](<https://www.niigata-u.ac.jp/>)\n- admissions · [校方招生入口](<https://www.niigata-u.ac.jp/admissions/>)\n`;
 const rows=[['jp-university-f115110105046','university','institution-record',U],['jp-lab-niigata-detail','lab','official-detail',md('jp-lab-niigata-detail','official-detail','光物性研究室','工学部','https://www.eng.niigata-u.ac.jp/~tsuboi/')],
  ['jp-lab-niigata-dir','lab','official-directory',md('jp-lab-niigata-dir','official-directory','システムデザイン研究室','工学部 機械','https://www.eng.niigata-u.ac.jp/labs/')]]
  .map(([id,category,evidence,markdown])=>({id,category,schoolCode:'F115110105046',university:'新潟大学',entity:id,evidence,checkedOn:'2026-11-16',mainUrl:'https://www.niigata-u.ac.jp/',path:`skills/${id}/SKILL.md`,markdown,sha256:sha(markdown)}));
 const s=(await h.ok('POST','/ref/imports',{label:'Skill'})).batch;
 await h.ok('POST',`/ref/imports/${s.id}/skills`,{seq:0,of:1,digest:sha(rows.map(r=>r.id+':'+r.sha256).join('\n')),rows});
 await h.ok('POST',`/ref/imports/${s.id}/finish`,{});}

// ——— 准备日本升学 ————————————————————————————————————————————————————————————————————
const OWN={targetYear:'2027年4月',degree:'修士',direction:'薄膜光学测量',category:'一般选拔'};
const DRAFT='我在本科做过薄膜测量实验。结果误差很大，我想知道原因。\n\n我想在光物性研究室继续这个问题。';
const draftId=await material('student-s','我的志望理由书初稿',DRAFT);await h.drain();// the material is read (parsed) by its job
const REFS=[{kind:'jp_lab',id:'jp-lab-niigata-detail'}];
let st=await h.ok('POST','/japan/start',{refs:REFS,intent:'statement',methodIds:['statement-of-purpose'],own:{...OWN,draftMaterialId:draftId}},{idem:'r5-jp-start-1'});
eq((await h.ok('POST','/japan/start',{refs:REFS,intent:'statement',methodIds:['statement-of-purpose'],own:{...OWN,draftMaterialId:draftId}},{idem:'r5-jp-start-1'})).plan.id,st.plan.id,'pressing start twice with one key makes one task');
let pv=await h.ok('GET','/guidance/'+st.plan.id);
eq([pv.plan.japan.intent,pv.plan.guideMethods.map(m=>m.id),pv.plan.draftFrom.title,pv.plan.draftFrom.text],['statement',['statement-of-purpose'],'我的志望理由书初稿',DRAFT],'a 志望理由书 task, started from the student’s own draft');
const hand=pv.steps.find(s=>s.rule?.type==='rubric');
ok(pv.steps.filter(s=>s.methodRef?.id==='statement-of-purpose'&&s.rule?.type!=='rubric').every(s=>s.skipped?.auto),'the preparing steps of the method are marked not done (had a draft)');
eq(pv.plan.currentStepId,hand.id,'the hand-in is next');
ok(pv.plan.materialIds.includes(draftId),'the draft is one of the task’s materials');
eq(await code(h.ok('POST','/japan/start',{refs:[{kind:'jp_school',id:'F115110105046'}],intent:'outreach',methodIds:['lab-outreach'],own:OWN},{idem:'r5-jp-start-2'})),'VALIDATION_FAILED','an email is written to a lab: a school alone is refused');
eq(await code(h.ok('POST','/japan/start',{refs:REFS,intent:'statement',methodIds:['statement-of-purpose'],own:{...OWN,draftMaterialId:(pv.plan.japan.refs[0].materialId)}},{idem:'r5-jp-start-3'})),'VALIDATION_FAILED','the draft must be the student’s own material, not a library card');
// a lab only listed in a directory: what the listing cannot tell stays 待核, where the student writes
const em=await h.ok('POST','/japan/start',{refs:[{kind:'jp_lab',id:'jp-lab-niigata-dir'}],intent:'outreach',methodIds:['lab-outreach'],own:OWN},{idem:'r5-jp-start-4'});
const ev=await h.ok('GET','/guidance/'+em.plan.id);const emailStep=ev.steps.find(s=>s.rule?.type==='rubric');
ok(emailStep.hints.some(x=>x.includes('只核到校方目录里的列名')),'the email step says the lab is only listed in a directory');
const card=(await h.ok('GET','/materials')).materials.find(m=>m.id===ev.plan.japan.refs[0].materialId);
ok(card&&card.title.includes('システムデザイン研究室'),'the card is kept in the student’s space');
// hand in the checklist and export the work
const app=await h.ok('POST','/japan/start',{refs:[{kind:'jp_school',id:'F115110105046'}],intent:'application',methodIds:['japan-grad-application'],own:OWN},{idem:'r5-jp-start-5'});
let av=await h.ok('GET','/guidance/'+app.plan.id);const ck=av.steps.find(s=>s.rule?.type==='rubric');
await h.ok('POST',`/guidance/${app.plan.id}/steps/${ck.id}/start`);
const fields=Object.fromEntries(ck.artifact.fields.map((f,i)=>[f,i===0?TABLE:'先打开募集要项 PDF 第 2 页，核对出愿期间。']));
await h.ok('POST',`/guidance/${app.plan.id}/attempts`,{stepId:ck.id,fields,materialIds:[],aiDrafted:false},{idem:'r5-att-0001'});
const wx=await h.ok('GET',`/guidance/${app.plan.id}/export?work=1`);
ok(wx.filename.endsWith('· 作品.md'),'the work has its own file name');
ok(wx.markdown.includes('- 第 1 版（共 1 版），交于 ')&&wx.markdown.includes(TABLE.split('\n')[2]),'it holds the latest version as written');
ok(wx.markdown.includes('- 已从当年官网核对：1\n')&&wx.markdown.includes('- 本人提供（本人写清楚的，不等于官网已核）：1\n')&&wx.markdown.includes('- 待核：1\n'),'with the check status counted from each line');
ok(/第 \d+ 行：.*下一步：募集要项 PDF 第 2 页/.test(wx.markdown),'and where to look next for what is still to check (said once)');
ok(wx.markdown.includes('Skill jp-university-f115110105046 (2026-11-16 · 学校身份记录 · 核对于 ')&&wx.markdown.includes('admissions · 校方招生入口：https://www.niigata-u.ac.jp/admissions/'),'and the library record at the revision used, with its Skill and official sources');
const list=(await h.ok('GET','/guidance')).plans.find(p=>p.id===app.plan.id);
eq([list.japan.intent,list.work.versions],['application',1],'the plan list says what can be continued and how many versions were handed in (the target entered before starting is not counted)');

// ——— 交给老师看 ——————————————————————————————————————————————————————————————————————
const sample=JSON.parse(readFileSync(new URL('../../examples/unified/sample-guidance-skill.json',import.meta.url),'utf8'));
// its second step reviewed against the rubric, so the learner sees criteria before starting
const g1={...sample,version:'1.0.0',steps:sample.steps.map((x,i)=>i===1?{...x,completion_rule:{type:'rubric',rubric_ids:['specificity','evidence']}}:x)};
await commit(ctx('author-a'),{create:[{kind:'skill_version',id:'v-hand',state:'published',data:{skillId:g1.skill_id,version:'1.0.0',guidance:g1,contentHash:'h',publishedAt:new Date(now).toISOString(),testRunIds:[],state:'published',withdrawn:null,disabled:null,changelog:'',system:false}}]});
const day=n=>new Date(now+n*86_400_000).toISOString();
const A={owner:'author-a'},B={owner:'learner-b'},C={owner:'teacher-c'};
const gb=(await h.ok('POST','/skill-versions/v-hand/grants',{recipient:'learner-b',purpose:'练习',allowStart:true,materialIds:[],expiresAt:day(30)},{...A,idem:'r5-grant-0001'})).grant;
const sv=await h.ok('GET','/shared-skills/'+gb.id,undefined,B);
ok(sv.lesson.steps.some(s=>s.criteria?.length)&&sv.lesson.steps.every(s=>Array.isArray(s.fields)),'the learner sees each step’s practice, what to hand in and its criteria before starting');
eq(sv.planId,null,'not started yet');
const pb=await h.ok('POST','/shared-skills/'+gb.id+'/start',{},{...B,idem:'r5-start-b-01'});
eq((await h.ok('GET','/shared-skills/'+gb.id,undefined,B)).planId,pb.plan.id,'then the share points at the learner’s own plan (where the feedback is)');
const PB=await h.ok('GET','/guidance/'+pb.plan.id,undefined,B);const cur=PB.steps.find(s=>s.id===PB.plan.currentStepId);
const f1=Object.fromEntries(cur.artifact.fields.map(f=>[f,'学员自己的作品：'+f+' 第一版，写得足够长']));
const at1=await h.ok('POST','/guidance/'+pb.plan.id+'/attempts',{stepId:cur.id,fields:f1},{...B,idem:'r5-att-b-001'});
const aid=(await h.ok('GET','/guidance/'+pb.plan.id,undefined,B)).steps.find(s=>s.id===cur.id).attempts[0].id;
eq((await h.ok('GET','/skill-versions/v-hand/handins',undefined,A)).handins,[],'nothing reaches the teacher until the learner sends it');
// pressed twice at once: one record
const [hi,hiTwin]=await Promise.all([h.ok('POST',`/guidance/${pb.plan.id}/attempts/${aid}/handin`,undefined,B),h.ok('POST',`/guidance/${pb.plan.id}/attempts/${aid}/handin`,undefined,B)]);
eq([hi.handin.id,hiTwin.handin.id,h.sql.prepare("SELECT COUNT(*) n FROM u_records WHERE kind='teacher_handin'").get().n],['h-'+aid,'h-'+aid,1],'two sends at once make one record');
const {already:_already,...receipt}=hi.handin;
eq((await h.ok('POST',`/guidance/${pb.plan.id}/attempts/${aid}/handin`,undefined,B)).handin,{...receipt,already:true},'sending again returns the same receipt');
eq([receipt.sentAt,receipt.teacherName,receipt.teachingVersion],[new Date(now).toISOString(),g1.author.display_name,'1.0.0'],'the receipt states which teacher, teaching version and actual send time');
eq((await h.ok('GET','/guidance/'+pb.plan.id,undefined,B)).steps.find(s=>s.id===cur.id).attempts[0].handIn,receipt,'the learner sees the same receipt after reopening the plan');
const got=(await h.ok('GET','/skill-versions/v-hand/handins',undefined,A)).handins;
eq([got.length,got[0].learner,got[0].n,got[0].fields],[1,'learner-b',1,f1],'the teacher reads that one version');
eq([got[0].id,got[0].sentAt],[receipt.id,receipt.sentAt],'both sides see the same submission reference and send time');
ok(!JSON.stringify(got).includes(pb.plan.id),'not the learner’s plan id');
eq(await code(h.ok('GET','/skill-versions/v-hand/handins',undefined,C)),'NOT_FOUND','another teacher cannot read them');
eq(await code(h.ok('GET','/skill-versions/v-hand/handins',undefined,B)),'NOT_FOUND','nor the learner through the author’s version');
eq(await code(h.ok('POST',`/guidance/${app.plan.id}/attempts/x/handin`)),'NOT_FOUND','a version that is not there cannot be sent');
const own0=(await h.ok('GET','/guidance/'+app.plan.id)).steps.find(s=>s.rule?.type==='rubric').attempts[0].id;
eq(await code(h.ok('POST',`/guidance/${app.plan.id}/attempts/${own0}/handin`)),'VALIDATION_FAILED','the student’s own task has no teacher to send to');
// a second version, not sent, then the share is withdrawn
const PB2=await h.ok('GET','/guidance/'+pb.plan.id,undefined,B);const nxt=PB2.steps.find(s=>s.id===PB2.plan.currentStepId);
await h.ok('POST','/guidance/'+pb.plan.id+'/attempts',{stepId:nxt.id,fields:Object.fromEntries(nxt.artifact.fields.map(f=>[f,'下一步：'+f+' 写得足够长的内容']))},{...B,idem:'r5-att-b-002'});
const aid2=(await h.ok('GET','/guidance/'+pb.plan.id,undefined,B)).steps.find(s=>s.id===nxt.id).attempts.at(-1).id;
await h.ok('POST','/skill-grants/'+gb.id+'/revoke',{reason:'课程结束'},A);
eq(await code(h.ok('POST',`/guidance/${pb.plan.id}/attempts/${aid2}/handin`,undefined,B)),'STATE_CONFLICT','after the share is withdrawn a new version is not sent');
eq((await h.ok('POST',`/guidance/${pb.plan.id}/attempts/${aid}/handin`,undefined,B)).handin.already,true,'a version already sent stays sent');
eq((await h.ok('GET','/skill-versions/v-hand/handins',undefined,A)).handins.length,1,'the teacher still has the one version that was sent');
h.sql.prepare("UPDATE u_records SET data=json_remove(data,'$.teachingVersion') WHERE kind='teacher_handin' AND id=?").run(receipt.id);
eq((await h.ok('GET','/guidance/'+pb.plan.id,undefined,B)).steps.find(s=>s.id===cur.id).attempts[0].handIn,{...receipt,teachingVersion:null},'earlier receipts remain available without a stored teaching version');

// ——— the learner opens an assigned practice from their Japan mail draft —————————
const learnerDraft='担当教員先生\nこれは学習者だけの連絡メール原稿です。\n面談のご相談をさせてください。';
const learnerDraftId=await material(B.owner,'学習者の非公開原稿',learnerDraft);
await h.drain();
const mail=await h.ok('POST','/japan/start',{refs:REFS,intent:'outreach',methodIds:['lab-outreach'],own:{...OWN,draftMaterialId:learnerDraftId}},{...B,idem:'r5-link-mail-01'});
const mailBefore=await h.ok('GET','/guidance/'+mail.plan.id,undefined,B);
const bridge=(await h.ok('POST','/skill-versions/v-hand/grants',{recipient:B.owner,purpose:'研究計画を整理する練習',allowStart:true,materialIds:[],expiresAt:day(30)},{...A,idem:'r5-link-grant-1'})).grant;
const share='/shared-skills/'+bridge.id;
const startShare=share+'/start';
const {plan:standalone}=await h.ok('POST',startShare,{},{...B,idem:'r5-link-alone-1'});
eq((await h.ok('GET',share+'?japanPlan='+mail.plan.id,undefined,B)).planId,null,'a practice in a different matter is not resumed as a linked practice');
eq(await code(h.ok('GET',share+'?japanPlan='+app.plan.id,undefined,B)),'NOT_FOUND','the learner cannot open a link against another account’s Japan task');
eq(await code(h.ok('POST',startShare,{japanPlanId:app.plan.id},{...B,idem:'r5-link-other-1'})),'NOT_FOUND','another account’s Japan task cannot be used at start');
eq(await code(h.ok('POST',startShare,{japanPlanId:standalone.id},{...B,idem:'r5-link-wrong-1'})),'NOT_FOUND','ordinary guidance cannot be used as a Japan parent');
eq(await code(h.ok('GET',share+'?japanPlan='+mail.plan.id,undefined,C)),'NOT_FOUND','another user does not get either side of the link');
const linkedBody={japanPlanId:mail.plan.id};
const [pr,prTwin]=await Promise.all([h.ok('POST',startShare,linkedBody,{...B,idem:'r5-link-start-1'}),h.ok('POST',startShare,linkedBody,{...B,idem:'r5-link-start-2'})]);
eq([pr.plan.id,pr.plan.caseId],[prTwin.plan.id,mail.plan.caseId],'independent clicks create one practice in the same matter');
ok(pr.plan.id!==mail.plan.id&&pr.plan.id!==standalone.id,'linked practice keeps a separate plan rather than replacing either task');
eq((await h.ok('GET',share+'?japanPlan='+mail.plan.id,undefined,B)).planId,pr.plan.id,'opening the context again resumes the same practice');
eq(await code(h.ok('POST',startShare,{...linkedBody,entry:'blank'},{...B,idem:'r5-link-start-2'})),'IDEMPOTENCY_CONFLICT','a reused concurrent outcome keeps its original operation body');
const practice=await h.ok('GET','/guidance/'+pr.plan.id,undefined,B);
eq([practice.plan.materialIds,practice.plan.source.carried.materialIds,practice.plan.draftFrom??null,practice.plan.japan??null],[[],[],null,null],'practice inherits neither the draft nor its reference materials from the matter');
ok(practice.steps.every(x=>x.ref.skillVersionId==='sv-'+bridge.id),'practice uses only the granted fixed version');
eq((await h.ok('GET','/guidance/'+mail.plan.id,undefined,B)).plan,mailBefore.plan,'opening the practice never writes to the parent draft');
eq(await code(h.ok('GET','/guidance/'+mail.plan.id,undefined,A)),'NOT_FOUND','the teacher cannot read the mail task');
eq(await code(h.ok('GET','/guidance/'+pr.plan.id,undefined,A)),'NOT_FOUND','the teacher cannot read the practice directly');
const practiceStep=practice.steps.find(x=>x.id===practice.plan.currentStepId);
const practiceFields=Object.fromEntries(practiceStep.artifact.fields.map(f=>[f,'自分で書いた練習の回答です。']));
await h.ok('POST','/guidance/'+pr.plan.id+'/attempts',{stepId:practiceStep.id,fields:practiceFields},{...B,idem:'r5-link-try-01'});
const practiceAttempt=(await h.ok('GET','/guidance/'+pr.plan.id,undefined,B)).steps.find(x=>x.id===practiceStep.id).attempts[0].id;
const {handin}=await h.ok('POST',`/guidance/${pr.plan.id}/attempts/${practiceAttempt}/handin`,undefined,B);
const received=(await h.ok('GET','/skill-versions/v-hand/handins',undefined,A)).handins.find(x=>x.id===handin.id);
eq(received.fields,practiceFields,'only the deliberately submitted practice fields reach the teacher');
ok(!JSON.stringify(received).includes(mail.plan.id)&&!JSON.stringify(received).includes(learnerDraft),'the hand-in contains neither the parent plan id nor the learner’s draft');

// Return one exact hand-in, then let its learner explicitly reopen that step from a completed plan.
const practicePath='/guidance/'+pr.plan.id;
const revisePath=`${practicePath}/attempts/${practiceAttempt}/revise-returned`;
const returnPath=`/skill-versions/v-hand/handins/${handin.id}/review`;
const returnBody={field:practiceStep.artifact.fields[0],comment:'请补充一个与你的经历直接相关的具体例子。'};
const readPractice=()=>h.ok('GET',practicePath,undefined,B);
const readPracticeStep=async()=>(await readPractice()).steps.find(x=>x.id===practiceStep.id);
await h.drain();
eq(await code(h.ok('POST',revisePath,undefined,B)),'NOT_FOUND','a sent attempt without teacher feedback cannot be reopened through review');
for(const {id,state,skipped} of (await readPractice()).steps){
 if(state!=='completed'&&!skipped)await h.ok('POST',`${practicePath}/steps/${id}/self-report`,{note:'我已经亲自完成这项练习。'},B);
}
await h.ok('POST',`${practicePath}/complete`,undefined,B);
const beforeReturn=await readPractice();
const beforeAttempt=beforeReturn.steps.find(x=>x.id===practiceStep.id).attempts[0];
eq(beforeReturn.plan.state,'completed','the test starts from a completed plan');
eq(received.teacherReview,null,'teacher feed exposes an empty review before return');
await commit(ctx(A.owner),{create:[{kind:'skill_version',id:'v-other',state:'published',data:{skillId:g1.skill_id,version:'1.0.1',state:'published'}}]});
eq(await code(h.ok('POST',returnPath,returnBody,C)),'NOT_FOUND','an unrelated teacher cannot review');
eq(await code(h.ok('POST',returnPath,returnBody,B)),'NOT_FOUND','the learner cannot impersonate the author');
eq(await code(h.ok('POST',returnPath.replace('v-hand','v-other'),returnBody,A)),'NOT_FOUND','even the teacher cannot return a review through a different teaching version');
eq(await code(h.ok('POST',returnPath.replace('v-hand','sv-'+bridge.id),returnBody,B)),'FORBIDDEN','a copy is not a teacher version');
eq(await code(h.ok('POST',returnPath.replace(handin.id,'h-'+aid2),returnBody,A)),'NOT_FOUND','the teacher cannot review an unsent attempt');
eq(await code(h.ok('POST',returnPath,{comment:'  '},A)),'VALIDATION_FAILED','blank feedback is refused');
eq(await code(h.ok('POST',returnPath,{...returnBody,field:'toString'},A)),'VALIDATION_FAILED','locations must be the snapshot’s own exact keys');
const [returned1,returnedTwin]=await Promise.all([h.ok('POST',returnPath,returnBody,A),h.ok('POST',returnPath,returnBody,A)]);
const review=returned1.teacherReview;
eq([returned1,returnedTwin,h.sql.prepare("SELECT COUNT(*) n FROM u_records WHERE kind='teacher_review'").get().n],[returned1,returned1,1],'two simultaneous identical returns create one review');
eq(review,{id:review.id,...returnBody,returnedAt:new Date(now).toISOString()},'the response contains only the review projection');
eq(await code(h.ok('POST',returnPath,{...returnBody,comment:'另一则意见'},A)),'STATE_CONFLICT','a later write cannot replace returned feedback');
eq((await h.ok('GET','/skill-versions/v-hand/handins',undefined,A)).handins.find(x=>x.id===handin.id).teacherReview,review,'the teacher sees the canonical return');
eq((await readPractice()).plan,beforeReturn.plan,'returning feedback does not reopen or mutate the plan');
const reviewedAttempt=(await readPracticeStep()).attempts[0];
eq(reviewedAttempt,{...beforeAttempt,handIn:{...beforeAttempt.handIn,teacherReview:review}},'the learner sees a return on the exact version and no change to machine feedback');
eq((await h.ok('POST',`${practicePath}/attempts/${practiceAttempt}/handin`,undefined,B)).handin.teacherReview,review,'replaying the sent receipt fetches the current review');
eq(await code(h.ok('POST',revisePath,undefined,A)),'NOT_FOUND','the author cannot reopen the learner’s plan');
eq(await code(h.ok('POST',revisePath,undefined,C)),'NOT_FOUND','another account cannot reopen the learner’s plan');
eq(await code(h.ok('POST',`${practicePath}/attempts/${aid}/revise-returned`,undefined,B)),'NOT_FOUND','an attempt from another plan cannot be reopened here');
await Promise.all([h.ok('POST',revisePath,undefined,B),h.ok('POST',revisePath,undefined,B)]);
const reopened=await readPractice();
eq([reopened.plan.state,reopened.plan.currentStepId,reopened.plan.completedAt,reopened.steps.find(x=>x.id===practiceStep.id).state],['active',practiceStep.id,null,'needs_revision'],'the learner can reopen the returned step after overall completion');
eq(reopened.steps.filter(x=>x.id!==practiceStep.id).map(x=>[x.id,x.state,x.completion]),beforeReturn.steps.filter(x=>x.id!==practiceStep.id).map(x=>[x.id,x.state,x.completion]),'reopening the selected step preserves completion of other steps');
const fieldsV2={...practiceFields,[returnBody.field]:'第二版：我亲自整理过拟合偏差和不同实验条件的具体数据。'};
await h.ok('POST',`${practicePath}/attempts`,{stepId:practiceStep.id,fields:fieldsV2},{...B,idem:'r5-return-try-v2'});
const [oldWork,newWork]=(await readPracticeStep()).attempts;
eq([oldWork.handIn.teacherReview,newWork.n,newWork.fields,newWork.handIn],[review,2,fieldsV2,null],'revision creates a separate private attempt and preserves the original review');
eq(await code(h.ok('POST',revisePath,undefined,B)),'STATE_CONFLICT','an older returned version cannot reopen after newer private work exists');
eq(await code(h.ok('POST',`${practicePath}/attempts/${newWork.id}/revise-returned`,undefined,B)),'NOT_FOUND','the new attempt has not been reviewed');
let inbox=(await h.ok('GET','/skill-versions/v-hand/handins',undefined,A)).handins;
ok(!JSON.stringify(inbox).includes(fieldsV2[returnBody.field]),'the revised version is private until deliberately shared');
const newest=(await h.ok('POST',`${practicePath}/attempts/${newWork.id}/handin`,undefined,B)).handin;
inbox=(await h.ok('GET','/skill-versions/v-hand/handins',undefined,A)).handins;
eq(inbox.find(x=>x.id===newest.id).teacherReview,null,'sending version two does not copy version one’s review');
const returnedV2=(await h.ok('POST',`/skill-versions/v-hand/handins/${newest.id}/review`,{comment:'整体方向清楚。'},A)).teacherReview;
eq(returnedV2.field,null,'the teacher can return an overall comment with no field');
const exportTeacher=await h.ok('GET','/account/export',undefined,A);
const exportedNote=exportTeacher.records.find(x=>x.id===review.id);
eq(exportedNote.data,{...returnBody,returnedAt:review.returnedAt},'account export preserves authored feedback but minimizes cross-account identifiers');
const untrustedBackup={...exportTeacher,records:[{...exportedNote,data:{...exportedNote.data,learnerOwner:B.owner,handinId:handin.id,attemptId:practiceAttempt}}]};
eq((await h.ok('POST','/account/import-preview',untrustedBackup,C)).sharedDropped,1,'a backup cannot restore an authentic review');
await h.ok('POST','/account/import',{confirm:true,export:untrustedBackup},C);
eq(h.sql.prepare("SELECT COUNT(*) n FROM u_records WHERE owner=? AND kind='teacher_review'").get(C.owner).n,0,'import does not create cross-account review rows');

await h.ok('POST',`${practicePath}/pause`,undefined,B);
eq(await code(h.ok('POST',`${practicePath}/attempts/${newWork.id}/revise-returned`,undefined,B)),'STATE_CONFLICT','paused plans have to be intentionally resumed first');
await h.ok('POST',`${practicePath}/resume`,undefined,B);

await h.ok('POST','/skill-grants/'+bridge.id+'/revoke',{},A);
const revoked=await h.ok('GET',share+'?japanPlan='+mail.plan.id,undefined,B);
eq([revoked.available,revoked.lesson,revoked.planId],[false,null,pr.plan.id],'withdrawal leaves the learner’s linked practice and receipt but hides the lesson');
eq(await code(h.ok('POST',startShare,linkedBody,{...B,idem:'r5-link-revoked'})),'STATE_CONFLICT','new clicks may not start or revive a revoked share');
eq((await readPracticeStep()).attempts[1].handIn.teacherReview,returnedV2,'an already-returned note remains visible after revocation');
eq(await code(h.ok('POST',`${practicePath}/attempts/${newWork.id}/revise-returned`,undefined,B)),'STATE_CONFLICT','the returned note cannot reactivate a revoked practice');

// ——— a teacher drafts a practice from a library Skill ———————————————————————————————————————
const dr=await h.ok('POST','/skills/drafts',{from:'library',ref:{kind:'jp_lab',id:'jp-lab-niigata-detail'}},{...A,idem:'r5-lib-draft-1'});
const sk=(await h.ok('GET','/skills/'+dr.skillId,undefined,A)).skill;
eq([sk.upstream.kind,sk.upstream.redistributable,sk.upstream.license,/jp_lab\/jp-lab-niigata-detail 第 1 版/.test(sk.upstream.path),sk.upstream.projectId],['library',false,null,true,'jp-lab-niigata-detail'],'the draft keeps its source and revision; no licence is stated, so passing it on needs a statement');
eq([sk.draft.steps.length,sk.draft.steps[0].instruction,sk.draft.steps.at(-1).completion_rule.type,sk.draft.rubric.map(r=>r.criterion)],[2,'打开校方出处。','rubric',['交付一页研究匹配简报。']],'its steps are the Skill’s steps; its standard is the last step’s rubric');ok(/练习：/.test(sk.draft.title),'titled as a practice');
eq(await code(h.ok('POST','/skills/drafts',{from:'library',ref:{kind:'jp_lab',id:'nope'}},{...A,idem:'r5-lib-draft-2'})),'NOT_FOUND','a Skill not in the library cannot be drafted from');

// ——— the licence backfill (real ZIPs) ——————————————————————————————————————————————————
let real=null;
const Z=process.env.METHODLET_ZIP_DIR;
if(Z&&existsSync(join(Z,'Methodlet-japan-lab.zip'))){
 const ja=readFileSync(join(Z,'Methodlet-japan-lab.zip')),wk=readFileSync(join(Z,'Methodlet-weekly-report.zip'));
 const imp=await h.ok('POST','/skills/import',new Uint8Array(ja),{...A,idem:'r5-imp-ja-01'});
 // the record as it was before the fix: the licence not read
 const row=h.sql.prepare("SELECT data FROM u_records WHERE kind='skill' AND id=?").get(imp.skillId);const d=JSON.parse(row.data);
 h.sql.prepare("UPDATE u_records SET data=? WHERE kind='skill' AND id=?").run(JSON.stringify({...d,upstream:{...d.upstream,license:null,licenseSource:null}}),imp.skillId);
 eq(await code(h.ok('POST',`/skills/${imp.skillId}/upstream/backfill`,new Uint8Array(wk),A)),'VALIDATION_FAILED','another package’s ZIP is refused');
 const r1=await h.ok('POST',`/skills/${imp.skillId}/upstream/backfill`,new Uint8Array(ja),A);
 eq([r1.changed,r1.upstream,r1.zipSha256===sha(ja),Object.values(r1.checks).every(Boolean)],[true,{license:'Proprietary',licenseSource:'frontmatter'},true,true],'the original ZIP: every check holds and the licence is filled in');
 eq((await h.ok('POST',`/skills/${imp.skillId}/upstream/backfill`,new Uint8Array(ja),A)).reason,'already','a second time changes nothing');
 const after=(await h.ok('GET','/skills/'+imp.skillId,undefined,A)).skill;
 eq([after.upstream.license,after.upstream.backfill.zipSha256===sha(ja),after.draftVersion],['Proprietary',true,1],'the record says when and from which ZIP; the draft itself is unchanged (still its first version)');
 eq(h.sql.prepare("SELECT COUNT(*) n FROM u_records WHERE kind='skill' AND owner='author-a'").get().n,2,'still the same skills (the library draft and this one): no copy made');
 eq(await code(h.ok('POST',`/skills/${imp.skillId}/upstream/backfill`,new Uint8Array(ja),C)),'NOT_FOUND','another account cannot touch it');
 real={zip:sha(ja).slice(0,12)};
}
console.log(JSON.stringify({passed:true,checks,real,realProviderCalls:0,networkRequests:0}));
