// 2026-11-11 破局决策 (product A): server contract with a synthetic model. Checks the acceptance rules of the research
// report: starts with no attachments; an unknown never becomes verified; a reprint is not independent evidence; two
// full-time commitments cannot be combined; cash by event order; only dependent routes change after a new fact; the
// owner's edits to the next step are kept; repeated operations are idempotent; a failed step keeps what was saved;
// another account cannot read it. No real model, no network.
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createIslandHost} from '../island-test-host.mjs';
let T;
let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++},ok=(v,m)=>{assert.ok(v,m);checks++};
const op=x=>({generation:1,operationId:crypto.randomUUID(),...x});
let mode='ok',seen=[];
const reply=(obj,u={input_tokens:30,output_tokens:40,total_tokens:70})=>({status:'completed',usage:u,output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(obj)}]}]});
let current=null; // the decision as the model sees it
const h=await createIslandHost({owner:'b32-decision',caller:async body=>{
 const name=body.text?.format?.name;seen.push({name,body:JSON.stringify(body)});
 if(mode==='fail')throw new Error('synthetic outage');
 const input=JSON.parse(body.input[1].content);
 if(name==='decision_frame_v1')return reply({title:'要不要辞职读研',elements:[
  {kind:'goal',text:'两年内转去做用户研究',evidence:[{sourceId:'situation',quote:'想在两年内转去做用户研究'}]},
  {kind:'fact',text:'现在月薪一万二',evidence:[{sourceId:'situation',quote:'现在月薪一万二'}]},
  {kind:'fact',text:'某校项目要求作品集',evidence:[{sourceId:input.sources[0]?.id??'x',quote:'这句话资料里根本没有'}]},
  {kind:'unknown',text:'能不能拿到在职读研的名额？',evidence:[]},
  {kind:'constraint',text:'存款只够半年',evidence:[{sourceId:'situation',quote:'存款只够半年'}]},
  {kind:'value',text:'不想和家人分开',evidence:[]}],limits:{cashNow:60000,weeklyHours:15,deadlineWeek:null,horizonWeeks:26}});
 if(name==='decision_routes_v1'){
  const goal=input.elements.find(e=>e.kind==='goal').id,unk=input.elements.find(e=>e.kind==='fact'&&/名额/.test(e.text))?.id??input.elements.find(e=>e.kind==='unknown')?.id,cons=input.elements.find(e=>e.kind==='constraint').id;
  if(input.rewrite?.[0]?.problems)return reply({actions:[{key:'f1',title:'先攒钱再读',detail:'估计每周10小时准备',startWeek:0,weeks:20,hoursPerWeek:10,exclusive:null,money:[{week:4,amount:30000,label:'攒下'}],preconditions:[goal],dependsOn:[],exitSignal:''}],routes:[{name:'攒钱后再读',thesis:'先攒够学费再全职读',actionKeys:['f1'],givesUp:'晚一年开始',dependsOn:[goal]}],flips:[]});
  if(input.rewrite)return reply({actions:[{key:'n1',title:'先读在职项目',detail:'名额已确认',startWeek:0,weeks:20,hoursPerWeek:12,exclusive:null,money:[{week:0,amount:-20000,label:'学费'}],preconditions:[unk],dependsOn:[],exitSignal:'挂科'}],
   routes:[{name:'在职读研（新）',thesis:'名额确认后边工作边读',actionKeys:['n1'],givesUp:'业余时间',dependsOn:[unk]}],flips:[]});
  return reply({actions:[
   {key:'a1',title:'全职读研',detail:'辞职',startWeek:2,weeks:52,hoursPerWeek:40,exclusive:'fulltime',money:[{week:0,amount:-50000,label:'学费'},{week:0,amount:3000,label:'奖学金'}],preconditions:[goal],dependsOn:[],exitSignal:'第一学期找不到实习'},
   {key:'a2',title:'继续全职工作',detail:'',startWeek:0,weeks:30,hoursPerWeek:40,exclusive:'fulltime',money:[{week:4,amount:12000,label:'工资'}],preconditions:[],dependsOn:[],exitSignal:''},
   {key:'a3',title:'申请在职项目',detail:'',startWeek:0,weeks:4,hoursPerWeek:5,exclusive:null,money:[],preconditions:[unk],dependsOn:[],exitSignal:'被拒'},
   {key:'a4',title:'做两个作品集项目',detail:'',startWeek:4,weeks:12,hoursPerWeek:10,exclusive:null,money:[],preconditions:[cons],dependsOn:['a3'],exitSignal:''}],
  routes:[{name:'辞职读研',thesis:'全力转行',actionKeys:['a1','a2'],givesUp:'收入',dependsOn:[goal]},
   {name:'在职读研',thesis:'边做边读',actionKeys:['a3','a4'],givesUp:'业余时间',dependsOn:[unk]},
   {name:'在职读研2',thesis:'几乎一样',actionKeys:['a3','a4'],givesUp:'',dependsOn:[]}],
  flips:[{elementId:unk,ifText:'拿到在职名额',favors:1,over:0,why:'不用放弃收入'},{elementId:'not-a-real-id',ifText:'x',favors:0,over:1,why:''}]});}
 if(name==='decision_next_v1')return reply({actionId:input.actions[0].id,title:'给项目老师的邮件',text:'老师您好……【待确认：名额】'});
 if(name==='decision_receipt_v1'){const unk=input.elements.find(e=>e.kind==='unknown');return reply({changes:[{op:'answer',elementId:unk.id,kind:null,text:'拿到了在职名额'},{op:'update',elementId:'ghost',kind:null,text:'无效'}],note:'在职这条路的前提成立了'});}
 throw new Error('unexpected '+name);
}});
T=await import(pathToFileURL(join(h.dir,'decision-types.mjs')).href);
const call=(m,p,b)=>h.call(m,p,b);
const refused=async(p,code,m)=>{try{await p;assert.fail('expected '+code);}catch(e){eq(e.code,code,m);}};
try{
 // 1. no attachments needed
 const created=await call('POST','/decisions',op({situation:'我想在两年内转去做用户研究，现在月薪一万二，存款只够半年，不知道要不要辞职读研。'}));
 let d=created.decision;ok(d&&d.sources.length===0&&d.elements.length===0,'a matter starts with no attachments and no time budget');
 const createOp=op({situation:'同一件事'});const c1=await call('POST','/decisions',createOp),c2=await call('POST','/decisions',createOp);eq(c1.decision.id,c2.decision.id,'repeating an operation does not create twice');
 // sources: an original and its reprint
 d=(await call('POST',`/decisions/${d.id}/sources`,op({baseVersion:d.version,add:[{title:'招生简章',text:'在职项目要求提交作品集，名额有限。',kind:'paste',origin:'https://example.edu/notice?id=1'},{title:'公众号转载',text:'转：在职项目要求提交作品集，名额有限。',kind:'paste',origin:'https://mp.example.com/s/abc',reprintOf:'https://www.example.edu/notice'}]}))).decision;
 eq(T.independentCount(d.sources),1,'a reprint of the same notice is not a second independent source');
 // 2. frame
 d=(await call('POST',`/decisions/${d.id}/frame`,op({baseVersion:d.version}))).decision;
 ok(!d.elements.some(e=>e.status==='verified'),'the model never marks anything verified');
 eq(d.elements.find(e=>e.kind==='goal').status,'stated','words found in the owner\'s own situation count as stated');
 eq(d.elements.find(e=>/作品集/.test(e.text)).evidence,[],'a quote the source does not contain is dropped');
 eq(d.elements.find(e=>e.kind==='unknown').status,'unknown','an unknown stays unknown');
 eq([d.limits.cashNow,d.limits.weeklyHours,d.limits.source],[60000,15,'ai'],'limits read from the owner\'s words are marked as read by AI');
 eq(d.runs.at(-1).status,'completed','the run is recorded');
 // 3. unknown cannot be verified directly
 const unk=d.elements.find(e=>e.kind==='unknown');
 await refused(call('POST',`/decisions/${d.id}/elements`,op({baseVersion:d.version,elementId:unk.id,edit:{op:'verify'}})),'unknown_needs_answer','an unknown cannot be marked verified');
 await refused(call('POST',`/decisions/${d.id}/elements`,op({baseVersion:d.version,elementId:unk.id,edit:{op:'confirm'}})),'unknown_needs_answer','nor confirmed without an answer');
 // 4. routes + deterministic checks
 d=(await call('POST',`/decisions/${d.id}/limits`,op({baseVersion:d.version,limits:{cashNow:20000,cashFloor:0,weeklyHours:45,deadlineWeek:null,horizonWeeks:26}}))).decision;
 eq(d.limits.source,'user','limits saved by the owner');
 d=(await call('POST',`/decisions/${d.id}/routes`,op({baseVersion:d.version}))).decision;
 eq(d.routes.length,3,'routes saved');
 const checks1=T.checkAll(d);
 const quit=checks1[0];ok(quit.issues.some(i=>i.code==='exclusive'),'two overlapping full-time commitments are refused');
 ok(quit.issues.some(i=>i.code==='cash'&&i.week===2),'cash goes below the floor in week 3: spending is counted before income in the same week');
 ok(quit.issues.some(i=>i.code==='hours'),'weekly hours above what the owner has');
 ok(checks1[2].warnings.some(w=>w.code==='similar_route'),'a route that repeats another is flagged as not substantially different');
 ok(checks1[1].issues.length===0&&checks1[1].warnings.some(w=>w.code==='unconfirmed_precondition'),'a route resting on an unconfirmed fact is flagged, not hidden');
 eq(d.flips.length,1,'a flip condition pointing to an unknown element is dropped');
 // repair: only the route that failed the checks is rewritten, with the problems sent back
 const beforeRepair=d.routes.map(r=>({id:r.id,revision:r.revision,actionIds:r.actionIds}));const flipsBefore=JSON.stringify(d.flips);
 d=(await call('POST',`/decisions/${d.id}/routes/repair`,op({baseVersion:d.version}))).decision;
 ok(seen.at(-1).body.includes('problems')&&seen.at(-1).body.includes('现金只剩'),'the exact problems found by the checks are sent back');
 eq([d.routes[0].id,d.routes[0].revision,d.routes[0].name,d.routes[0].actionIds.length],[beforeRepair[0].id,beforeRepair[0].revision+1,'辞职读研',1],'the failing route is repaired in place; its name and bet stay as they were (the model renamed it)');
 ok(T.checkAll(d)[0].ok,'and now passes the checks');
 eq(d.routes.slice(1).map(r=>[r.id,r.revision,r.actionIds]),beforeRepair.slice(1).map(r=>[r.id,r.revision,r.actionIds]),'routes that passed are left exactly as they were');
 eq(JSON.stringify(d.flips),flipsBefore,'flip conditions are kept');
 await refused(call('POST',`/decisions/${d.id}/routes/repair`,op({baseVersion:d.version})),'nothing_to_repair','nothing to repair when every route passes');
 const routeAt=i=>d.routes[i];
 // 5. next step and the owner's edits
 d=(await call('POST',`/decisions/${d.id}/choose`,op({baseVersion:d.version,routeId:routeAt(1).id}))).decision;
 d=(await call('POST',`/decisions/${d.id}/next`,op({baseVersion:d.version}))).decision;
 ok(d.nextStep&&d.nextStep.routeId===routeAt(1).id&&/待确认/.test(d.nextStep.aiText),'the next step is written for the chosen route');
 d=(await call('POST',`/decisions/${d.id}/next/edit`,op({baseVersion:d.version,text:'我自己改过的邮件'}))).decision;
 d=(await call('POST',`/decisions/${d.id}/next`,op({baseVersion:d.version}))).decision;
 eq(d.nextStep.userText,'我自己改过的邮件','writing the next step again keeps the owner\'s own text');
 // 6. a receipt changes only the dependent route
 const before=d.routes.map(r=>({id:r.id,revision:r.revision,actionIds:r.actionIds}));
 d=(await call('POST',`/decisions/${d.id}/receipts`,op({baseVersion:d.version,text:'学校回复：我拿到了在职读研的名额。'}))).decision;
 const rec=d.receipts.at(-1);eq(rec.status,'proposed','a receipt is a proposal until the owner applies it');eq(rec.proposal.length,1,'a change pointing to a missing element is dropped');
 ok(d.routes.every(r=>r.status==='current'),'nothing changes before the owner applies it');
 d=(await call('POST',`/decisions/${d.id}/receipts/${rec.id}/apply`,op({baseVersion:d.version,accept:[0]}))).decision;
 const answered=d.elements.find(e=>e.id===unk.id);eq([answered.kind,answered.status,answered.wasUnknown],['fact','stated',true],'the unknown is answered by the owner\'s receipt');
 eq(d.routes.map(r=>r.status),['current','stale','stale'],'only the routes that depend on it (directly or through an action precondition) go stale');
 ok(d.nextStep.stale&&d.nextStep.userText==='我自己改过的邮件','the next step of that route is flagged and the owner\'s text is kept');
 // 7. update only stale routes
 d=(await call('POST',`/decisions/${d.id}/routes/update`,op({baseVersion:d.version}))).decision;
 const after=d.routes;
 eq([after[0].id,after[0].revision,after[0].actionIds],[before[0].id,before[0].revision,before[0].actionIds],'an unaffected route is left exactly as it was');
 eq([after[1].id,after[1].revision,after[1].name],[before[1].id,before[1].revision+1,'在职读研（新）'],'the affected route is rewritten in place with a new revision');
 eq([after[2].id,after[2].revision,after[2].status],[before[2].id,before[2].revision,'stale'],'a stale route the model did not rewrite is kept, still stale, not dropped');
 d=(await call('POST',`/decisions/${d.id}/routes/update`,op({baseVersion:d.version}))).decision;
 eq([d.routes[2].id,d.routes[2].revision,d.routes[2].status],[before[2].id,before[2].revision+1,'current'],'updating again rewrites the remaining one');eq(d.routes[0].revision,before[0].revision,'the unaffected route is still untouched');
 ok(seen.at(-1).body.includes('rewrite')&&seen.at(-1).body.includes('keep'),'the model is asked to rewrite only the stale route');
 await refused(call('POST',`/decisions/${d.id}/routes/update`,op({baseVersion:d.version})),'nothing_stale','nothing to update when no route is stale');
 // 8. a failed AI step keeps what was saved
 mode='fail';const routesBefore=JSON.stringify(d.routes);
 const failed=(await call('POST',`/decisions/${d.id}/routes`,op({baseVersion:d.version}))).decision;
 eq(failed.runs.at(-1).status,'failed','the failed run is recorded');eq(JSON.stringify(failed.routes),routesBefore,'and the routes are untouched');
 mode='ok';d=failed;
 // 9. stale version refused, another account cannot read
 await refused(call('POST',`/decisions/${d.id}/choose`,op({baseVersion:d.version-1,routeId:null})),'version_changed','an old page cannot overwrite');
 await refused(h.call('GET',`/decisions/${d.id}`,undefined,{owner:'someone-else'}),'not_found','another account cannot read this matter');
 const list=await h.call('GET','/decisions',undefined,{owner:'someone-else'});eq(list.decisions.length,0,'nor list it');
 // 10. withdrawing a source removes it from evidence and from later calls
 d=(await call('POST',`/decisions/${d.id}/sources`,op({baseVersion:d.version,remove:[d.sources[0].id]}))).decision;
 eq(d.sources.length,1,'withdrawn source is gone');
 // 11. counts are kept apart
 const n=T.counts(d);ok(n.sources===1&&n.routes===3&&n.unknowns===0&&n.facts>=2,'sources, routes and elements are counted separately');
 // 12. the HTTP boundary requires the owner header and same origin
 const anon=await h.http('GET','/decisions',undefined,{owner:null});eq(anon.status,401,'no identity, no list');
 const cross=await h.http('POST','/decisions',op({situation:'跨站提交的内容'}),{headers:{origin:'https://evil.example'}});eq(cross.status,403,'cross-site writes are refused');
 console.log(JSON.stringify({passed:true,checks,syntheticProviderCalls:seen.length,realProviderCalls:0,networkRequests:0}));
}finally{h.cleanup?.();}
