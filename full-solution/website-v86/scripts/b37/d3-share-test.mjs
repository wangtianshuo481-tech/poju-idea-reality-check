// v3 D3 教学 Skill 制作 (2026-11-14), second batch: sharing a fixed version with named learners (授权对象, 隔离, 撤权;
// M-T05). The author grants one recipient account the right to open (and start) one published version, with only the
// chosen materials, until a date; publishing and granting are separate acts. The recipient sees it, opens it while
// the grant lives, and starting makes a frozen copy in their own space plus a plan. Two recipients are isolated from
// each other and from the author. Revoking or expiry stops future reads and starts and stops the copy's steps; the
// recipient's own work stays theirs. Synthetic accounts in the test host only: the owner-only deployment lets no other
// account sign in. In-memory database, synthetic clock, no model, no network.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createUnifiedHost} from '../b34/unified-host.mjs';

let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
let t=Date.parse('2026-11-14T06:00:00Z');const clock={now:()=>t};
const h=await createUnifiedHost({owner:'author-a',clock});
const {commit,get}=await import('../../lib/server/unified/db.ts');
const ctx=(owner='author-a')=>({db:h.db,owner,account:owner,demo:false,lang:'zh',env:{},requestId:'t',now:clock.now});
const put=async(kind,id,data,state='',extra={},owner='author-a')=>{await commit(ctx(owner),{create:[{kind,id,data,state,...extra}]});return id;};
const version=(id,g,state='published',owner='author-a')=>put('skill_version',id,{skillId:g.skill_id,version:g.version,guidance:g,contentHash:'h-'+id,publishedAt:new Date(t).toISOString(),testRunIds:[],state,withdrawn:null,disabled:null,changelog:g.changelog,system:false},state,{},owner);
const code=x=>x.body?.error?.code;
const B={owner:'learner-b'},C={owner:'learner-c'};
const sample=JSON.parse(readFileSync(new URL('../../examples/unified/sample-guidance-skill.json',import.meta.url),'utf8'));
const g1={...sample,version:'1.0.0',materials:[{id:'m-open',title:'公开讲义',rights:'own_work',shareable:true,excerpt:'可以分享的讲义摘录'},{id:'m-private',title:'内部记录',rights:'own_work',shareable:false,excerpt:'只给自己看的记录'}],entries:{advanced:sample.steps.at(-1).id}};
const day=n=>new Date(t+n*86_400_000).toISOString();
try{
 await version('v1',g1);
 // ——— the author grants ———
 const body={recipient:'learner-b',purpose:'课程第 3 周练习',allowStart:true,materialIds:['m-open'],expiresAt:day(30)};
 eq(code(await h.http('POST','/skill-versions/v1/grants',{...body,recipient:'author-a'},{idem:'gr-self-0001'})),'VALIDATION_FAILED','not to oneself');
 eq(code(await h.http('POST','/skill-versions/v1/grants',{...body,materialIds:['m-private']},{idem:'gr-priv-0001'})),'VALIDATION_FAILED','a material not marked shareable cannot be granted');
 eq(code(await h.http('POST','/skill-versions/v1/grants',{...body,expiresAt:day(-1)},{idem:'gr-past-0001'})),'VALIDATION_FAILED','an expiry in the past is refused');
 eq(code(await h.http('POST','/skill-versions/v1/grants',{...body,expiresAt:day(400)},{idem:'gr-long-0001'})),'VALIDATION_FAILED','at most a year');
 eq(code(await h.http('POST','/skill-versions/v1/grants',body)),'VALIDATION_FAILED','granting needs an idempotency key');
 const gb=(await h.ok('POST','/skill-versions/v1/grants',body,{idem:'gr-b-000001'})).grant;
 eq((await h.ok('POST','/skill-versions/v1/grants',body,{idem:'gr-b-000001'})).grant.id,gb.id,'same key → the same grant');
 eq([gb.status,gb.allowedActions,gb.materialIds],['active',['open','start'],['m-open']],'an active grant to open and start, with one material');
 eq((await h.ok('GET','/skill-versions/v1/grants')).grants.map(x=>x.id),[gb.id],'the author lists it');
 eq(code(await h.http('POST','/skill-versions/v1/grants',body,{idem:'gr-demo-0001',demo:true})),'DEMO_ONLY','the sample space shares nothing');
 // ——— the recipient sees it; nobody else does ———
 const sb=await h.ok('GET','/shared-skills',undefined,B);eq(sb.shared.map(x=>[x.id,x.status,x.copyId]),[[gb.id,'active',null]],'the recipient sees what was shared');
 eq((await h.ok('GET','/shared-skills',undefined,C)).shared,[],'another learner sees nothing');
 eq((await h.ok('GET','/shared-skills')).shared,[],'the author\'s own list of shared-with-me is empty');
 eq(code(await h.http('GET','/shared-skills/'+gb.id,undefined,C)),'NOT_FOUND','another learner cannot open it by id');
 eq(code(await h.http('GET','/skill-versions/v1/lesson',undefined,B)),'NOT_FOUND','nor reach the author\'s version directly');
 const vb=await h.ok('GET','/shared-skills/'+gb.id,undefined,B);
 eq([vb.available,vb.lesson.title,vb.lesson.materials.map(m=>m.id)],[true,g1.title,['m-open']],'the recipient opens it, with only the granted material');
 ok(!JSON.stringify(vb).includes('只给自己看的记录'),'the material not granted is not sent at all');
 eq(vb.lesson.entries.map(x=>x.kind),['blank','advanced'],'with the author\'s starting points');
 // ——— starting: a frozen copy and a plan in the recipient's own space ———
 eq(code(await h.http('POST','/shared-skills/'+gb.id+'/start',{entry:'advanced'},{...C,idem:'st-c-000001'})),'NOT_FOUND','another learner cannot start it');
 const pb=await h.ok('POST','/shared-skills/'+gb.id+'/start',{entry:'advanced'},{...B,idem:'st-b-000001'});
 eq((await h.ok('POST','/shared-skills/'+gb.id+'/start',{entry:'advanced'},{...B,idem:'st-b-000001'})).plan.id,pb.plan.id,'same key → the same plan');
 const copy=await get(ctx('learner-b'),'skill_version','sv-'+gb.id);
 ok(copy&&copy.data.sharedFrom.grantId===gb.id&&copy.data.guidance.materials.map(m=>m.id).join()==='m-open','the copy lives in the recipient\'s space, materials cut to the grant');
 const PB=await h.ok('GET','/guidance/'+pb.plan.id,undefined,B);
 eq(PB.plan.entry,'advanced','the plan starts where the recipient chose');
 eq(code(await h.http('GET','/guidance/'+pb.plan.id)),'NOT_FOUND','the author cannot read the recipient\'s plan');
 eq(code(await h.http('GET','/guidance/'+pb.plan.id,undefined,C)),'NOT_FOUND','nor can another learner');
 const cur=PB.steps.find(s=>s.id===PB.plan.currentStepId);
 const fields=Object.fromEntries(cur.artifact.fields.map(f=>[f,'学员自己的作品：'+f+' 的内容写在这里，足够长']));
 const at1=await h.http('POST','/guidance/'+pb.plan.id+'/attempts',{stepId:cur.id,fields},{...B,idem:'at-b-000001'});
 ok(at1.status<300,'the recipient can hand in work while the grant lives ('+at1.status+' '+(at1.body?.error?.code??'')+')');
 eq((await h.ok('GET','/shared-skills/'+gb.id,undefined,B)).copyId,'sv-'+gb.id,'the shared view links to the recipient\'s own copy and progress');
 eq((await h.ok('GET','/skill-versions/sv-'+gb.id+'/lesson',undefined,B)).mine.map(x=>x.id),[pb.plan.id],'the copy\'s entry page shows the recipient\'s plan');
 eq(code(await h.http('POST','/skill-versions/sv-'+gb.id+'/grants',{...body,recipient:'learner-c'},{...B,idem:'gr-reshare-01'})),'FORBIDDEN','a recipient cannot share it on');
 eq(code(await h.http('GET','/skill-versions/sv-'+gb.id+'/export',undefined,B)),'FORBIDDEN','nor export it');
 // ——— a grant to open only ———
 const gc=(await h.ok('POST','/skill-versions/v1/grants',{...body,recipient:'learner-c',allowStart:false,materialIds:[]},{idem:'gr-c-000001'})).grant;
 eq((await h.ok('GET','/shared-skills/'+gc.id,undefined,C)).lesson.materials,[],'open-only, without materials');
 eq(code(await h.http('POST','/shared-skills/'+gc.id+'/start',{},{...C,idem:'st-c-000002'})),'FORBIDDEN','an open-only grant does not allow starting');
 // ——— revoking ———
 eq((await h.ok('POST','/skill-grants/'+gb.id+'/revoke',{reason:'课程结束'})).grant.status,'revoked','the author revokes');
 eq(code(await h.http('POST','/skill-grants/'+gb.id+'/revoke',{},B)),'NOT_FOUND','the recipient cannot revoke (or see) the author\'s record');
 const after=await h.ok('GET','/shared-skills/'+gb.id,undefined,B);
 eq([after.grant.status,after.grant.revokeReason,after.available,after.lesson],['revoked','课程结束',false,null],'after revoking nothing of the version is sent');
 eq(code(await h.http('POST','/shared-skills/'+gb.id+'/start',{},{...B,idem:'st-b-000002'})),'STATE_CONFLICT','and nothing new starts');
 const PB2=await h.ok('GET','/guidance/'+pb.plan.id,undefined,B);
 ok(PB2.steps.filter(s=>s.ref.skillVersionId==='sv-'+gb.id).every(s=>s.methodStopped),'the copy\'s steps stop');
 eq(PB2.steps.find(s=>s.id===cur.id).attempts.length,1,'the work already handed in stays the recipient\'s');
 const nxt=PB2.steps.find(s=>s.ref.skillVersionId==='sv-'+gb.id&&s.state!=='completed'&&!s.skipped&&s.id!==cur.id)??PB2.steps.find(s=>s.id===cur.id);
 eq(code(await h.http('POST','/guidance/'+pb.plan.id+'/attempts',{stepId:nxt.id,fields},{...B,idem:'at-b-000002'})),'STATE_CONFLICT','new work on the copy\'s steps is refused');
 eq((await h.ok('GET','/skill-versions/sv-'+gb.id+'/lesson',undefined,B)).action,'unavailable','its entry page offers nothing');
 eq(code(await h.http('POST','/guidance',{title:'x',skillVersionId:'sv-'+gb.id,generate:false},{...B,idem:'st-b-000003'})),'STATE_CONFLICT','not even through the copy');
 // 2026-11-16 (walk): access follows the permission as it stands now — shared again, the same copy goes on under the new
 // share (the recipient's plan continues); that share withdrawn too, it stops again
 // (review) a share that does not give the copy's material does not revive it (a fresh start would take the new cut)
 const grLess=(await h.ok('POST','/skill-versions/v1/grants',{...body,materialIds:[],expiresAt:day(30)},{idem:'gr-less-00001'})).grant;
 ok((await h.ok('GET','/guidance/'+pb.plan.id,undefined,B)).steps.filter(s=>s.ref.skillVersionId==='sv-'+gb.id).every(s=>s.methodStopped),'shared again without the material the copy holds: the copy stays stopped');
 await h.ok('POST','/skill-grants/'+grLess.id+'/revoke',{reason:'少了资料'});
 const gr2=(await h.ok('POST','/skill-versions/v1/grants',{...body,expiresAt:day(30)},{idem:'gr-again-0001'})).grant;
 ok((await h.ok('GET','/guidance/'+pb.plan.id,undefined,B)).steps.filter(s=>s.ref.skillVersionId==='sv-'+gb.id).every(s=>!s.methodStopped),'shared again: the same copy goes on');
 ok((await h.http('POST','/guidance/'+pb.plan.id+'/attempts',{stepId:nxt.id,fields},{...B,idem:'at-b-000003'})).status<300,'and new work is taken again');
 await h.ok('POST','/skill-grants/'+gr2.id+'/revoke',{reason:'再次撤回'});
 ok((await h.ok('GET','/guidance/'+pb.plan.id,undefined,B)).steps.filter(s=>s.ref.skillVersionId==='sv-'+gb.id).every(s=>s.methodStopped),'withdrawn again: it stops again');
 // ——— expiry ———
 const gx=(await h.ok('POST','/skill-versions/v1/grants',{...body,expiresAt:new Date(t+3_600_000).toISOString()},{idem:'gr-x-000001'})).grant;
 ok((await h.ok('GET','/shared-skills/'+gx.id,undefined,B)).available,'a short grant is open');
 t+=2*3_600_000;
 eq((await h.ok('GET','/shared-skills/'+gx.id,undefined,B)).grant.status,'expired','after its date it has expired');
 eq((await h.ok('GET','/shared-skills/'+gx.id,undefined,B)).lesson,null,'and sends nothing');
 // ——— the author withdraws the version: nothing new starts from a live grant either ———
 const gy=(await h.ok('POST','/skill-versions/v1/grants',{...body,expiresAt:day(30)},{idem:'gr-y-000001'})).grant;
 const v1=await get(ctx(),'skill_version','v1');await commit(ctx(),{change:[{rec:v1,state:'withdrawn',data:{...v1.data,state:'withdrawn',withdrawn:{reason:'改版',at:new Date(t).toISOString(),alternativeVersionId:null}}}]});
 eq((await h.ok('GET','/shared-skills/'+gy.id,undefined,B)).available,false,'a withdrawn version is no longer offered');
 eq(code(await h.http('POST','/shared-skills/'+gy.id+'/start',{},{...B,idem:'st-b-000004'})),'STATE_CONFLICT','and starts nothing');
 eq(code(await h.http('POST','/skill-versions/v1/grants',{...body,expiresAt:day(30)},{idem:'gr-z-000001'})),'STATE_CONFLICT','and cannot be shared any more');
 await h.ok('POST','/skill-grants/'+gy.id+'/revoke',{reason:'课程结束'});
 // ——— after the D3 sharing review ———
 eq(code(await h.http('POST','/skill-versions/sv-'+gb.id+'/github/preview',{repo:'someone/skills'},B)),'FORBIDDEN','a copy cannot be published to GitHub');
 eq((await h.ok('GET','/skill-versions/sv-'+gb.id,undefined,B)).guidance,null,'after revoking, the copy no longer shows the author content');
 eq(code(await h.http('POST','/skill-installs',{skillVersionId:'sv-'+gb.id,purpose:'再装一次'},{...B,idem:'inst-b-0001'})),'STATE_CONFLICT','nor can it be installed');
 ok(!(await h.ok('GET','/library',undefined,B)).versions.some(x=>x.id==='sv-'+gb.id&&x.installable),'nor is it offered as installable');
 // the copy carries nothing of the author's private records
 const v2data={skillId:g1.skill_id,version:'2.0.0',guidance:{...g1,version:'2.0.0'},contentHash:'h-v2',publishedAt:new Date(t).toISOString(),testRunIds:[],state:'published',withdrawn:null,disabled:null,changelog:'',system:false,
  stripped:[{title:'PRIVATE-TITLE 内部记录'}],group:['同组成员甲'],github:[{repo:'author/private-repo',url:'https://github.com/author/private-repo'}],authorStatement:'作者自己的声明'};
 await put('skill_version','v2',v2data,'published');
 const g2=(await h.ok('POST','/skill-versions/v2/grants',{...body,expiresAt:day(30)},{idem:'gr-v2-000001'})).grant;
 const p2=await h.ok('POST','/shared-skills/'+g2.id+'/start',{},{...B,idem:'st-b-v2-0001'});
 const copy2=await get(ctx('learner-b'),'skill_version','sv-'+g2.id);
 eq(['stripped','group','github','authorStatement'].filter(k=>k in copy2.data),[],'the copy is built from an allow-list: no private fields of the author');
 // the author's own disable reaches the recipient's copy; a withdraw lets what started go on
 const v2=await get(ctx(),'skill_version','v2');await commit(ctx(),{change:[{rec:v2,state:'disabled',data:{...v2.data,state:'disabled',disabled:{reason:'安全问题',at:new Date(t).toISOString()}}}]});
 const P2=await h.ok('GET','/guidance/'+p2.plan.id,undefined,B);
 ok(P2.steps.filter(s=>s.ref.skillVersionId==='sv-'+g2.id).every(s=>s.methodStopped),'after the author disables the version, the copy steps stop');
 const st2=P2.steps.find(s=>s.id===P2.plan.currentStepId);
 eq(code(await h.http('POST','/guidance/'+p2.plan.id+'/attempts',{stepId:st2.id,fields:Object.fromEntries(st2.artifact.fields.map(f=>[f,'学员的作品内容足够长']))},{...B,idem:'at-b-v2-0001'})),'STATE_CONFLICT','and new work on them is refused');
 // restoring an account file brings back no grants and no copies
 const exp=await h.ok('GET','/account/export',undefined,B);
 const cp=exp.records.find(r=>r.kind==='skill_version'&&r.id==='sv-'+g2.id);
 ok(cp&&cp.data.sharedCopy&&!cp.data.guidance&&!JSON.stringify(cp).includes('author-a'),'the export keeps only what the copy was, not the author content or login');
 const forged={...exp,records:[...exp.records,{kind:'skill_share_grant',id:'forged-grant-1',parent_id:'v1',case_id:'',version:1,state:'active',created_at:exp.exportedAt,updated_at:exp.exportedAt,deleted_at:null,data:{skillVersionId:'v1',recipient:'learner-c'}},
  {kind:'skill_version',id:'own-looking-copy',parent_id:'',case_id:'',version:1,state:'published',created_at:exp.exportedAt,updated_at:exp.exportedAt,deleted_at:null,data:{...copy2.data}}]};
 const pv=await h.ok('POST','/account/import-preview',forged,{owner:'learner-x'});
 eq(pv.sharedDropped,4,'the import leaves out grants and copies (the two exported copies, the forged grant and the forged copy)');
  console.log(JSON.stringify({passed:true,checks,realProviderCalls:0,networkRequests:0}));
}finally{h.cleanup();}
