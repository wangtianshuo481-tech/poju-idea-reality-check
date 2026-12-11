// Creator intake regression: real source handlers + isolated SQLite, no production writes, network or model calls.
import assert from 'node:assert/strict';
import {createUnifiedHost} from '../b34/unified-host.mjs';
let checks=0;
const eq=(a,b,message)=>{assert.deepEqual(a,b,message);checks++;};
const ok=(value,message)=>{assert.ok(value,message);checks++;};
const h=await createUnifiedHost({owner:'creator-intake-test'});
const {writePackage}=await import('../../lib/unified/safe-zip.ts');
const {SAMPLE_GUIDANCE}=await import('../../lib/unified/skill-sample.ts');
const {KIND}=await import('../../lib/unified/domain.ts');
const enc=new TextEncoder();
const code=async promise=>{try{await promise;return'OK';}catch(error){return error.code??error.message;}};
const count=async()=>Number((await h.ok('GET','/skills')).skills.length);
const txt='# 教学手册\n\n## 目标\n- 提交一份有依据的周报。\n\n## 步骤\n1. 从本周记录中选出一项真实进展。\n2. 标明对应文件和待确认项。\n3. 写一个需要老师回应的问题。';
async function material(name,text,license='own_work'){
 const bytes=enc.encode(text);
 const made=await h.ok('POST','/materials/upload-url',{filename:name,size:bytes.length,license,product:'teach'},{idem:crypto.randomUUID()});
 const path=made.uploadUrl.replace('/api/v2','');
 const received=await h.ok('PUT',path,bytes);
 await h.ok('POST','/materials/'+made.material.id+'/process',{}, {idem:'parse-'+made.material.id});
 await h.drain();
 return{id:made.material.id,bytes,path,received};
}
const source=await material('周报教学.md',txt);
// A lost upload acknowledgement can be retried after the parser has finished, without resetting its state or blobs.
const before=await h.ok('GET','/materials/'+source.id+'?full=1');
const blobs=h.sql.prepare('SELECT COUNT(*) n FROM u_blobs WHERE material_id=?').get(source.id).n;
eq(await h.ok('PUT',source.path,source.bytes),source.received,'exact replay acknowledges original upload');
eq((await h.ok('GET','/materials/'+source.id+'?full=1')).material.parse.state,'parsed','replay does not reset parsed state');
eq(h.sql.prepare('SELECT COUNT(*) n FROM u_blobs WHERE material_id=?').get(source.id).n,blobs,'no duplicate blobs');
const changed=source.bytes.slice();changed[changed.length-1]^=1;
eq(await code(h.ok('PUT',source.path,changed)),'STATE_CONFLICT','different bytes cannot replace an uploaded original');
eq(await code(h.ok('PUT',source.path,source.bytes,{owner:'another-owner'})),'NOT_FOUND','upload receipt cannot cross accounts');
// A procedure becomes editable steps; ordinary notes remain sources, without invented teaching steps.
const request={from:'materials',materialIds:[source.id,source.id]};
const made=await h.ok('POST','/skills/drafts',request,{idem:'from-real-material'});
eq(await h.ok('POST','/skills/drafts',request,{idem:'from-real-material'}),made,'lost create ACK returns exactly the same saved draft');
let view=await h.ok('GET','/skills/'+made.skillId);
eq(view.skill.title,'周报教学','title inferred from the actual source');
eq(view.skill.materialIds,[source.id],'source IDs deduplicated');
eq(view.skill.draft.steps.length,3,'numbered source procedure becomes three actual steps');
ok(view.skill.draft.steps[0].instruction.includes('真实进展'),'the step comes from source text');
eq(view.skill.draft.materials.map(m=>[m.rights,m.shareable]),[['own_work',false]],'no source redistribution is granted');
eq(view.skill.visibility,'private','intake is private');
eq(view.skill.latestVersionId,null,'intake does not publish');
eq((await h.ok('GET','/materials/'+source.id+'?full=1')).text,txt,'the original text is intact');
eq(view.skill.draft.goals,['提交一份有依据的周报。'],'explicit source objective is retained');
const notes=await material('普通笔记.txt','这周测了三组样品。尚未确认重复性。','public');
const noteDraft=await h.ok('POST','/skills/drafts',{from:'materials',materialIds:[notes.id]},{idem:'notes-source'});
const noteView=await h.ok('GET','/skills/'+noteDraft.skillId);
eq(noteView.skill.draft.steps,[],'plain notes do not pretend to be a teaching method');
eq(noteView.skill.draft.materials[0].rights,'unknown','public access is not public domain');
eq(await code(h.ok('POST','/skills/drafts',{from:'materials',materialIds:[source.id]},{owner:'another-owner'})),'NOT_FOUND','foreign material IDs are refused');
eq(await code(h.ok('POST','/skills/drafts',{from:'materials'})),'VALIDATION_FAILED','empty material creation is refused');
const unready=await h.ok('POST','/materials/upload-url',{filename:'pending.txt',size:1,license:'unknown'});
eq(await code(h.ok('POST','/skills/drafts',{from:'materials',materialIds:[unready.material.id]})),'STATE_CONFLICT','unfinished upload cannot become a successful draft');
// Edits use the existing optimistic concurrency contract; reopening preserves the saved edit and source.
const edited=await h.ok('PATCH','/skills/'+made.skillId+'/draft',{version:view.skill.version,draft:{title:'已修改的周报指导'}},{headers:{'if-match':'"'+view.skill.version+'"'}});
view=await h.ok('GET','/skills/'+made.skillId);
eq(view.skill.draft.title,'已修改的周报指导','reopen shows the persisted edit');
eq(view.skill.materialIds,[source.id],'save and reopen retain selected sources');
eq(await code(h.ok('PATCH','/skills/'+made.skillId+'/draft',{version:1,draft:{title:'过期窗口'}},{headers:{'if-match':'"1"'}})),'PRECONDITION_FAILED','stale edits cannot overwrite the saved draft');
const original=structuredClone(view.skill);
const copied=await h.ok('POST','/skills/drafts',{from:'copy',sourceSkillId:made.skillId,title:'自己的副本'},{idem:'copy-existing'});
eq(await h.ok('POST','/skills/drafts',{from:'copy',sourceSkillId:made.skillId,title:'自己的副本'},{idem:'copy-existing'}),copied,'copy retries do not duplicate drafts');
const copyView=await h.ok('GET','/skills/'+copied.skillId);
eq(copyView.skill.draft.title,'自己的副本','copy has its requested title');
eq(copyView.skill.draft.steps,original.draft.steps,'copy retains source steps');
eq(copyView.skill.materialIds,[source.id],'copy retains material references');
eq((await h.ok('GET','/skills/'+made.skillId)).skill,original,'copy does not modify original');
eq(await code(h.ok('POST','/skills/drafts',{from:'copy',sourceSkillId:made.skillId},{owner:'another-owner'})),'NOT_FOUND','copy cannot read a foreign skill');
// Invalid external JSON and reference-only archives must not create a misleading empty draft.
const beforeInvalid=await count();
for(const guidance of [{foo:'bar'},{title:'普通记录'},[],null,{steps:[{instruction:5}]}])eq(await code(h.ok('POST','/skills/drafts',{from:'import',guidance})),'INVALID_FILE','unrecognized JSON is rejected');
eq(await code(h.ok('POST','/skills/import',writePackage({'notes.txt':'no Skill here'}))),'INVALID_FILE','reference-only archive is rejected');
eq(await code(h.ok('POST','/skills/import',writePackage({'lesson.json':'{"foo":1}'}))),'INVALID_FILE','unrecognized lesson JSON is rejected');
eq(await count(),beforeInvalid,'invalid imports write no draft');
const imported=await h.ok('POST','/skills/drafts',{from:'import',guidance:SAMPLE_GUIDANCE},{idem:'native-import'});
eq(await h.ok('POST','/skills/drafts',{from:'import',guidance:SAMPLE_GUIDANCE},{idem:'native-import'}),imported,'first JSON response and replay have the same permission preview');
ok(imported.preview?.files.some(file=>file.role==='guidance'),'first JSON response includes actual import audit');
const md='---\nname: weekly-note\ndescription: Guide a weekly report\n---\n\n# 周报\n\n## 步骤\n1. 选一项进展。\n2. 标出依据。';
const mdImport=await h.ok('POST','/skills/drafts',{from:'import',skillMd:md},{idem:'markdown-import'});
ok(mdImport.preview.files.some(file=>file.role==='skill_md'),'standalone SKILL.md is accepted');
await h.drain();
const mdView=await h.ok('GET','/skills/'+mdImport.skillId);
eq(mdView.skill.materialIds.length,1,'standalone Skill original is kept as a linked readable source');
eq((await h.ok('GET','/materials/'+mdView.skill.materialIds[0]+'?full=1')).text,md,'standalone Skill full text is preserved');
eq(mdView.skill.upstream.redistributable,false,'a standalone unlicensed Skill does not gain redistribution permission');
const zipImport=await h.ok('POST','/skills/import',writePackage({'SKILL.md':md} ),{idem:'zip-import'});
eq(await h.ok('POST','/skills/import',writePackage({'SKILL.md':md}),{idem:'zip-import'}),zipImport,'ZIP import can resume an uncertain request');
// A material changed/deleted between reading and committing must prevent creation, not silently resurrect its excerpt.
const originalCount=await count();let raced=false;
h.faults.beforeBatch=()=>{if(raced)return;raced=true;h.sql.prepare('UPDATE u_records SET version=version+1 WHERE owner=? AND kind=? AND id=?').run('creator-intake-test',KIND.material,source.id);};
eq(await code(h.ok('POST','/skills/drafts',{from:'materials',materialIds:[source.id]},{idem:'race-material'})),'VERSION_CONFLICT','source revision checked at draft commit');
h.faults.beforeBatch=null;
eq(await count(),originalCount,'failed source race writes nothing');
// Read failures are different from publication failures, including GitHub secondary rate limits.
for(const response of [
 {status:403,body:{message:'Forbidden'},headers:{},code:'FORBIDDEN'},
 {status:403,body:{message:'You have exceeded a secondary rate limit'},headers:{},code:'RATE_LIMITED'},
 {status:403,body:{message:'Forbidden'},headers:{'retry-after':'60'},code:'RATE_LIMITED'},
 {status:404,body:{message:'Not Found'},headers:{},code:'NOT_FOUND'},
]){
 h.setDeps({fetch:async()=>new Response(JSON.stringify(response.body),{status:response.status,headers:{'content-type':'application/json',...response.headers}})});
 const got=await h.http('POST','/skills/import-github',{url:'https://github.com/example/skill'});
 eq(got.body.error.code,response.code,'GitHub read status classified');
 if(response.code==='FORBIDDEN')ok(!got.body.error.message.includes('写权限'),'public read failure never asks for write permission');
}
h.setDeps({fetch:async()=>{throw Error('offline');}});
eq(await code(h.ok('POST','/skills/import-github',{url:'https://github.com/example/skill'})),'SOURCE_UNAVAILABLE','network failure remains distinct');
// Slash-separated branch names and truncated large repositories still resolve a concrete Skill folder.
const commit='a'.repeat(40),branch='curriculum/2026/japan/graduate/autumn';
let large=false;const ghRequests=[];
const response=(status,body)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}});
h.setDeps({fetch:async(input,init={})=>{
 const address=new URL(input);ghRequests.push({host:address.hostname,method:init.method??'GET',path:address.pathname});
 if(address.hostname==='raw.githubusercontent.com')return new Response(address.pathname.endsWith('SKILL.md')?md:'Readable reference');
 const base='/repos/public/teaching';const path=decodeURIComponent(address.pathname.slice(base.length));
 if(!path)return response(200,{full_name:'public/teaching',default_branch:branch,private:false});
 if(path.startsWith('/commits/'))return path.slice('/commits/'.length)===branch?response(200,{sha:commit}):response(404,{message:'Not Found'});
 if(path==='/license')return response(404,{message:'Not Found'});
 if(path==='/git/trees/'+commit)return address.search?response(200,{truncated:true,tree:[]}):response(200,{tree:[{path:'skills',type:'tree',sha:'skill-tree'}]});
 if(path==='/git/trees/skill-tree')return response(200,{tree:[{path:'weekly',type:'tree',sha:'weekly-tree'}]});
 if(path==='/git/trees/weekly-tree')return response(200,{truncated:false,tree:[{path:'SKILL.md',type:'blob',size:md.length},...(large?Array.from({length:70},(_,i)=>({path:'references/a-'+i+'.md',type:'blob',size:20})):[])]});
 throw Error('unexpected GitHub request '+address);
}});
const linked=await h.ok('POST','/skills/import-github',{url:'https://github.com/public/teaching/tree/'+branch+'/skills/weekly'});
const linkedView=await h.ok('GET','/skills/'+linked.skillId);
eq(linkedView.skill.upstream.commit,commit,'branch resolution is pinned to the fetched commit');
eq(linkedView.skill.upstream.path,'skills/weekly','specific subdirectory resolved after a truncated whole repository tree');
ok(ghRequests.some(request=>request.path.includes('/git/trees/weekly-tree')),'actual subtree was read, rather than silently accepting a partial tree');
ok(ghRequests.every(request=>request.method==='GET'),'import never writes to GitHub');
large=true;
const {readGithubSkill}=await import('../../lib/server/unified/github.ts');
const read=await readGithubSkill({deps:h.state.deps},'https://github.com/public/teaching/tree/'+branch+'/skills/weekly');
ok(read.kind==='skill'&&read.files['SKILL.md']===md,'essential Skill file is retained ahead of a large reference directory');
eq(Object.keys(read.files).length,64,'import respects its file cap');
eq(read.skipped.length,7,'unread reference files are explicitly listed');
h.cleanup();
console.log(JSON.stringify({passed:true,checks,productionWrites:0,realProviderCalls:0,networkRequests:0}));
