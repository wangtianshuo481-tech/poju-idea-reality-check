// Batch 2 follow-up: a goal change preview names the kept drafts (manuscripts) that will
// become read-only ("仅供回看") once the change is saved, using the product's own
// dependency closure on the would-be goal versions. Checked against the real result.
// Actual HTTP + isolated SQLite + synthetic provider; synthetic data only.
import assert from 'node:assert/strict';
import {createIslandHost} from '../island-test-host.mjs';
import {verifyIslandBackup} from '../verify-island-backup.mjs';

let checks=0,calls=0;
const eq=(a,b,m)=>{assert.deepEqual(a,b,m===undefined?undefined:String(m));checks++;},ok=(v,m)=>{assert.ok(v,m===undefined?undefined:String(m));checks++;};
const op=x=>({generation:1,operationId:crypto.randomUUID(),...x});
const reply=text=>({status:'completed',usage:{input_tokens:10,output_tokens:10,total_tokens:20},output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({blocks:[{kind:'paragraph',text,sourceIds:[],segmentIds:[],grounding:{kind:'inference',quotes:[]}}],nextActions:[]})}]}]});
const h=await createIslandHost({owner:'b14-goal-change-drafts',caller:async()=>{calls++;return reply(`合成回复第${calls}条：按现有目标给出安排。`);}});
const req=async(method,path,body,status=200)=>{const r=await h.http(method,path,body),v=await r.json();eq(r.status,status,method+' '+path+' '+JSON.stringify(v.error));return v;};
const world=()=>req('GET','/world');
try{
 const S=(await req('POST','/selves',op({name:'合成升学分身',idea:'合成目标：申请研究生'}))).self;
 const T=(await req('POST','/selves',op({name:'合成工作分身',idea:'合成目标：工作安排'}))).self;
 const talk=async(self,text)=>{const live=(await world()).selves.find(x=>x.id===self.id);const run=(await req('POST','/runs',op({selfId:self.id,baseVersion:live.version,kind:'talk',text,materialIds:[],capabilityPolicy:'none'}))).run;if(run.status==='ready')await req('POST',`/runs/${run.id}/advance`,op({expectedIndex:0}));const w=await world();return {run,user:w.events.find(e=>e.runId===run.id&&e.type==='user'),speech:w.events.find(e=>e.runId===run.id&&e.type==='speech')};};
 const goal=async(self,source,text,guidance)=>{const kind=guidance.state==='unknown'?'hypothesis':guidance.state==='considering'?'consideration':guidance.role==='observation'?'fact':guidance.role==='goal'?'preference':'consideration';return (await req('POST','/memories',op({selfId:self.id,sourceEventId:source.id,text,subject:guidance.state==='unknown'?'unknown':'self',kind,guidance}))).memory;};
 const keep=async(self,event,title)=>(await req('POST',`/selves/${self.id}/manuscripts`,op({eventId:event.id,title,designation:'kept'}))).manuscript;
 const drafts=async self=>{const v=await req('GET',`/selves/${self.id}/manuscripts`);const list=v.items??v.manuscripts;assert.ok(Array.isArray(list),'manuscript list: '+Object.keys(v));return list;};
 const usable=async self=>(await drafts(self)).filter(d=>!d.readOnly&&d.canContinue).map(d=>d.id);
 const stored=async self=>JSON.stringify((await drafts(self)).map(d=>[d.id,d.title,d.version,d.currentRevisionId,d.snippet]));

 // S: two separate source messages, two goals; drafts from replies that did and did not rely on them.
 const a=await talk(S,'我在考虑申请人机交互硕士。');const early=await keep(S,a.speech,'申请想法的第一次回复');
 const b=await talk(S,'我每周学Python三小时。');const pyEarly=await keep(S,b.speech,'Python习惯的第一次回复');
 const G1=await goal(S,a.user,'考虑申请人机交互硕士',{role:'goal',state:'considering'});
 const G2=await goal(S,b.user,'每周学Python三小时',{role:'next_step',state:'confirmed'});
 const plan=await talk(S,'帮我看看这周怎么安排。');const weekly=await keep(S,plan.speech,'本周学习与作品集安排（给自己看的长标题版本）');
 const plan2=await talk(S,'再帮我列一个下周的。');let nextWeek=await keep(S,plan2.speech,'下周安排');
 nextWeek=(await req('POST',`/selves/${S.id}/manuscripts/${nextWeek.id}/edit`,op({baseVersion:nextWeek.version,revisionId:nextWeek.currentRevisionId,content:'下周安排（我自己改过）：周二、周四晚上各一小时。'}))).manuscript;
 ok(nextWeek.revisions.length===2&&nextWeek.revisions[1].editor==='owner','owner edit is a new revision of the same reply');
 // T: another Self with its own goal and draft.
 const t=await talk(T,'我的工作每周有固定加班。');await goal(T,t.user,'每周固定加班',{role:'temporary',state:'confirmed',expiresAt:new Date(Date.now()+30*86400000).toISOString()});
 const tr=await talk(T,'这周加班怎么排？');const other=await keep(T,tr.speech,'工作分身的稿');
 const news=await talk(S,'公司给了我调岗机会，今年先不申请了，Python也先暂停。');
 const usableS=await usable(S),usableT=await usable(T);
 eq(usableS.length,4,'all four S drafts usable before');ok(usableT.includes(other.id));

 // 1. Pause only (goal version changes): drafts from replies that relied on G2 — not the earlier ones.
 const pause=[{memoryId:G2.id,baseVersion:G2.version,action:'pause',reason:'先暂停'}];
 let r=await req('POST','/guidance/changes/preview',{generation:1,selfId:S.id,triggerEventId:news.user.id,items:pause});
 eq(r.preview.affectedManuscripts,[{manuscriptId:weekly.id,title:weekly.title},{manuscriptId:nextWeek.id,title:'下周安排'}],'pause: drafts from replies using that goal version, owner-edited one included, creation order');
 // 2. Cancel G1 as well: the source message of G1 is withdrawn too, so its first reply's draft is listed; Python's first reply is not.
 const items=[{memoryId:G1.id,baseVersion:G1.version,action:'cancel',reason:'今年先不申请'},...pause];
 const body={generation:1,selfId:S.id,triggerEventId:news.user.id,items};
 const before=await stored(S);
 r=await req('POST','/guidance/changes/preview',body);const pv=r.preview;
 eq(pv.affectedManuscripts.map(x=>x.manuscriptId),[early.id,weekly.id,nextWeek.id],'cancel adds the draft from the withdrawn source message');
 ok(!pv.affectedManuscripts.some(x=>x.manuscriptId===pyEarly.id),'draft unrelated to the changed versions not listed');
 ok(!pv.affectedManuscripts.some(x=>x.manuscriptId===other.id),'another Self\'s draft not listed');
 const w=pv.warnings.find(x=>x.code==='affected_manuscripts');
 ok(w&&w.text.startsWith('采用后，3份保留稿会变为仅供回看')&&w.text.includes('「申请想法的第一次回复」')&&w.text.includes('原文保留'),'warning names drafts and says text is kept');
 ok(w.text.includes('「本周学习与作品集安排（给自己看的长标题版…」'),'long titles are shortened in the note');
 ok(w.text.length<=240);
 eq(await stored(S),before,'preview writes nothing');eq(await usable(S),usableS,'preview changes no draft state');

 // 3. Keep-all: nothing listed.
 r=await req('POST','/guidance/changes/preview',{...body,items:items.map(i=>({memoryId:i.memoryId,baseVersion:i.baseVersion,action:'keep',reason:'不变'}))});
 eq(r.preview.affectedManuscripts,undefined);ok(!r.preview.warnings.some(x=>x.code==='affected_manuscripts'),'keep-all lists no drafts');

 // 4. A draft kept after the preview changes the proposal: the old preview cannot be adopted.
 const plan3=await talk(S,'第三周呢？');const third=await keep(S,plan3.speech,'第三周安排');
 r=await req('POST','/guidance/changes',op({...body,proposalHash:pv&&(await req('POST','/guidance/changes/preview',{...body,items:pause})).proposalHash,decision:'adopt'}),409);eq(r.error.code,'goal_change_changed','a different preview is refused');
 const stale=await req('POST','/guidance/changes/preview',body);ok(stale.preview.affectedManuscripts.some(x=>x.manuscriptId===third.id),'new draft now listed');

 // 5. Adopt: exactly the listed drafts become read-only; text and versions unchanged; T untouched.
 const listed=stale.preview.affectedManuscripts.map(x=>x.manuscriptId),usable2=await usable(S),stored2=await stored(S);
 r=await req('POST','/guidance/changes',op({...body,proposalHash:stale.proposalHash,decision:'adopt'}));
 eq(r.goalChange.status,'adopted');eq(r.goalChange.affectedManuscripts.map(x=>x.manuscriptId),listed,'record keeps the listed drafts');
 const nowUsable=await usable(S);
 eq(usable2.filter(id=>!nowUsable.includes(id)).sort(),[...listed].sort(),'the drafts that actually became read-only are exactly the listed ones');
 ok(nowUsable.includes(pyEarly.id),'unlisted draft stays usable');eq(await usable(T),usableT,'other Self unaffected');
 eq(await stored(S),stored2,'no draft text, title or version changed');
 const ro=(await drafts(S)).find(d=>d.id===weekly.id);ok(ro.readOnly&&ro.restriction.includes('仅供回看'),'listing explains read-only');

 // 6. Backup v23 restores the record; an emptied list is refused by the schema.
 const backup=await req('GET','/export');eq(backup.version,23);
 ok(backup.data.guidanceChanges.some(c=>c.affectedManuscripts?.length===listed.length),'record exported');
 ok((await verifyIslandBackup(backup)).passed,'backup restores');
 const bad=structuredClone(backup);bad.data.guidanceChanges.find(c=>c.affectedManuscripts).affectedManuscripts=[];r=await req('POST','/import',op({backup:bad}),400);ok(['invalid_input','backup_goal_change'].includes(r.error.code),'empty list is refused at import: '+r.error.code);
 console.log(JSON.stringify({passed:true,checks,syntheticProviderCalls:calls,realProviderCalls:0,productionWrites:0,scope:'Goal change preview lists the kept drafts that will become read-only (product closure evaluated on would-be goal versions): pause vs cancel (withdrawn source message), owner-edited drafts, unrelated and other-Self drafts excluded, keep-all none; preview writes nothing; stale preview refused; after adoption exactly the listed drafts became read-only with text unchanged; backup v23 restore.'}));
}finally{h.cleanup();}
