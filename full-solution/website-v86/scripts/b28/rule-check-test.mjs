// 2026-11-09 (5174 demo copy): 规则核查. The owner approves public conditions; the host searches an injected source and
// checks every document (programme, intake, channel, official original, validity, exact text anchor, same origin).
// Only verified clauses reach later model requests as basis; the rest stay 待核 with a checking action.
// Synthetic rule fixture (fictional school), synthetic provider, isolated database, no network, no real model.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createIslandHost} from '../island-test-host.mjs';
import {verifyIslandBackup} from '../verify-island-backup.mjs';
let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++},ok=(v,m)=>{assert.ok(v,m);checks++};
const sha=t=>createHash('sha256').update(t).digest('hex');const op=x=>({generation:1,operationId:crypto.randomUUID(),...x});
const T='樱丘大学 信息学研究科',P='2027年4月入学',G='一般选拔';
const PRE='出愿前，须与希望指导教员联系，并于2026年12月5日（日本时间）前取得其同意。未取得同意者，出愿不予受理。';
const mk=(id,o,clauses)=>{const d={id,title:'【合成】'+id,publisher:'合成机构',url:'https://example.test/'+id,kind:'official',originId:id,target:T,period:P,channel:G,publishedAt:'2026-09-01',validThrough:'2099-03-31',timezone:'Asia/Tokyo',text:'',...o};d.clauses=clauses.map(c=>{const start=d.text.indexOf(c.quote);return{topic:c.topic,start,end:start+c.quote.length,statement:c.statement,...c.value?{value:c.value}:{}};});return d;};
const DOCS=[
 mk('main',{text:`募集要项\n事前联系：${PRE}\n出愿期间：2027年1月6日至1月13日17时。`},[{topic:'pre_contact',quote:PRE,statement:'出愿前须在 2026-12-05 前取得导师同意',value:'2026-12-05'},{topic:'deadline',quote:'出愿期间：2027年1月6日至1月13日17时。',statement:'出愿截止 2027-01-13 17:00',value:'2027-01-13'}]),
 mk('lastyear',{period:'2026年4月入学',text:'事前联系：出愿前须于2025年12月6日前取得同意。'},[{topic:'pre_contact',quote:'出愿前须于2025年12月6日前取得同意。',statement:'2025-12-06 前取得同意',value:'2025-12-06'}]),
 mk('recommend',{channel:'推荐选拔',text:'推荐选拔：由所属大学推荐，不需要事前联系导师。'},[{topic:'pre_contact',quote:'由所属大学推荐，不需要事前联系导师。',statement:'不需要事前联系导师'}]),
 mk('repost',{kind:'repost',originId:'main',url:'https://example.test/repost',text:'转载：'+PRE},[{topic:'pre_contact',quote:PRE,statement:'2026-12-05 前取得同意',value:'2026-12-05'}]),
 mk('ad',{kind:'ad',text:'无需联系导师，直接出愿即可！报名冲刺班。'},[{topic:'pre_contact',quote:'无需联系导师，直接出愿即可！',statement:'无需联系导师'}]),
 mk('eng',{target:'樱丘大学 工学研究科',text:'工学研究科 出愿期间：2027年1月13日至1月20日。'},[{topic:'deadline',quote:'出愿期间：2027年1月13日至1月20日。',statement:'工学研究科截止 2027-01-20',value:'2027-01-20'}]),
];
const searches=[];let docs=DOCS,searchFails=false;
const adapter={name:'测试夹具',kind:'fixture',async search(terms,limit){searches.push(terms);if(searchFails)throw Error('down');return docs.filter(d=>terms.includes(d.target.split(' ')[0])).slice(0,limit).map(d=>({id:d.id,title:d.title,url:d.url}));},async fetch(id){return docs.find(d=>d.id===id)??null;}};
const seen=[];let next=null;
const wrap=o=>({status:'completed',usage:{input_tokens:9,output_tokens:6,total_tokens:15},output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(o)}]}]});
const chat=t=>({blocks:[{kind:'paragraph',text:t,sourceIds:[],segmentIds:[],grounding:{kind:'inference',quotes:[]}}],nextActions:[]});
const caller=async body=>{const ctx=JSON.parse(body.input[1].content);seen.push({ctx,raw:body.input.map(m=>String(m.content)).join('\n')});const f=next;next=null;if(!f)throw Error('unexpected call');return wrap(f(ctx));};
const h=await createIslandHost({owner:'b28-rule-check',caller,ruleSources:adapter});
const bare=await createIslandHost({owner:'b28-rule-check-bare',caller});
const reqOn=host=>async(method,path,body,status=200)=>{const r=await host.http(method,path,body),v=await r.json();eq(r.status,status,method+' '+path+' '+JSON.stringify(v.error));return v;};
const req=reqOn(h);
const Q={target:T+' 人机交互研究室',period:P,channel:G,topics:['pre_contact','deadline','eligibility']};
try{
 // 0 no search channel: nothing presented as verified, every item gets a checking action, no model call
 {const r=reqOn(bare);let t=(await r('POST','/temporary-tasks',op({text:'我想申请这个研究室，今天只有25分钟，有简历，先做哪一步？'}))).task;
  const v=await r('POST',`/temporary-tasks/${t.id}/navigator/rule-check`,op({baseVersion:t.version,query:Q}));
  eq(v.check.status,'unavailable','no channel: unavailable');eq(v.check.searched.status,'skipped','no search');eq(v.check.cost,{modelCalls:0,searches:0},'no model, no search');
  ok(v.check.findings.every(f=>f.status==='to_verify'&&f.action.includes('官方募集要项')),'every item is 待核 with a checking action');eq(seen.length,0,'no model call');
  ok(v.task.navigator.ruleChecks.length===1,'saved on the task');}
 let task=(await req('POST','/temporary-tasks',op({text:'我想申请这个研究室，今天只有25分钟，有简历，先做哪一步？'}))).task;const TT='/temporary-tasks/'+task.id;
 // 1 private content never goes into a public query; nothing searched, task unchanged
 for(const bad of [{...Q,target:'樱丘大学 联系我 redacted@example.com'},{...Q,channel:'一般选拔 MK-RAW-4471'},{...Q,period:'2027年4月 0'}]){
  const n=searches.length,v0=(await req('GET',TT)).task.version;const r=await req('POST',TT+'/navigator/rule-check',op({baseVersion:task.version,query:bad}),422);
  eq(r.error.code,'rule_query_private','private-looking query refused');eq(searches.length,n,'nothing searched');eq((await req('GET',TT)).task.version,v0,'task unchanged');}
 // the task has a résumé; the search below still receives only the approved conditions
 {const text='【合成】简历：樱丘大学信息学研究科人机交互研究室志望，项目代号 MK-PROJ-8820。';task=(await req('POST',TT+'/materials',op({baseVersion:task.version,items:[{id:crypto.randomUUID(),title:'合成简历',text,hash:sha(text)}]}))).task;}
 // 2 the check: only the approved terms are searched; every document is judged
 let n=searches.length,o=op({baseVersion:task.version,query:Q});let v=await req('POST',TT+'/navigator/rule-check',o);task=v.task;
 eq(searches.slice(n),[`${Q.target} ${P} ${G} 募集要项`],'searched only the approved public terms');ok(!searches.some(x=>x.includes('MK-PROJ')||x.includes('简历')),'no résumé text in any search');eq(seen.length,0,'rule check calls no model');
 const verdict=Object.fromEntries(v.check.sources.map(s=>[s.id,s.verdict]));
 eq(verdict,{main:'applies',lastyear:'other_period',recommend:'other_channel',repost:'duplicate',ad:'not_official',eng:'other_target'},'each document judged: other year, other channel, same-origin repost, ad, other programme');
 const F=Object.fromEntries(v.check.findings.map(f=>[f.topic,f]));
 eq([F.pre_contact.status,F.pre_contact.clauses.map(c=>c.sourceId),F.pre_contact.clauses[0].quote],['verified',['main'],PRE],'pre-contact verified from the official original only, quoted verbatim');
 ok(docs.find(d=>d.id==='main').text.slice(F.pre_contact.clauses[0].start,F.pre_contact.clauses[0].end).trim()===F.pre_contact.clauses[0].quote,'anchor positions point at the quote');
 eq(F.deadline.clauses.map(c=>c.value),['2027-01-13'],'deadline from this programme, not the other school');
 eq([F.eligibility.status,!!F.eligibility.action],['to_verify',true],'an item no source covers stays 待核 with an action');
 eq(v.check.status,'partial','overall: partial');eq(v.check.cost,{modelCalls:0,searches:1},'one search, no model');
 // replay: same operation returns the same check, no second search
 n=searches.length;const again=await req('POST',TT+'/navigator/rule-check',o);eq([again.check.id,searches.length],[v.check.id,n],'replay returns the saved check without searching again');
 await req('POST',TT+'/navigator/rule-check',op({baseVersion:task.version-1,query:Q}),409);
 // 3 what a later model request carries: verified rules with source; the rest 待核; not the ad or other-year text
 next=ctx=>({title:'要求对照表',sections:[{title:'今天',body:'- [ ] 联系导师',basis:[]},{title:'截止前',body:'- [ ] 确认截止日期后倒排',basis:[]}]});
 task=(await req('POST',TT+'/navigator/deliver',op({baseVersion:task.version,kind:'prep'}))).task;
 let s=seen.at(-1);const ev=s.ctx.ruleEvidence;
 ok(ev&&ev.findings.find(f=>f.topic==='事前联系导师').status==='verified'&&ev.findings.find(f=>f.topic==='事前联系导师').rules[0].quote===PRE,'deliver carries the verified pre-contact rule with its quote');
 ok(ev.findings.find(f=>f.topic==='报考资格').status==='to_verify'&&ev.findings.find(f=>f.topic==='报考资格').action,'and the 待核 item with its action');
 ok(!JSON.stringify(ev.findings).includes('直接出愿即可')&&!JSON.stringify(ev.findings).includes('2025年12月6日')&&!JSON.stringify(ev.findings).includes('不需要事前联系导师'),'no ad, other-year or other-channel text as a rule');
 ok(ev.notApplicable.some(x=>x.reason==='不是官方原文')&&ev.notApplicable.some(x=>x.reason==='期次不同'),'not-applicable sources named with the reason');
 ok(s.raw.includes('本轮规则核查（系统按原文核对')&&s.raw.includes('不能写成事实'),'a system note says how to use verified and 待核 rules');
 next=()=>chat('先联系导师。');task=(await req('POST',TT+'/send',op({baseVersion:task.version,text:'今天先做什么？'}))).task;
 ok(seen.at(-1).ctx.ruleEvidence?.status==='partial'&&seen.at(-1).raw.includes('本轮规则核查'),'chat carries the same rule evidence');
 // 3b a revision for the new rules may bring in a verified date; an unverified date is still held for the owner
 eq(task.navigator.runs.at(-1).status,'completed','the plan was written');const art=(await req('GET',TT+'/artifacts')).items[0].artifact;
 const revise=async body=>{next=ctx=>({kept:[],items:[],paths:[],ownerConflicts:[],diagnosis:'condition',explanation:'按规则核查更新',sections:ctx.artifact.sections.map(x=>({ref:x.ref,action:'revise',reason:'按规则',title:x.title,body}))});
  task=(await req('POST',TT+'/navigator/feedback',op({baseVersion:task.version,kind:'constraint',artifactId:art.id,text:'按规则核查结果更新这份稿。'}))).task;const f=task.navigator.feedback.at(-1);
  const d=(await req('POST',`${TT}/navigator/feedback/${f.id}/decline`,op({baseVersion:task.version}))).task;task=d;return f.proposal.sections[0];};
 let sec=await revise('- [ ] 2026年12月5日前取得导师同意（先写询问邮件草稿）');eq(sec.action,'revise','a verified rule date is accepted in a condition revision');
 sec=await revise('- [ ] 2026年11月20日前取得导师同意');eq(sec.action,'blocked','an unverified date is still held for the owner');
 // dropping a verified rule date (e.g. "截止提前，日期未知") is held too, so the original basis is not lost silently
 {next=ctx=>({kept:[],items:[],paths:[],ownerConflicts:[],diagnosis:'condition',explanation:'按规则',sections:ctx.artifact.sections.map((x,i)=>({ref:x.ref,action:i===0?'revise':'keep',reason:'按规则',title:x.title,body:i===0?'- [ ] 2026年12月5日前取得导师同意':''}))});
  task=(await req('POST',TT+'/navigator/feedback',op({baseVersion:task.version,kind:'constraint',artifactId:art.id,text:'按规则核查结果更新这份稿。'}))).task;const f=task.navigator.feedback.at(-1);
  task=(await req('POST',`${TT}/navigator/feedback/${f.id}/apply`,op({baseVersion:task.version}))).task;
  ok((await req('GET',TT+'/artifacts')).items[0].artifact.revisions.at(-1).content.includes('2026年12月5日'),'the verified date is in the draft');
  sec=await revise('- [ ] 截止可能提前，日期待确认');eq(sec.action,'blocked','dropping a verified rule date is held for the owner');}
 // 4 withdraw: later requests carry no rule evidence; the check stays readable
 // withdrawing the newest check does not bring an older one back (found in the 5174 walkthrough)
 {const v2=await req('POST',TT+'/navigator/rule-check',op({baseVersion:task.version,query:Q}));task=v2.task;
  task=(await req('POST',`${TT}/navigator/rule-checks/${v2.check.id}/withdraw`,op({baseVersion:task.version}))).task;
  next=()=>chat('好的。');task=(await req('POST',TT+'/send',op({baseVersion:task.version,text:'现在呢？'}))).task;
  ok(!('ruleEvidence' in seen.at(-1).ctx)&&!seen.at(-1).raw.includes('本轮规则核查'),'withdrawing the newest check does not revive the older one');}
 const id=v.check.id;task=(await req('POST',`${TT}/navigator/rule-checks/${id}/withdraw`,op({baseVersion:task.version}))).task;
 ok(task.navigator.ruleChecks.find(x=>x.id===id).withdrawnAt,'withdrawn, still on the task');
 const t2=(await req('POST',`${TT}/navigator/rule-checks/${id}/withdraw`,op({baseVersion:task.version}))).task;eq(t2.version,task.version,'withdrawing twice changes nothing');
 next=()=>chat('好的。');task=(await req('POST',TT+'/send',op({baseVersion:task.version,text:'继续'}))).task;
 ok(!('ruleEvidence' in seen.at(-1).ctx)&&!seen.at(-1).raw.includes('本轮规则核查'),'after withdrawing, no rule evidence is sent');
 // 5 counter-cases: expired, anchor missing, two official versions disagree, empty search, failed search
 const run=async(d,q=Q)=>{docs=d;const r=await req('POST',TT+'/navigator/rule-check',op({baseVersion:task.version,query:q}));task=r.task;docs=DOCS;return r.check;};
 let c=await run([{...DOCS[0],validThrough:'2020-03-31'}]);eq([c.sources[0].verdict,c.findings[0].status],['expired','to_verify'],'an expired official document is not used');
 c=await run([{...DOCS[0],clauses:DOCS[0].clauses.map(x=>({...x,start:9999,end:10010}))}]);eq([c.sources[0].verdict,c.findings[0].status],['anchor_missing','to_verify'],'a clause that cannot be located is not used');
 const corr=mk('correction',{text:'更正：事前联系截止改为2026年11月28日（日本时间）。'},[{topic:'pre_contact',quote:'事前联系截止改为2026年11月28日（日本时间）。',statement:'事前联系截止 2026-11-28',value:'2026-11-28'}]);
 c=await run([DOCS[0],corr]);const pc=c.findings.find(f=>f.topic==='pre_contact');eq([pc.status,pc.clauses.length,/写法不同/.test(pc.action)],['conflict',2,true],'two official versions that disagree: conflict, both kept, with an action');
 ok(seen.length&&(next=ctx=>({title:'x',sections:[{title:'今天',body:'核对',basis:[]},{title:'截止前',body:'待定',basis:[]}]}),true));task=(await req('POST',TT+'/navigator/deliver',op({baseVersion:task.version,kind:'prep'}))).task;
 ok(seen.at(-1).ctx.ruleEvidence.findings.find(f=>f.topic==='事前联系导师').status==='conflict'&&seen.at(-1).raw.includes('原文之间有冲突'),'a conflict is sent as a conflict, not as a rule');
 c=await run(DOCS,{...Q,target:'不存在大学 某研究科'});eq([c.status,c.searched.status,c.findings.every(f=>f.status==='to_verify')],['to_verify','empty',true],'empty search: 待核, no widening');ok(c.stopReason.includes('没有放宽'),'says it did not widen the search');
 searchFails=true;c=await run(DOCS);searchFails=false;eq([c.status,c.searched.status],['failed','failed'],'failed search recorded as failed');
 eq(task.navigator.ruleChecks.length,6,'keeps the last six checks');
 // 5b second domain (job seeking): the same check on a hiring notice; the experienced-hire notice is another channel
 {const J='合成科技 用户研究部',JP='2027届',JC='校园招聘';
  const job=mk('job-campus',{target:J,period:JP,channel:JC,text:'【合成】2027届校园招聘 用户研究员\n应聘条件：2027年毕业的硕士研究生。\n网申截止：2026年12月15日。\n需提交：简历、一份用户研究作品。'},[{topic:'eligibility',quote:'应聘条件：2027年毕业的硕士研究生。',statement:'2027 年毕业的硕士'},{topic:'deadline',quote:'网申截止：2026年12月15日。',statement:'网申截止 2026-12-15',value:'2026-12-15'},{topic:'documents',quote:'需提交：简历、一份用户研究作品。',statement:'简历和一份用户研究作品'}]);
  const social=mk('job-social',{target:J,period:JP,channel:'社会招聘',text:'【合成】社会招聘：3年以上经验，常年开放。'},[{topic:'eligibility',quote:'3年以上经验，常年开放。',statement:'3 年以上经验'}]);
  let jt=(await req('POST','/temporary-tasks',op({text:'我想投这家公司的用户研究岗，今天只有20分钟，先做哪一步？'}))).task;
  docs=[job,social];const jr=await req('POST',`/temporary-tasks/${jt.id}/navigator/rule-check`,op({baseVersion:jt.version,query:{target:'合成科技 用户研究部 用户研究员',period:JP,channel:JC,topics:['eligibility','deadline','documents']}}));docs=DOCS;
  eq(Object.fromEntries(jr.check.sources.map(s=>[s.id,s.verdict])),{'job-campus':'applies','job-social':'other_channel'},'job sample: campus notice applies, experienced-hire notice is another channel');
  eq(jr.check.findings.map(f=>[f.topic,f.status]),[['eligibility','verified'],['deadline','verified'],['documents','verified']],'job sample: three items verified from the notice');
  ok(jr.check.findings[0].nearMisses.some(n=>n.sourceId==='job-social'),'job sample: the experienced-hire condition is shown as not applicable');}
 // 6 backup keeps the checks
 ok((await verifyIslandBackup(await req('GET','/export'))).passed,'a backup with rule checks restores');
 console.log(JSON.stringify({passed:true,checks,searches:searches.length,syntheticProviderCalls:seen.length,realProviderCalls:0}));
}finally{await h.close?.();await bare.close?.();}
