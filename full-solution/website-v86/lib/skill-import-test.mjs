import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const source=readFileSync(new URL('./skill-import.ts',import.meta.url),'utf8');
const {previewSkillImport}=await import('data:text/javascript;base64,'+Buffer.from(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText).toString('base64'));
let checks=0;const ok=(v,m)=>{assert.ok(v,m);checks++;},eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;};
const original='---\nname: careful-editing\ndescription: Preserve the actual negation and uncertainty, then revise.\nlicense: MIT\n---\n# Method\nRead [criteria](references/criteria.md).\nFirst distinguish the writer and fictional speaker. Do not turn consideration into a decision.\n';
const input=()=>({files:[{path:'SKILL.md',text:original},{path:'references/criteria.md',text:'Ask for the original passage. Preserve "not on weekends"; do not invent completed experiences.'},{path:'LICENSE.txt',text:'Permission notice provided by the synthetic original author; only a test fixture.'}],sourceUrl:'https://example.org/skills/fixed-version',sourceRevision:'synthetic-commit-not-official',originalAuthor:'Synthetic original author',licenseLabel:'MIT (test fixture, not verified legal permission)'});
const fresh=input(),before=structuredClone(fresh),preview=await previewSkillImport(fresh);eq(fresh,before,'preview never mutates uploaded original');eq(preview.blocked,false);eq(preview.missing,[]);eq(preview.content.creatorName,fresh.originalAuthor);eq(preview.content.sources[0].text,original);eq(preview.content.priceYen,0);ok(preview.warnings.some(x=>x.includes('未核验')));ok(!preview.content.methods[0].sourceIds.some(id=>preview.content.sources.find(s=>s.id===id)?.title==='LICENSE.txt'),'license stored, not loaded as instructions');
for(const s of preview.content.sources){eq(s.hash,Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s.text))).toString('hex'));}
eq(preview.contentHash,Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(preview.content)))).toString('hex'));
const long=input();long.files[2].text='LICENSE ORIGINAL '+'.'.repeat(11000);const q=await previewSkillImport(long);eq(q.content.sources.filter(s=>s.title.startsWith('LICENSE.txt')).map(s=>s.text).join(''),long.files[2].text,'full long license losslessly preserved');ok(q.content.sources.every(s=>s.text.length<=8000));
for(const extra of ['\nallowed-tools: Bash Read','\ncompatibility: Python 3.12']){const x=input();x.files[0].text=x.files[0].text.replace('\nlicense:',extra+'\nlicense:');const p=await previewSkillImport(x);eq(p.blocked,true);ok(p.missing.length>0);}
for(const text of ['Read `scripts/extract.py` before answering.','```bash\npython extract.py\n```','Use mcp__mail__send for delivery.','Use browser to submit this task.','调用日历安排会议。','Run curl https://example.org.']){const x=input();x.files[1].text=text;const p=await previewSkillImport(x);eq(p.blocked,true);ok(p.missing.length>0);}
for(const text of ['Read [style](references/absent.md).','Read `assets/showcase.pdf` first.','Read [outside](../private.md).']){const x=input();x.files[0].text=original+'\n'+text;const p=await previewSkillImport(x);eq(p.blocked,true);ok(p.missing.length>0);}
const simple=input();simple.files[1].path='criteria.md';const simplePreview=await previewSkillImport(simple);eq(simplePreview.blocked,false);ok(simplePreview.warnings.some(x=>x.includes('唯一上传文件名')));
const folded=input();folded.files[0].text='---\nname: simple-review\ndescription: >\n  Review this carefully\n  without inventing facts.\n---\nAsk then review.';eq((await previewSkillImport(folded)).content.description,'Review this carefully without inventing facts.');
const remote=input();remote.files[0].text=original+'\nSee [source](https://example.org/unread).';let fetches=0;const previousFetch=globalThis.fetch;globalThis.fetch=()=>{fetches++;throw Error('No network permitted in parser');};try{const p=await previewSkillImport(remote);ok(p.warnings.some(x=>x.includes('未自动读取')));eq(fetches,0);}finally{globalThis.fetch=previousFetch;}
for(const mutate of [
 x=>{x.originalAuthor='';},x=>{x.licenseLabel='';},x=>{x.sourceUrl='http://example.org';},x=>{x.sourceUrl='https://name:redacted@example.com';},
 x=>{x.files[0].path='../SKILL.md';},x=>{x.files[0].path='C:\\SKILL.md';},x=>{x.files[0].path='%2e%2e/SKILL.md';},
 x=>{x.files.push({...x.files[0]});},x=>{x.files[0].text='普通文字，不能冒充skill';},x=>{x.files[0].text='---\nname: bad name\ndescription: x\n---\nbody';},
 x=>{x.files[0].text='---\nname: duplicate\nname: another\ndescription: x\n---\nbody';},x=>{x.files[0].text=original+'x'.repeat(8001);},
 x=>{x.files[1].text='此方法来自商品固定版本；遵守原许可';},x=>{x.files.push({path:'run.py',text:'print(1)'});},x=>{x.files[2].text='x'.repeat(24001);},
 x=>{x.files[0].text='---\nname: empty-body\ndescription: x\n---\n';}
]){const x=input();mutate(x);await assert.rejects(()=>previewSkillImport(x));checks++;}
console.log(JSON.stringify({passed:true,checks,scope:'Actual pure converter on complete synthetic files; source/license/negation/role preserved and unsupported dependencies refused. Not author verification, runtime sandbox, actual tool installation, model or production.',realModelCalls:0,productionWrites:0}));
