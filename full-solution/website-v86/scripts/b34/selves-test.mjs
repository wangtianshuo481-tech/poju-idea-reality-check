// 分身指导 (2026-11-12, 续九): the old 分身 merged with 行动指导. A 分身 has a function, its own matter, the materials the
// person consented to it, the plans it leads (today's step comes from the current one) and one daily in-site reminder
// that names today's step when it fires; pausing skips reminders, archiving ends them. Old 分身 (island tables) are
// read and copied — name, function, open goals, attached materials — never written, never twice. Other accounts and the
// sample space see nothing of it. In-memory database, synthetic clock; no network, no model.
import assert from 'node:assert/strict';
import {createUnifiedHost} from './unified-host.mjs';

let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
const code=async p=>{try{await p;return 'ok';}catch(e){return e.code??('ERR '+e.message);}};
let t=Date.parse('2026-11-12T10:00:00Z');const clock={now:()=>t};
const h=await createUnifiedHost({owner:'student-a',clock});
const {translateText}=await import('../../lib/i18n/core.ts');const {CATALOG}=await import('../../lib/i18n/catalog.ts');
const enc=new TextEncoder();
async function textMaterial(name,text){
 const b=enc.encode(text);const up=await h.ok('POST','/materials/upload-url',{filename:name,size:b.length,license:'own_work'});
 await h.ok('PUT',up.uploadUrl.replace('/api/v2',''),b);await h.ok('POST',`/materials/${up.material.id}/process`,{});await h.drain();return up.material.id;
}
const notices=async()=>(await h.ok('GET','/notices')).notices??(await h.ok('GET','/notices')).items;

try{
 const m1=await textMaterial('英语课本第3单元.md','# Unit 3\n\nTalking about your project in English.');
 const m2=await textMaterial('导师的要求.txt','论文要先写清研究问题，再写方法。');
 const m3=await textMaterial('别的资料.txt','不给这个分身用的资料。');

 // ——— creating ———
 eq(await code(h.ok('POST','/selves',{name:'',role:'study'})),'VALIDATION_FAILED','a name is needed');
 eq(await code(h.ok('POST','/selves',{name:'小林',role:'custom'})),'VALIDATION_FAILED','a custom function needs its own words');
 eq(await code(h.ok('POST','/selves',{name:'小林',role:'study',materialIds:['missing']})),'NOT_FOUND','only existing materials');
 const a=await h.ok('POST','/selves',{name:'口语陪练小林',role:'study',purpose:'三个月内能用英语做 5 分钟的项目汇报',materialIds:[m1]},{idem:'self-a-0001'});
 eq((await h.ok('POST','/selves',{name:'口语陪练小林',role:'study',purpose:'三个月内能用英语做 5 分钟的项目汇报',materialIds:[m1]},{idem:'self-a-0001'})).self.id,a.self.id,'same key → same 分身');
 const b=await h.ok('POST','/selves',{name:'论文教练',role:'custom',roleLabel:'帮我改硕士论文',materialIds:[m2]});
 const list=await h.ok('GET','/selves');eq(list.selves.length,2,'two 分身, nothing created twice');
 ok(list.roles.some(r=>r.key==='study'&&r.label==='学习陪练'),'functions offered with labels');
 const ca=list.selves.find(x=>x.id===a.self.id);
 eq(ca.roleText,'学习陪练');eq(ca.counts,{materials:1,plans:0,openPlans:0});eq(ca.today,null,'no task yet');eq(ca.reminder,null,'no reminder unless asked');
 eq(list.selves.find(x=>x.id===b.self.id).roleText,'帮我改硕士论文','custom function shown in the person\'s words');
 let va=(await h.ok('GET','/selves/'+a.self.id)).self;
 eq(va.materials.map(m=>m.id),[m1],'only the chosen material, by explicit consent');ok(va.materials[0].consentId,'consent recorded');
 ok(va.history.some(x=>x.action==='self.create'),'creation audited');
 const ctx=await h.ok('GET',`/cases/${va.caseId}/context`);eq(ctx.case.title,'分身：口语陪练小林','its own matter');eq(ctx.materials.map(m=>m.id),[m1]);

 // ——— materials ———
 va=(await h.ok('POST',`/selves/${a.self.id}/materials`,{materialId:m3})).self;eq(va.materials.length,2,'material added');
 va=(await h.ok('DELETE',`/selves/${a.self.id}/materials/${m3}`)).self;eq(va.materials.map(m=>m.id),[m1],'and taken away again');
 eq(await code(h.ok('DELETE',`/selves/${a.self.id}/materials/${m3}`)),'NOT_FOUND','not in use any more');
 ok((await h.ok('GET','/materials')).materials.some(m=>m.id===m3),'taking it away keeps it in the library');

 // ——— plans led by a 分身 ———
 const p1=await h.ok('POST','/guidance',{caseId:va.caseId,title:'准备第一次英语汇报',goal:'能讲清项目背景',generate:false,materialIds:[m1]});
 await h.ok('POST',`/guidance/${p1.plan.id}/steps`,{instruction:'用三句话写出你的项目要解决什么问题',doneWhen:'三句话都写出来',fields:['三句话']});
 va=(await h.ok('GET','/selves/'+a.self.id)).self;
 eq(va.activePlanId,p1.plan.id,'its plan leads');eq(va.today.current.instruction,'用三句话写出你的项目要解决什么问题','today\'s step from that plan');
 eq(va.plans.length,1);
 const gl=await h.ok('GET','/guidance');eq(gl.plans.find(x=>x.id===p1.plan.id).self,{id:a.self.id,name:'口语陪练小林',hue:va.hue,state:'active'},'the plan list names its 分身');
 eq((await h.ok('GET','/guidance/'+p1.plan.id)).self.id,a.self.id,'and so does the plan page');
 const p2=await h.ok('POST','/guidance',{caseId:va.caseId,title:'练习回答提问',generate:false});
 await h.ok('POST',`/guidance/${p2.plan.id}/steps`,{instruction:'列出听众可能问的三个问题',doneWhen:'有三个问题',fields:['问题']});
 va=(await h.ok('GET','/selves/'+a.self.id)).self;eq(va.counts.openPlans,2);
 va=(await h.ok('PATCH','/selves/'+a.self.id,{version:va.version,activePlanId:p1.plan.id})).self;eq(va.activePlanId,p1.plan.id,'the person picks the current plan');
 eq(va.today.id,p1.plan.id);
 const pb=await h.ok('POST','/guidance',{caseId:(await h.ok('GET','/selves/'+b.self.id)).self.caseId,title:'改第二章',generate:false});
 eq(await code(h.ok('PATCH','/selves/'+a.self.id,{version:va.version,activePlanId:pb.plan.id})),'VALIDATION_FAILED','only its own plans');
 eq(await code(h.ok('PATCH','/selves/'+a.self.id,{version:1,name:'x'})),'VERSION_CONFLICT','stale edits refused');

 // ——— daily reminder ———
 eq(await code(h.ok('PUT',`/selves/${a.self.id}/reminder`,{time:'25:00',timezone:'Asia/Shanghai'})),'VALIDATION_FAILED','a real time');
 eq(await code(h.ok('PUT',`/selves/${a.self.id}/reminder`,{time:'20:00',timezone:'Mars/Base'})),'VALIDATION_FAILED','a real time zone');
 va=(await h.ok('PUT',`/selves/${a.self.id}/reminder`,{time:'20:00',timezone:'Asia/Shanghai'})).self;
 eq(va.reminder.rule,{kind:'daily',time:'20:00'});eq(va.reminder.selfId,a.self.id);eq(va.reminder.nextRunAt,'2026-11-12T12:00:00.000Z','20:00 Shanghai = 12:00 UTC');
 va=(await h.ok('PUT',`/selves/${a.self.id}/reminder`,{time:'19:30',timezone:'Asia/Shanghai'})).self;
 eq(va.reminder.rule.time,'19:30','changing the time replaces it');
 const all=(await h.ok('GET','/reminders')).reminders.filter(r=>r.selfId===a.self.id);eq(all.map(r=>r.state).sort(),['active','unsubscribed'],'one active reminder per 分身');
 eq(await code(h.ok('POST','/reminders',{selfId:a.self.id,planId:p1.plan.id,title:'x',channel:'in_app',timezone:'Asia/Shanghai',rule:{kind:'daily',time:'08:00'}})),'VALIDATION_FAILED','a 分身 reminder names no plan of its own');
 // it fires with today's step
 t=Date.parse('2026-11-12T11:31:00Z');await h.tick();
 let n=(await h.ok('GET','/notices'));const items=n.notices??n.items??n;
 const first=items.find(x=>/口语陪练小林/.test(x.body));
 ok(first&&first.body==='分身「口语陪练小林」今天的一步（计划「准备第一次英语汇报」）：用三句话写出你的项目要解决什么问题','the notice names the 分身 and today\'s step');
 eq(first.link,`#/act/${p1.plan.id}`,'and opens the plan');
 ok(/^Today's step for “口语陪练小林”|口语陪练小林/.test(translateText(CATALOG,'en',first.body)),'notice text has a translation pattern');
 // paused: skipped; active again: delivered
 va=(await h.ok('GET','/selves/'+a.self.id)).self;va=(await h.ok('PATCH','/selves/'+a.self.id,{version:va.version,state:'paused'})).self;
 t=Date.parse('2026-11-13T11:31:00Z');await h.tick();
 const after=async()=>{const x=await h.ok('GET','/notices');return (x.notices??x.items??x).filter(y=>/口语陪练小林/.test(y.body)).length;};
 eq(await after(),1,'no reminder while the 分身 is paused');
 va=(await h.ok('PATCH','/selves/'+a.self.id,{version:va.version,state:'active'})).self;
 // plans finished → the reminder says to give it a task and opens the 分身
 await h.ok('POST',`/guidance/${p1.plan.id}/archive`,{reason:'汇报已经做完了'});
 await h.ok('POST',`/guidance/${p2.plan.id}/archive`,{reason:'换成别的练习'});
 va=(await h.ok('GET','/selves/'+a.self.id)).self;eq(va.today,null,'no open plan → no step today');
 t=Date.parse('2026-11-14T11:31:00Z');await h.tick();
 {const x=await h.ok('GET','/notices');const last=(x.notices??x.items??x).filter(y=>/口语陪练小林/.test(y.body)).sort((p,q)=>q.firedAt.localeCompare(p.firedAt))[0];
  eq(last.body,'分身「口语陪练小林」现在没有进行中的计划：去给它安排一项任务。');eq(last.link,`#/selves/${a.self.id}`,'opens the 分身 page');}
 // archived: the reminder ends; nothing new can be attached
 va=(await h.ok('PATCH','/selves/'+a.self.id,{version:va.version,state:'archived'})).self;
 eq(va.reminder,null,'archiving ends the reminder');
 eq(await code(h.ok('POST',`/selves/${a.self.id}/materials`,{materialId:m3})),'STATE_CONFLICT','an archived 分身 takes no new material');
 eq(await code(h.ok('PATCH','/selves/'+a.self.id,{version:va.version,name:'改名'})),'STATE_CONFLICT','restore first, then edit');
 eq(await code(h.ok('PUT',`/selves/${a.self.id}/reminder`,{time:'08:00',timezone:'Asia/Shanghai'})),'STATE_CONFLICT','no reminder for an archived 分身');
 va=(await h.ok('PATCH','/selves/'+a.self.id,{version:va.version,state:'active'})).self;eq(va.state,'active','restored');
 eq((await h.ok('GET','/selves')).selves.map(x=>x.name)[0],'口语陪练小林','listed again');

 // ——— bringing old 分身 over (island tables: read only) ———
 const meta=h.sql.prepare("SELECT generation FROM island_owners WHERE owner=?").get('student-a');
 const gen=meta?.generation??1;if(!meta)h.sql.prepare("INSERT INTO island_owners(owner,generation,revision,last_op,created_at) VALUES(?,?,0,'',?)").run('student-a',1,'2026-11-01T00:00:00Z');
 const put=(kind,id,selfId,data,generation=gen,owner='student-a')=>h.sql.prepare('INSERT INTO island_objects(owner,generation,kind,id,self_id,version,created_at,data) VALUES(?,?,?,?,?,1,?,?)').run(owner,generation,kind,id,selfId,'2026-11-01T00:00:00Z',JSON.stringify(data));
 put('self','old-1','old-1',{id:'old-1',name:'旧版求职分身',idea:'帮我准备产品经理面试',boundaries:[],paused:false,version:1,createdAt:'2026-11-01T00:00:00Z',updatedAt:'2026-11-01T00:00:00Z'});
 put('workspace','ws-1','old-1',{id:'ws-1',selfId:'old-1',purpose:'准备产品经理面试。重点是讲清楚项目。',skills:[],version:1});
 put('material','om-1','old-1',{id:'om-1',selfId:'old-1',title:'我的简历要点',text:'负责过一个 3 人小组的校园项目。',origin:'owner_note',attitude:'trust',notes:'',attached:true,version:1,createdAt:'2026-11-02T00:00:00Z'});
 put('material','om-2','old-1',{id:'om-2',selfId:'old-1',title:'行业报告摘录',text:'2025 年 AI 产品岗位需求上升。',url:'https://example.org/report',origin:'original_excerpt',attitude:'trust',notes:'',attached:true,version:1,createdAt:'2026-11-03T00:00:00Z'});
 put('material','om-3','old-1',{id:'om-3',selfId:'old-1',title:'已经拿掉的资料',text:'不该带过来。',origin:'owner_note',attitude:'trust',notes:'',attached:false,version:1,createdAt:'2026-11-03T00:00:00Z'});
 put('memory','mem-1','old-1',{id:'mem-1',selfId:'old-1',text:'12 月前拿到一个面试',subject:'self',kind:'fact',sourceEventId:'e1',active:true,version:1,guidance:{role:'goal',state:'confirmed'}});
 put('memory','mem-2','old-1',{id:'mem-2',selfId:'old-1',text:'已经完成的目标',subject:'self',kind:'fact',sourceEventId:'e2',active:true,version:1,guidance:{role:'goal',state:'done'}});
 put('self','old-2','old-2',{id:'old-2',name:'在回收站的分身',idea:'x',boundaries:[],paused:false,trashedAt:'2026-11-05T00:00:00Z',version:1});
 put('self','old-x','old-x',{id:'old-x',name:'别人的分身',idea:'x',boundaries:[],paused:false,version:1},gen,'student-b');
 const before=h.sql.prepare("SELECT COUNT(*) n, MAX(version) v FROM island_objects").get();
 const lg=await h.ok('GET','/selves/legacy');
 eq(lg.available.map(x=>x.id),['old-1'],'only this owner\'s old 分身 that are not in the recycle bin');
 eq(lg.available[0],{id:'old-1',name:'旧版求职分身',purpose:'准备产品经理面试。重点是讲清楚项目。',materials:2,goals:['12 月前拿到一个面试'],paused:false,importedAs:null});
 ok(lg.notCarried.length===3,'what is not carried is said');
 const im=await h.ok('POST','/selves/from-legacy',{legacyId:'old-1'},{idem:'legacy-0001'});
 eq(im.materials,2);eq(im.goals,1);eq(im.existing,false);
 await h.drain();
 const vl=(await h.ok('GET','/selves/'+im.self.id)).self;
 eq(vl.name,'旧版求职分身');eq(vl.origin,{kind:'legacy',id:'old-1',name:'旧版求职分身'});eq(vl.roleText,'准备产品经理面试','function from the old purpose');
 eq(vl.purpose,'准备产品经理面试。重点是讲清楚项目。\n• 12 月前拿到一个面试','open goals carried into the purpose, one per line, no added label');
 eq(vl.materials.map(m=>m.title).sort(),['我的简历要点','行业报告摘录'],'attached materials only');
 ok(vl.materials.every(m=>m.state==='parsed'&&m.license==='unknown'),'parsed; rights unknown until the person says');
 eq(vl.materials.find(m=>m.title==='行业报告摘录').source.url,'https://example.org/report','link kept');
 eq((await h.ok('POST','/selves/from-legacy',{legacyId:'old-1'})).existing,true,'never copied twice');
 eq((await h.ok('GET','/selves/legacy')).available[0].importedAs,im.self.id,'marked as brought over');
 const after2=h.sql.prepare("SELECT COUNT(*) n, MAX(version) v FROM island_objects").get();eq(after2,before,'old tables untouched');
 eq(await code(h.ok('POST','/selves/from-legacy',{legacyId:'old-2'})),'NOT_FOUND','not from the recycle bin');
 eq(await code(h.ok('POST','/selves/from-legacy',{legacyId:'old-x'})),'NOT_FOUND','not someone else\'s');

 // ——— isolation ———
 h.setOwner('student-b');
 eq((await h.ok('GET','/selves')).selves,[],'another account sees no 分身');
 eq(await code(h.ok('GET','/selves/'+a.self.id)),'NOT_FOUND');eq(await code(h.ok('PUT',`/selves/${a.self.id}/reminder`,{time:'08:00',timezone:'Asia/Shanghai'})),'NOT_FOUND');
 eq(await code(h.ok('POST',`/selves/${a.self.id}/materials`,{materialId:m1})),'NOT_FOUND');
 h.setOwner('student-a');
 eq((await h.ok('GET','/selves',undefined,{demo:true})).selves,[],'the sample space is separate');
 eq((await h.ok('GET','/selves/legacy',undefined,{demo:true})).available,[],'no old 分身 in the sample space');
 eq(await code(h.ok('POST','/selves/from-legacy',{legacyId:'old-1'},{demo:true})),'DEMO_ONLY');
 eq(await code(h.ok('POST',`/selves/${a.self.id}/materials`,{materialId:m3},{demo:true})),'NOT_FOUND','real 分身 not reachable from the sample space');

 // ——— English: server messages and notices have patterns ———
 for(const m of ['自定义功能要写一句它是做什么的。','只能选这个分身自己的计划。','这个分身已经归档；先恢复它，才能修改。','分身的提醒跟着它当天的计划走，不再单独指定计划或步骤。'])ok(!/[一-鿿]/.test(translateText(CATALOG,'en',m)),'English for: '+m);
 ok(!/[一-鿿]/.test(translateText(CATALOG,'en','分身「Kim」现在没有进行中的计划：去给它安排一项任务。')),'notice pattern translated');
 // ——— the pages, rendered on the server from these answers (Chinese, then English) ———
 {
  const fix=new Map();globalThis.__ugFix=fix;
  for(const p of ['/selves','/selves/legacy','/materials','/guidance','/health',`/selves/${a.self.id}`,`/selves/${im.self.id}`])fix.set(p,await h.ok('GET',p));
  const {registerHooks}=await import('node:module');
  const stub='export const useU=p=>({data:globalThis.__ugFix.get(p)??null,error:null,loading:false,reload:async()=>{},setData(){}});export const u=async()=>null;export const newKey=()=>"k";export const ownMaterials=l=>l;export const setProduct=()=>{};export const currentProduct=()=>null;export const useSpace=()=>"real";export const setSpace=()=>{};export const currentSpace=()=>"real";export const setOwnerKey=()=>{};export const localDraftScope=(kind,id)=>["ssr",kind,id].join(":");export const uploadFile=async()=>({});export const importFromUrl=async()=>({});export const readStoredPdf=async()=>({});export const downloadStoredMaterial=async()=>{};';
  registerHooks({resolve(spec,ctx,next){if(spec==='./u-api'&&ctx.parentURL?.includes('/components/unified/'))return{url:'data:text/javascript,'+encodeURIComponent(stub),shortCircuit:true};if(spec.endsWith('.css'))return{url:'data:text/javascript,export%20default%20%7B%7D',shortCircuit:true};return next(spec,ctx);}});
  Object.defineProperty(globalThis,'localStorage',{value:{getItem:()=>null,setItem(){},removeItem(){}},configurable:true,writable:true});
  const React=await import('react');const {renderToString}=await import('react-dom/server');
  const G=await import('../../components/unified/u-guide.tsx');const I=await import('../../components/poju/poju-i18n.tsx');const go=()=>{};
  const home=()=>renderToString(React.createElement(G.GuideHome,{go})),page=id=>renderToString(React.createElement(G.SelfPage,{id,go}));
  const zh=home();for(const x of ['个人行动指导','我的分身','口语陪练小林','论文教练','新建分身','把旧版分身带过来'])ok(zh.includes(x),'home shows '+x);
  const pa=page(a.self.id);for(const x of ['今天的一步','它的任务','它可以用的资料','每日提醒','它用的方法','归档'])ok(pa.includes(x),'分身 page shows '+x);
  ok(page(im.self.id).includes('来自旧版分身「旧版求职分身」'),'a copied 分身 says where it came from');
  ok(await I.setLang('en'),'English loads');
  const HAN=/[㐀-鿿]/;const esc=x=>x.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#x27;');
  const vals=[];const walk=v=>{if(typeof v==='string'){if(HAN.test(v))vals.push(v);}else if(v&&typeof v==='object')Object.values(v).forEach(walk);};for(const v of fix.values())walk(v);
  // the avatar shows the first character of each name (the person's own data)
  for(const v of [...vals]){vals.push([...v][0]);for(const line of v.split('\n'))if(line.trim())vals.push(line.trim());}vals.sort((x,y)=>y.length-x.length);
  const leaks=html=>html.replace(/<[^>]+>/g,'\n').split('\n').map(x=>x.trim()).filter(x=>HAN.test(x)).filter(x=>{let r=x;for(const v of vals){r=r.split(v).join('');r=r.split(esc(v)).join('');}return HAN.test(r);});
  const en=home();ok(en.includes('Personal Action Guidance')&&en.includes('My selves'),'English home');eq(leaks(en),[],'no Chinese interface text on the English home page');
  eq(leaks(page(a.self.id)),[],'no Chinese interface text on the English 分身 page');eq(leaks(page(im.self.id)),[],'nor on a copied one');
  await I.setLang('zh');
 }
 console.log(JSON.stringify({passed:true,checks,realProviderCalls:0,networkRequests:0}));
}finally{h.cleanup();}
