// Student, exploration and creator views share one workspace. Older entry paths open that same workspace with a
// different initial view. Existing origins and calendar links remain compatible with earlier saved material records.
// In-memory database, synthetic clock; no network, no model.
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {createUnifiedHost} from '../b34/unified-host.mjs';

let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
const code=async p=>{try{await p;return 'ok';}catch(e){return e.code??('ERR '+e.message);}};
const root=new URL('../../',import.meta.url);const read=p=>readFileSync(new URL(p,root),'utf8');

// ——— 1. pages and links ———
const P=await import('../../components/products/product-context.ts');
for(const [h,o] of [['','any'],['#/','any'],['#/settings/usage','any'],['#/settings','any'],
 ['#/explore','poju'],['#/explore/r1','poju'],['#/methods','poju'],
 ['#/studio','teach'],['#/studio/s1','teach'],['#/review-demo','teach'],['#/trial/p1','teach'],
 ['#/act','selves'],['#/act/p1','selves'],['#/selves/x1','selves'],['#/inbox','selves'],['#/library','selves'],
 ['#/japan/outreach','selves'],['#/shared/s1?japanPlan=p1','selves'],['#/learn/v1','selves'],
 ['#section','any'],['#/settings?x=1','any'],
 ['#/ask','all'],['#/decide','all'],['#/me','all'],['#/plaza','all'],['#/task/t1','all'],['#/explorer','all']])eq(P.ownerOf(h),o,'owner of '+(h||'(empty)'));
eq(Object.keys(P.PRODUCTS),['poju','teach','selves'],'three products');
eq(Object.values(P.PRODUCTS).map(p=>p.path),['/poju','/teach','/selves'],'their addresses');
eq(Object.values(P.PRODUCTS).map(p=>p.name),['破局探索','教学 Skill 制作','个人行动指导'],'the v3 functional names');

// ——— 2. page files and launchers ———
for(const [f,initial] of [['app/page.tsx','<Workspace/>'],['app/poju/page.tsx','initialHash="#/explore"'],['app/teach/page.tsx','initialHash="#/studio"'],['app/selves/page.tsx','initialHash="#/act"']])ok(read(f).includes('workspace-shell')&&read(f).includes(initial),f+' opens the shared workspace');
ok(!existsSync(new URL('components/products/product-chooser.tsx',root)),'the product chooser is gone');
ok(read('app/all/page.tsx').includes('poju-app'),'saved links to the earlier workspace keep working');
ok(read('components/poju/poju-app.tsx').includes('return_to=%2Fall"'),'the combined workspace signs in back to /all');
const start=read('scripts/start-app.mjs');ok(/--app=/.test(start)&&start.includes('const known = Object.hasOwn(APPS, app);')&&start.includes('const page = url + (known ? app : "")'),'the launcher opens a chosen product');
ok(start.includes('"poju", "teach", "selves"')||start.includes('["", "poju", "teach", "selves"]'),'the launcher prepares all three pages');
// The Windows launchers are supplied by the distribution bundle, which is outside the hosted site checkout.
for(const [f,a] of [['启动破局AI.cmd','poju'],['启动教学制作台.cmd','teach'],['启动分身指导.cmd','selves']]){
 const launcher=new URL('../'+f,root);
 if(existsSync(launcher)){const s=readFileSync(launcher,'utf8');ok(s.includes('start-app.mjs --app='+a)&&s.includes('\r\n'),f+' opens '+a);}
}
const shell=read('components/products/workspace-shell.tsx');
ok(shell.includes('setProduct(null)'),'the workspace lets the owner find their own materials together');
ok(shell.includes('history.pushState')&&!/location\.(assign|replace|reload)/.test(shell),'internal navigation uses the current document');
ok(shell.includes('canNavigateWithinWorkspace()'),'a draft guard applies to in-app navigation and history');
ok(['WorkspaceHome','SelvesView','PojuView','TeachView'].every(view=>shell.includes(`<${view} `)),'all current views use the same shell');
eq(shell.match(/<DesktopNotices\/>/g)?.length,1,'only one desktop notification panel');
ok(!read('components/unified/u-explore.tsx').includes('window.location.assign'),'exploration hands off to the current workspace');
ok(read('components/unified/u-guide.tsx').includes('combined?<button'),'re-explore remains a user action');

// ——— 3. materials remember their product ———
let t=Date.parse('2026-11-13T02:00:00Z');const clock={now:()=>t};
const h=await createUnifiedHost({owner:'products-a',clock});
const enc=new TextEncoder();
async function upload(name,text,product){
 const b=enc.encode(text);const up=await h.ok('POST','/materials/upload-url',{filename:name,size:b.length,license:'own_work',...(product?{product}:{})});
 await h.ok('PUT',up.uploadUrl.replace('/api/v2',''),b);await h.ok('POST',`/materials/${up.material.id}/process`,{});await h.drain();return up.material.id;
}
const pages=new Map();
h.setDeps({fetch:async url=>{const p=pages.get(url);if(!p)throw new Error('unexpected fetch '+url);return p();}});
try{
 const mSelves=await upload('课本.md','# 第一课','selves'),mPoju=await upload('简历.txt','三年运营','poju'),mTeach=await upload('讲义.md','# 受力分析','teach'),mOld=await upload('旧资料.txt','产品分开之前加的');
 eq(await code(h.ok('POST','/materials/upload-url',{filename:'x.txt',size:3,license:'own_work',product:'island'})),'VALIDATION_FAILED','only the three products');
 pages.set('https://lab.example.org/notes.txt',()=>new Response('网上的讲义',{headers:{'content-type':'text/plain'}}));
 const fromUrl=await h.ok('POST','/materials/from-url',{url:'https://lab.example.org/notes.txt',license:'public',product:'teach'});await h.drain();
 let list=(await h.ok('GET','/materials')).materials;const o=id=>list.find(m=>m.id===id)?.origin;
 eq([o(mSelves),o(mPoju),o(mTeach),o(fromUrl.material.id),o(mOld)],['selves','poju','teach','teach',null],'each material names the product it was added in; older ones none');
 // an older material that a skill uses (the files of an imported skill) counts as 教学制作台
 const sk=await h.ok('POST','/skills/drafts',{title:'受力分析',from:'blank'});
 const view=await h.ok('GET','/skills/'+sk.skillId);
 await h.ok('PATCH',`/skills/${sk.skillId}/draft`,{version:view.skill.version,materialIds:[mOld,mSelves]});
 list=(await h.ok('GET','/materials')).materials;
 eq([o(mOld),o(mSelves)],['teach','selves'],'used by a skill → 教学制作台, unless the material already names its product');
 // a 分身 can still be given any material by id: products separate the lists, not the account
 const s=await h.ok('POST','/selves',{name:'口语陪练',role:'study',materialIds:[mSelves,mPoju]});
 eq((await h.ok('GET','/selves/'+s.self.id)).self.materials.map(m=>m.id).sort(),[mSelves,mPoju].sort(),'consent by id is unchanged');
 // the calendar link opens 分身指导
 const r=await h.ok('PUT',`/selves/${s.self.id}/reminder`,{time:'08:00',timezone:'Asia/Shanghai'});
 const cal=await h.http('GET',`/reminders/${r.self.reminder.id}/calendar`,undefined,{headers:{host:'127.0.0.1:5180'}});const U=cal.body.data.text.replace(/\r\n /g,'');
 ok(U.includes('URL:http://127.0.0.1:5180/selves#/selves/'+s.self.id),'calendar link opens 分身指导');ok(U.includes('个人行动指导页面上的为准'),'the calendar text names 个人行动指导');
 const plain=(await h.ok('GET',`/reminders/${r.self.reminder.id}/calendar`)).text.replace(/\r\n /g,'');
 ok(plain.includes('/selves#/selves/'+s.self.id)&&!plain.includes('URL:'),'without a loopback host: the path only');
 // another account sees none of it; a restore keeps the product names and drops any other value
 const other=await createUnifiedHost({owner:'products-b',clock});
 try{
  eq((await other.ok('GET','/materials')).materials.length,0,'another account sees no materials');
  const exp=await h.ok('GET','/account/export');
  const patch=(r,origin)=>{const d=typeof r.data==='string'?JSON.parse(r.data):r.data;const nd={...d,origin};return{...r,data:typeof r.data==='string'?JSON.stringify(nd):nd};};
  const title=r=>{const d=typeof r.data==='string'?JSON.parse(r.data):r.data;return d?.title;};
  const file={...exp,records:exp.records.map(r=>r.kind==='material'&&title(r)==='旧资料'?patch(r,'island'):r)};
  await other.ok('POST','/account/import',{confirm:true,export:file});
  const back=(await other.ok('GET','/materials')).materials;const ob=t=>back.find(m=>m.title===t)?.origin;
  eq([ob('课本'),ob('简历'),ob('讲义')],['selves','poju','teach'],'restore keeps the product of each material');
  eq(ob('旧资料'),'teach','an unknown product name is dropped on restore (then inferred from the skill that uses it)');
 }finally{await other.close?.();}
}finally{await h.close?.();}

// ——— 4. interface text in English and Japanese ———
const {translateText}=await import('../../lib/i18n/core.ts');const {CATALOG}=await import('../../lib/i18n/catalog.ts');
for(const p of Object.values(P.PRODUCTS))for(const s of [p.name,p.mark,p.tagline])for(const lang of ['en','ja'])ok(translateText(CATALOG,lang,s)!==s||/^[A-Za-z]/.test(s),`${lang}: ${s.slice(0,16)}`);
eq(translateText(CATALOG,'en','教学制作台'),'Teaching Studio','one name per product in English');
eq(translateText(CATALOG,'en','分身指导'),'Self Coach','one name per product in English');

console.log(JSON.stringify({passed:true,checks,realProviderCalls:0,networkRequests:0}));
