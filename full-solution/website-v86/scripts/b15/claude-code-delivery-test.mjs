// Batch 6 (first off-site target = Claude Code): file-level lifecycle of a delivered project skill.
// Generates v1/v2 with the real adapter, installs into an isolated temporary project, checks Claude
// Code's skill naming rules, update conflicts and uninstall scope. Runtime discovery/invocation needs a
// fresh Claude Code session and is recorded separately (verification/claude-code-runtime-*.json).
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,readdirSync,statSync,rmSync,existsSync} from 'node:fs';
import {join,dirname,relative} from 'node:path';
import {tmpdir} from 'node:os';
import {harness} from '../b09/harness.mjs';
import {fixture} from '../b09/fixture.mjs';

let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m===undefined?undefined:String(m));checks++;},ok=(v,m)=>{assert.ok(v,m===undefined?undefined:String(m));checks++;};
const adapters=harness().load('lib/capability-adapters.ts');
const project=mkdtempSync(join(tmpdir(),'cc-project-'));
const write=(base,files)=>{for(const [p,t] of Object.entries(files)){const f=join(base,p);mkdirSync(dirname(f),{recursive:true});writeFileSync(f,t);}};
const readAll=dir=>{const out={};const walk=d=>{for(const e of readdirSync(d)){const p=join(d,e);if(statSync(p).isDirectory())walk(p);else out[relative(dir,p).replace(/\\/g,'/')]=readFileSync(p,'utf8');}};walk(dir);return out;};
try{
 let {content,source}=await fixture();
 const v1=await adapters.targetCapabilityFiles(content,source,'ID_With_Upper','claude-code');
 // Layout and Claude Code skill rules.
 ok(v1.folder.startsWith('.claude/skills/'),'Project skill directory');const name=v1.manifest.skillName;
 eq(v1.folder,'.claude/skills/'+name,'Folder name equals skill name');ok(/^[a-z0-9-]{1,64}$/.test(name),'Name: lowercase letters, digits, hyphens, at most 64');
 const skill=v1.files[v1.folder+'/SKILL.md'],fm=skill.match(/^---\nname: (.+)\ndescription: (.+)\n---\n/);ok(fm,'Frontmatter with name and description');eq(fm[1],name);
 const description=JSON.parse(fm[2]);ok(description.length>0&&description.length<=1024,'Description present and within 1024 characters');ok(description.startsWith('核对原句：'),'Listing leads with the method name');
 ok(!Object.values(v1.files).some(t=>/PRIVATE_UNSELECTED/.test(t)),'No unselected method or private source');
 for(const m of skill.matchAll(/(?<!\\)\]\(([^)\s]+)\)/g))if(!/^https?:/.test(m[1]))ok(Object.hasOwn(v1.files,v1.folder+'/'+m[1]),'Relative reference exists: '+m[1]);
 eq(JSON.parse(v1.files[v1.folder+'/DELIVERY.json']).runtimeValidation.status,'not_run','A generated package never claims a runtime run');
 ok(v1.files[v1.folder+'/INSTALL.zh-CN.md'].includes('新开 Claude Code 会话'),'Install note says a new session is needed');
 // Install: create only when absent; an unrelated skill already in the project stays untouched.
 write(project,{'.claude/skills/other-skill/SKILL.md':'---\nname: other-skill\ndescription: "unrelated"\n---\n'});
 const target=join(project,v1.folder);ok(!existsSync(target));write(project,v1.files);
 eq(Object.keys(readAll(target)).sort(),Object.keys(v1.files).map(p=>p.slice(v1.folder.length+1)).sort(),'All files installed');
 // Update v1 → v2: untouched install has no conflicts; a local edit is a conflict, never overwritten.
 content={...content,methods:content.methods.map(m=>m.id==='ID_With_Upper'?{...m,steps:[...m.steps,'指出原句没有提到的信息，不替本人补全']}:m)};
 source={...source,releaseId:'synthetic-release-2',releaseNumber:2,contentHash:await adapters.deliveryHash(JSON.stringify(content))};
 const v2=await adapters.targetCapabilityFiles(content,source,'ID_With_Upper','claude-code');eq(v2.manifest.skillName,name,'Same skill name across versions');
 const nextFiles=Object.fromEntries(Object.entries(v2.files).map(([p,t])=>[p.slice(v2.folder.length+1),t])),nextManifest=JSON.parse(nextFiles['DELIVERY.json']);
 let actual=readAll(target),cmp=await adapters.compareDeliveryUpdate(JSON.parse(actual['DELIVERY.json']),actual,nextManifest);
 eq(cmp.conflicts,0);eq(cmp.automaticOverwrite,false);eq(cmp.rows.find(r=>r.path==='SKILL.md').state,'replace');eq(cmp.rows.find(r=>r.path==='LICENSE.txt').state,'unchanged');
 writeFileSync(join(target,'SKILL.md'),actual['SKILL.md']+'\n## 本人补充\n- 回复用简短条目。\n');
 actual=readAll(target);cmp=await adapters.compareDeliveryUpdate(JSON.parse(actual['DELIVERY.json']),actual,nextManifest);
 eq(cmp.rows.find(r=>r.path==='SKILL.md').state,'conflict','Local edit is detected');eq(cmp.conflicts,1);ok(readAll(target)['SKILL.md'].includes('本人补充'),'Comparison never writes local files');
 writeFileSync(join(target,'notes.md'),'我的笔记');actual=readAll(target);cmp=await adapters.compareDeliveryUpdate(JSON.parse(actual['DELIVERY.json']),actual,nextManifest);eq(cmp.rows.find(r=>r.path==='notes.md').state,'conflict','An added personal file is also kept as a conflict');
 // A different method or target cannot be compared as an update.
 const other=await adapters.targetCapabilityFiles(content,source,'ID_With_Upper','codex');await assert.rejects(()=>adapters.compareDeliveryUpdate(JSON.parse(actual['DELIVERY.json']),actual,other.manifest));checks++;
 // Uninstall removes only this skill's folder.
 rmSync(target,{recursive:true});ok(!existsSync(target));ok(existsSync(join(project,'.claude/skills/other-skill/SKILL.md')),'Other skills untouched');
 console.log(JSON.stringify({passed:true,checks,realProviderCalls:0,productionWrites:0,targetRuntime:'see verification/claude-code-runtime-*.json',scope:'Claude Code project skill: naming rules, frontmatter, no private content, references, install-if-absent beside an unrelated skill, v1→v2 comparison (untouched/edited/added file), wrong target rejected, scoped uninstall. File level in a temporary project.'}));
}finally{rmSync(project,{recursive:true,force:true});}
