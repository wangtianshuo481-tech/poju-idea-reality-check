// 2026-11-10 关于我 inside 破局AI: the exact requests components/poju/poju-me.tsx sends — create a self, write a goal and a
// reality note (owner's own sentence first, then the confirmed goal from it), add pasted materials, edit, remove a goal,
// take a material out, trash and restore — and what a new task would then bring in. No AI call anywhere on that page.
// Also: no 破局AI page links out to the old interface any more. Isolated database, no model.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createIslandHost} from '../island-test-host.mjs';
let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++},ok=(v,m)=>{assert.ok(v,m);checks++};
const op=x=>({generation:1,operationId:crypto.randomUUID(),...x});
let calls=0;
const h=await createIslandHost({owner:'b31-about-me',caller:async()=>{calls++;throw Error('关于我 must not call the model');}});
const req=async(method,path,body,status=200)=>{const r=await h.http(method,path,body),v=await r.json();eq(r.status,status,method+' '+path+' '+JSON.stringify(v.error));return v;};
const world=()=>req('GET','/world');
const preview=id=>req('GET',`/temporary-task-self-preview?generation=1&selfId=${id}`);
try{
 // create, exactly as the page does (no outfit, no skills)
 const made=await req('POST','/workspaces',op({profileId:null,profileVersion:null,name:'求职中的我',idea:'2027 届硕士，想做用户研究。',place:'atelier',color:'#244E91',purpose:'找到第一份用户研究工作',situationTags:[],situationText:'',situationKind:'real',publicTopics:[],publicKeywords:'',publicKeywordConsent:false,autoResearch:false,customSkills:[],skills:[]}));
 const S=made.self,W=made.workspace;ok(S.id&&W.selfId===S.id,'the self and its notebook are created together');
 // a goal with a deadline, and a reality note: the owner's sentence is saved first, the confirmed item points to it
 const addItem=async(role,text,deadline)=>{const note=await req('POST',`/workspaces/${W.id}/notes`,op({baseVersion:W.version,text}));eq(note.event.type,'user','the sentence is saved as the owner\'s own words');
  return (await req('POST','/memories',op({selfId:S.id,sourceEventId:note.event.id,text,subject:'self',kind:role==='goal'?'preference':'fact',guidance:{role,state:'confirmed',...deadline?{deadline}:{}}}))).memory;};
 const goal=await addItem('goal','2027 年 3 月底前拿到用户研究岗位的 offer','2027-03-31');
 const real=await addItem('observation','每天能用来求职的时间大约 25 分钟');
 // pasted materials
 const m1=(await req('POST','/materials',op({selfId:S.id,title:'投递记录',text:'近两个月投了 12 个岗位，0 个面试。',attitude:'reference',notes:''}))).material;
 const m2=(await req('POST','/materials',op({selfId:S.id,title:'简历',text:'没有实习经历。没有作品集。',attitude:'reference',notes:''}))).material;
 ok(m1.attached&&m2.attached,'a material added here is attached to the self');
 let p=(await preview(S.id)).scope;
 eq(p.goals.map(g=>[g.text,g.used,g.deadline]),[['2027 年 3 月底前拿到用户研究岗位的 offer',true,'2027-03-31'],['每天能用来求职的时间大约 25 分钟',true,null]],'a new task would bring the goal (with its deadline) and the reality note');
 eq(p.materials.map(x=>x.title).sort(),['投递记录','简历'],'and both materials');
 // edit name and setting
 const edited=(await req('PATCH',`/selves/${S.id}`,op({baseVersion:S.version,name:'求职的我',idea:'2027 届人机交互硕士，想做用户研究。'}))).self;
 eq([edited.name,edited.idea],['求职的我','2027 届人机交互硕士，想做用户研究。'],'name and setting are edited in place');
 // remove a goal, take a material out (neither is deleted)
 await req('PATCH',`/memories/${real.id}`,op({baseVersion:real.version,active:false}));
 await req('PATCH',`/materials/${m2.id}`,op({baseVersion:m2.version,attached:false}));
 p=(await preview(S.id)).scope;
 eq([p.goals.map(g=>g.text),p.materials.map(x=>x.title)],[['2027 年 3 月底前拿到用户研究岗位的 offer'],['投递记录']],'a removed item is no longer brought into new tasks');
 let w=await world();ok(w.materials.some(x=>x.id===m2.id&&!x.attached)&&w.memories.some(x=>x.id===real.id&&x.active===false),'removing keeps the record; it only stops being used');
 // trash and restore
 const cur=w.selves.find(x=>x.id===S.id);
 await req('POST',`/selves/${S.id}/trash`,op({baseVersion:cur.version}));
 w=await world();ok(!w.selves.some(x=>x.id===S.id)&&(w.trashedSelves??[]).some(x=>x.id===S.id),'a trashed self leaves the list and shows in the bin');
 await req('POST',`/selves/${S.id}/restore`,op({baseVersion:w.trashedSelves.find(x=>x.id===S.id).version}));
 w=await world();ok(w.selves.some(x=>x.id===S.id&&x.name==='求职的我'),'restore brings it back as it was');
 eq(calls,0,'nothing on 关于我 calls the model');
 // no page of 破局AI links out to the old interface
 const dir=new URL('../../components/poju/',import.meta.url);
 for(const f of ['poju-app.tsx','poju-me.tsx','poju-about.tsx','poju-workspace.tsx','poju-guide.tsx','poju-draft.tsx']){const s=readFileSync(new URL(f,dir),'utf8');ok(!s.includes('href="/classic"')&&!s.includes('完整版'),f+' does not send the owner to the old interface');}
 const app=readFileSync(new URL('poju-app.tsx',dir),'utf8');
 ok(/href="#\/me"[^>]*>\{t\('关于我'\)\}</.test(app)&&app.includes("if(h==='#/me')return{page:'me'}"),'关于我 is a page of 破局AI itself');
 console.log(JSON.stringify({passed:true,checks,providerCalls:calls}));
}finally{await h.close?.();h.cleanup?.();}
