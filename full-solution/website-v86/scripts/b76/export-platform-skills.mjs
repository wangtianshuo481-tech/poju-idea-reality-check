import '../b34/ts-hooks.mjs';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
const {platformRoster,platformSkillMarkdown,preparePlatformRows}=await import('../../lib/server/unified/ref-platform-expansion.ts');
const {canonicalJson}=await import('../../lib/unified/ref-library.ts');

const dest=process.argv[2];
if(!dest)throw Error('Usage: node scripts/b76/export-platform-skills.mjs <new-export-directory>');
const out=resolve(dest);
mkdirSync(out);
const hash=text=>createHash('sha256').update(text).digest('hex');
const rows=await preparePlatformRows(platformRoster);
const files=[];
for(const row of rows){
 const dir=join(out,row.id);
 mkdirSync(dir);
 const markdown=platformSkillMarkdown(row),data=JSON.parse(row.data);
 writeFileSync(join(dir,'SKILL.md'),markdown);
 files.push({path:row.id+'/SKILL.md',kind:row.kind,id:row.id,rev:1,skillId:row.skill.id,version:row.skill.version,schoolCode:row.school,
  name:data.name,educationContext:data.educationContext,...(data.evidenceNote?{evidenceNote:data.evidenceNote,sourceYear:data.sourceYear}:{}),checkedOn:row.skill.checkedOn,evidence:row.skill.evidence,sources:row.skill.sources,discovery:row.discovery,
  markdownSha256:hash(markdown),structuredSkillHash:row.skill.sha256,dataHash:row.hash,bytes:Buffer.byteLength(markdown)});
}
writeFileSync(join(out,'manifest.json'),JSON.stringify({release:platformRoster.version,publicationSha256:hash(canonicalJson(platformRoster)),files},null,2)+'\n');
console.log(JSON.stringify({release:platformRoster.version,skills:files.length,output:out}));
