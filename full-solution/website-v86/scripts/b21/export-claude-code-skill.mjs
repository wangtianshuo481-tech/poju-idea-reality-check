// Writes the platform study pack as a Claude Code Skill folder into <outDir>/<skill-name>/.
// Usage: node scripts/b21/export-claude-code-skill.mjs [outDir]
// It never writes into a Claude Code config directory (~/.claude, .claude/skills), never overwrites an
// existing folder and installs nothing. Copying the folder into a client is a separate, unverified step.
import {mkdirSync,writeFileSync,existsSync,realpathSync} from 'node:fs';
import {resolve,dirname,relative,isAbsolute,sep} from 'node:path';
import {homedir} from 'node:os';
import {loadTs} from './load-ts.mjs';

const DEFAULT_OUT='C:\\Users\\wangt\\AppData\\Local\\Temp\\claude\\e800f5a02bca653a\\9254ee04-814c-4ad2-b3ba-809cb94441e0\\scratchpad\\claude-code-skill-export';
const out=resolve(process.argv[2]??DEFAULT_OUT);
const parts=out.toLowerCase().split(/[\\/]+/);
if(parts.includes('.claude')||out.toLowerCase().startsWith(resolve(homedir(),'.claude').toLowerCase()))throw Error('拒绝写入 Claude Code 配置目录；请指定普通输出文件夹，安装需本人另行完成。');
const {claudeCodeSkillFiles,parseClaudeCodeSkill}=loadTs('lib/claude-code-skill.ts');
const pack=(await loadTs('lib/skill-library-catalog.ts').skillLibraryCatalog()).find(x=>x.entry.id==='platform-study-application');
if(!pack)throw Error('目录中没有升学申请整理包。');
const files=await claudeCodeSkillFiles(pack.content,{version:pack.entry.revision,packageId:pack.entry.id,contentHash:pack.entry.contentHash});
const check=await parseClaudeCodeSkill(files,{expectedContentHash:pack.entry.contentHash,expectedVersion:pack.entry.revision});
const folder=resolve(out,check.skillName);
if(existsSync(folder))throw Error('输出位置已存在 '+folder+'；不覆盖，请换一个空目录。');
for(const [path,text] of Object.entries(files)){
 const target=resolve(out,path),rel=relative(out,target);
 if(!rel||rel.startsWith('..')||isAbsolute(rel))throw Error('路径越出输出目录：'+path);
 mkdirSync(dirname(target),{recursive:true});writeFileSync(target,text,{encoding:'utf8',flag:'wx'});
}
console.log(JSON.stringify({written:realpathSync(folder),skillName:check.skillName,version:check.version,contentHash:check.contentHash,methods:check.methodIds,files:Object.keys(files).length,installedIntoClaudeCode:false,note:'Only files were written. Installing into a Claude Code project/user skills directory and running it there is a separate step that was not done or verified.'}));
