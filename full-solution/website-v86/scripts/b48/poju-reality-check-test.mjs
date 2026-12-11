import assert from 'node:assert/strict';
import {createUnifiedHost} from '../b34/unified-host.mjs';

let checks=0,modelCalls=0,networkRequests=0;
const eq=(actual,expected,message)=>{assert.deepEqual(actual,expected,message);checks++;};
const ok=(value,message)=>{assert.ok(value,message);checks++;};
const h=await createUnifiedHost({deps:{
 caller:async()=>{modelCalls++;throw Error('the free check must never call a model');},
 fetch:async()=>{networkRequests++;throw Error('the free check must never fetch external data');},
}});
const {POJU_CHECK_DOWNLOAD,POJU_CHECK_INSTALL,POJU_CHECK_VERSION_ID,POJU_CHECK_GUIDANCE}=await import('../../lib/unified/poju-reality-check.ts');
const {readPackage}=await import('../../lib/unified/safe-zip.ts');
const {checkAgentSkillPackage}=await import('../../lib/unified/skill-package.ts');
const {structuralProblems,contentHash}=await import('../../lib/unified/skill-schema.ts');
const owner={owner:'owner-a'},other={owner:'owner-b'};
const releasedHash='560c889af81b102f62acbd7e6f89834168a5d3b99f7b93759bbf779c1b6770ee';

const download=await h.http('GET',POJU_CHECK_DOWNLOAD,undefined,owner);
eq(download.status,200,'the same private site can download the official package before installing');
eq(download.headers.get('content-type'),'application/zip','download is a real ZIP');
ok(download.headers.get('content-disposition').includes('poju-reality-check-1.0.0.zip'),'download names the actual skill and version');
const files=readPackage(download.body);
eq(checkAgentSkillPackage(files),[],'download satisfies the project Agent Skills package validator');
ok(files['SKILL.md'].startsWith('---\nname: poju-reality-check\n'),'package exposes the Skill at its root');
ok(/不调用工具、不联网、不读写用户文件、不创建提醒/.test(files['SKILL.md']),'the external protocol uses the conversation only');
ok(!files['SKILL.md'].includes('progress.md')&&!files['references/progress-template.md'],'the official package does not instruct the host to update a user file');
eq(JSON.parse(files['references/compatibility.json']).fullCompatibility,false,'the package describes interoperability limits');
eq(JSON.parse(files['references/guidance.json']),POJU_CHECK_GUIDANCE,'export contains the exact fixed native guidance');
eq(await contentHash(POJU_CHECK_GUIDANCE),releasedHash,'released v1.0.0 content hash matches before localization');
eq(structuralProblems(POJU_CHECK_GUIDANCE),[],'the native lesson is structurally valid');
const tests=JSON.parse(files['references/tests.json']);
ok(tests.platformRun.results.length>0&&tests.platformRun.results.every(r=>r.verdict==='pass'),'the package reports actual passing deterministic tests');
eq(tests.platformRun.results.map(r=>r.category),['typical','weak_or_missing','boundary_or_misuse'],'the exported report preserves the three ordinary test categories');
eq(h.sql.prepare('SELECT COUNT(*) n FROM u_records').get().n,0,'ZIP download does not install the version');

const imported=await h.ok('POST','/skills/import',download.body,{...other,idem:'poju-zip-import-01'});
const draft=(await h.ok('GET','/skills/'+imported.skillId,undefined,other)).skill;
eq([draft.state,draft.latestVersionId,draft.draft.steps,draft.draft.permissions],['draft',null,POJU_CHECK_GUIDANCE.steps,POJU_CHECK_GUIDANCE.permissions],'the standard ZIP import preserves the steps and grants nothing');
eq((await h.ok('GET','/library',undefined,other)).versions.length,0,'import through the studio does not publish');

for(const [language,title,instruction,field,summary] of [
 ['zh','破局 AI · 现实约束核查','写下你要做的具体选择。','待做的选择','阅读语言与原版'],
 ['en','Poju AI · Reality Check','Write the specific decision you need to make.','Decision to make','Reading language and original files'],
 ['ja','破局 AI · 現実の制約チェック','これから決めることを具体的に書きます。','これから決めること','ガイドの言語と原版ファイル'],
]){
 const selected=await h.http('GET',`${POJU_CHECK_DOWNLOAD}?lang=${language}`,undefined,{...owner,lang:'en'});
 eq([selected.status,selected.headers.get('content-language')],[200,language],'an explicit ZIP language takes precedence over the request language');
 const localized=readPackage(selected.body);
 ok(localized['SKILL.md'].includes(`# ${title}`)&&localized['SKILL.md'].includes(instruction)&&localized['SKILL.md'].includes(field),language+' guide has localized skill content');
 ok(localized['references/README.md'].includes(`# ${summary}`),language+' guide discloses the fixed-language files');
 eq([localized['references/guidance.json'],localized['references/tests.json'],localized['LICENSE.txt']],[files['references/guidance.json'],files['references/tests.json'],files['LICENSE.txt']],language+' export preserves every byte of the canonical guidance, tests and licensing');
 if(language==='en')ok(['SKILL.md','references/COMPATIBILITY.md','references/README.md'].every(path=>!/[㐀-鿿]/.test(localized[path])),'reader-facing English files are fully localized');
 const importedLocale=await h.ok('POST','/skills/import',selected.body,{...other,idem:`poju-localized-zip-${language}`});
 const draftLocale=(await h.ok('GET','/skills/'+importedLocale.skillId,undefined,other)).skill;
 eq([draftLocale.state,draftLocale.draft.steps,draftLocale.draft.permissions],['draft',POJU_CHECK_GUIDANCE.steps,POJU_CHECK_GUIDANCE.permissions],language+' ZIP can re-import through the real draft route without granting anything');
}
eq((await h.http('GET',POJU_CHECK_DOWNLOAD+'?lang=de',undefined,owner)).body.error.code,'VALIDATION_FAILED','unsupported languages are visibly rejected');

const [installed,repeated]=await Promise.all([h.ok('POST',POJU_CHECK_INSTALL,undefined,owner),h.ok('POST',POJU_CHECK_INSTALL,undefined,owner)]);
eq([installed.versionId,repeated.versionId],[POJU_CHECK_VERSION_ID,POJU_CHECK_VERSION_ID],'overlapping additions resolve the same fixed version');
eq([installed.already,repeated.already].sort(),[false,true],'only one addition occurs');
eq(h.sql.prepare("SELECT COUNT(*) n FROM u_records WHERE kind='skill_version' AND id=?").get(POJU_CHECK_VERSION_ID).n,1,'the installed version is in this private account only');
eq((await h.http('GET','/skill-versions/'+installed.versionId+'/lesson',undefined,other)).status,404,'another account cannot read the private copy');
const lessonPath='/skill-versions/'+installed.versionId+'/lesson';
const lesson=await h.ok('GET',lessonPath,undefined,owner);
eq([lesson.version.tools,lesson.version.steps.length,lesson.entries[0].kind],[[],3,'blank'],'existing lesson opens the three steps without tool grants');
const listed=(await h.ok('GET','/library',undefined,owner)).versions.find(x=>x.id===installed.versionId);
eq([listed.version,listed.contentHash],['1.0.0',await contentHash(POJU_CHECK_GUIDANCE)],'the original build is listed in the existing skill library');
const versionPath='/skill-versions/'+installed.versionId;
const storedBefore=h.sql.prepare("SELECT data FROM u_records WHERE owner=? AND kind='skill_version' AND id=?").get(owner.owner,installed.versionId).data;
const exportFromVersion=await h.http('GET',versionPath+'/export',undefined,{...owner,lang:'ja'});
eq([exportFromVersion.status,exportFromVersion.headers.get('content-language')],[200,'ja'],'the owned fixed-version download uses the same localized package');
eq(readPackage(exportFromVersion.body),readPackage((await h.http('GET',POJU_CHECK_DOWNLOAD+'?lang=ja',undefined,owner)).body),'the two export routes assemble identical documents');
eq((await h.http('GET',versionPath+'/export',undefined,other)).status,404,'the general version download still requires owning the installed version');
eq(h.sql.prepare("SELECT COUNT(*) n FROM u_audit WHERE owner=? AND action='skill_version.export'").get(owner.owner).n,1,'the owned export preserves its audit event');
const {plan}=await h.ok('POST','/guidance',{title:lesson.version.title,goal:lesson.version.goals[0],skillVersionId:installed.versionId,grantTools:[],entry:'blank',generate:false},{...owner,idem:'poju-check-start-01'});
const path='/guidance/'+plan.id;
let planView=await h.ok('GET',path,undefined,owner);
eq([plan.generation,planView.steps.length,planView.plan.mode],['none',3,'coach'],'the normal learner entry requests no AI generation');
const responseFields=Object.fromEntries(planView.steps[0].artifact.fields.map(f=>[f,'核对前先把这个条件写下来。']));
const missing=await h.ok('POST',path+'/attempts',{stepId:planView.steps[0].id,fields:{[Object.keys(responseFields)[0]]:'先查我是否有空。'}},owner);
eq([missing.result,missing.review],['needs_revision','not_needed'],'missing fields trigger only deterministic feedback');
for(const [i,step] of planView.steps.entries()){
 const fields=Object.fromEntries(step.artifact.fields.map(f=>[f,'本人填写，原始事实仍由本人核对。']));
 const attempt=await h.ok('POST',path+'/attempts',{stepId:step.id,fields},{...owner,idem:`poju-complete-0${i+1}`});
 eq([attempt.result,attempt.stepState,attempt.review],['pass','completed','not_needed'],'completed required fields without model review');
}
planView=await h.ok('GET',path,undefined,owner);
ok(planView.completion.ok,'all three real steps are ready to complete');
eq(await h.ok('POST',path+'/complete',undefined,owner),{state:'completed'},'the ordinary plan can be completed');
eq((await h.ok('GET',lessonPath,undefined,owner)).mine.map(x=>x.id),[plan.id],'the existing lesson lists the completed private plan');
const englishPlan=await h.ok('GET',path,undefined,{...owner,lang:'en'});
eq(englishPlan.steps.map(s=>({ref:s.ref,fields:s.artifact.fields,submissions:s.attempts.map(a=>a.fields)})),planView.steps.map(s=>({ref:s.ref,fields:s.artifact.fields,submissions:s.attempts.map(a=>a.fields)})),'language changes preserve the plan’s canonical field keys, references and user submissions');
eq(h.sql.prepare("SELECT data FROM u_records WHERE owner=? AND kind='skill_version' AND id=?").get(owner.owner,installed.versionId).data,storedBefore,'downloads and language switches leave the installed version byte-for-byte unchanged');
eq((await h.http('GET',path,undefined,other)).status,404,'another account cannot read the learner’s plan');
eq(h.sql.prepare('SELECT COUNT(*) n FROM u_jobs').get().n,0,'no background AI or network jobs were scheduled');
eq(h.sql.prepare('SELECT COUNT(*) n FROM u_ledger').get().n,0,'there are zero usage or charge rows');
eq([modelCalls,networkRequests],[0,0],'there were no model or external network calls');
h.cleanup();
console.log(JSON.stringify({passed:true,checks,modelCalls,networkRequests}));
