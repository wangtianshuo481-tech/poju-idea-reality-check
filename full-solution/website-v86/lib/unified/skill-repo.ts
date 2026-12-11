// GitHub layout for published methods (2026-11-12, 续八). Nothing new is invented: the repository is laid out the way
// Claude Code reads a plugin marketplace (.claude-plugin/marketplace.json listing one plugin per method, each plugin under
// plugins/<name>/ with skills/<name>/SKILL.md in the Agent Skills layout), plus a ZIP per version under downloads/ for
// hosts that take a ZIP upload with SKILL.md at its root (Tencent WorkBuddy custom Skills), and a README block with the
// install steps. Files of other plugins and anything else in the repository are left alone; a marketplace.json this
// build cannot read, or a plugin of the same name from somewhere else, stops the publish instead of being overwritten.
// Pure: no I/O.
import {agentSkillName,type Say} from './skill-package';
import {fill} from '../i18n/core';

const plain:Say=(s,v)=>fill(s,v);
export const README_START='<!-- poju-skills:start -->',README_END='<!-- poju-skills:end -->';
export type RepoPlan={files:Record<string,string|Uint8Array>;problems:string[];marketplace:string;plugin:string;pluginDir:string;zipPath:string};

/** Marketplace name from the repository name; names that look like Anthropic's reserved ones get a prefix. */
export function marketplaceName(repo:string){let n=agentSkillName(repo);if(/^(claude|anthropic)|official/.test(n))n=agentSkillName('poju-'+n);return n;}
export const pluginDirOf=(name:string)=>`plugins/${name}`;
export const zipPathOf=(name:string,version:string)=>`downloads/${name}-${version}.zip`;

type Entry={name:string;source:unknown;description?:string;version?:string;[k:string]:unknown};
function readmeBlock(o:{owner:string;repo:string;marketplace:string;entries:Entry[];T:Say}){
 const T=o.T;const ours=o.entries.filter(e=>e.source===`./${pluginDirOf(e.name)}`);
 const L=[README_START,'','## '+T('教学技能'),'',`| ${T('技能')} | ${T('版本')} | ${T('说明')} |`,'|---|---|---|',
  ...ours.map(e=>`| \`${e.name}\` | ${e.version??'—'} | ${String(e.description??'').replace(/\|/g,'\\|').replace(/\s+/g,' ').slice(0,200)} |`),'',
  '### '+T('装进学生自己的 AI 助手'),'',
  '**Claude Code**','','```',`/plugin marketplace add ${o.owner}/${o.repo}`,...ours.map(e=>`/plugin install ${e.name}@${o.marketplace}`),'```','',
  T('在终端里也可以：'),'','```',`claude plugin marketplace add ${o.owner}/${o.repo}`,...ours.map(e=>`claude plugin install ${e.name}@${o.marketplace}`),'```','',
  '**WorkBuddy**','',T('下载 downloads/ 里对应版本的 ZIP（根目录就是 SKILL.md），在 WorkBuddy 的「技能 → 添加技能 → 上传技能」里选这个文件。'),'',
  ...ours.filter(e=>e.version).map(e=>`- [${zipPathOf(e.name,String(e.version))}](${zipPathOf(e.name,String(e.version))})`),'',
  '**'+T('其他支持 Agent Skills 的 AI 助手')+'**','',
  T('Codex、GitHub Copilot、Cursor、Gemini CLI 都会读 .agents/skills：把技能文件夹复制到项目里的 .agents/skills/<技能名>/，或者你电脑上的 ~/.agents/skills/<技能名>/。'),'',
  ...ours.map(e=>`- \`${e.name}\`: \`${pluginDirOf(e.name)}/skills/${e.name}/\``),'',
  T('Gemini CLI 也可以直接安装：'),'','```',...ours.map(e=>`gemini skills install https://github.com/${o.owner}/${o.repo} --path ${pluginDirOf(e.name)}/skills/${e.name}`),'```','',
  T('每个技能里的 SKILL.md 会让 AI 助手一次只带一步、按完成规则检查、把进度记在 progress.md；在支持定时任务的工具里，它会帮学生设每日提醒。'),'',
  T('由破局AI 方法工作室发布。这一段会在下次发布时自动更新，段外的内容不会被改动。'),'',README_END];
 return L.join('\n');
}

/** The README inside one plugin folder: what it is, how to install it in each agent, how it tutors, its licence. */
function pluginReadme(o:{name:string;version:string;description:string;owner:string;repo:string;marketplace:string;zip:string;dir:string;license:string|null;T:Say}){
 const T=o.T;
 return['# '+o.name,'',o.description,'',`Version ${o.version}`,'',
  '## '+T('安装'),'','**Claude Code**','','```',`/plugin marketplace add ${o.owner}/${o.repo}`,`/plugin install ${o.name}@${o.marketplace}`,'```','',
  '**Codex / GitHub Copilot / Cursor / Gemini CLI**','',T('把 skills/{name}/ 这个文件夹复制到项目里的 .agents/skills/{name}/，或者你电脑上的 ~/.agents/skills/{name}/。',{name:o.name}),'',
  '```',`gemini skills install https://github.com/${o.owner}/${o.repo} --path ${o.dir}/skills/${o.name}`,'```','',
  '**WorkBuddy**','',T('在 WorkBuddy 的「技能 → 添加技能 → 上传技能」里选 {zip}。',{zip:o.zip}),'',
  '## '+T('它怎样指导学习者'),'',T('每个技能里的 SKILL.md 会让 AI 助手一次只带一步、按完成规则检查、把进度记在 progress.md；在支持定时任务的工具里，它会帮学生设每日提醒。'),'',
  'The SKILL.md in this plugin tells the assistant to tutor one step at a time, check each piece of work against the step\'s completion rule, give hints one level at a time, keep progress in progress.md, and hand over to a person when it should. It grants no tool permissions.','',
  '## '+T('许可'),'',o.license?`${o.license} — LICENSE`:T('见 LICENSE。'),'',T('由破局AI 方法工作室发布。'),''].join('\n');
}
/** Files to write for one method version, merged with what the repository already has. */
export function planRepo(o:{owner:string;repo:string;author:string;skill:{id:string;version:string;description:string};files:Record<string,string>;zip:Uint8Array;
 existing:{marketplace:string|null;readme:string|null};T?:Say}):RepoPlan{
 const T=o.T??plain;const problems:string[]=[];
 const name=agentSkillName(o.skill.id),dir=pluginDirOf(name),zip=zipPathOf(name,o.skill.version);
 let mk:{name:string;owner?:unknown;plugins:Entry[];[k:string]:unknown}|null=null;
 if(o.existing.marketplace!==null){
  let parsed:any=null;try{parsed=JSON.parse(o.existing.marketplace);}catch{problems.push('仓库里的 .claude-plugin/marketplace.json 不是有效的 JSON。为了不破坏它，这次没有发布；请先修好或删掉这个文件。');}
  if(parsed!==null&&(typeof parsed!=='object'||Array.isArray(parsed)||!Array.isArray(parsed.plugins)||typeof parsed.name!=='string'))problems.push('仓库里的 marketplace.json 和 Claude Code 的格式不一样（缺 name 或 plugins），没有覆盖。');
  else if(parsed)mk=parsed;
 }
 if(!mk&&!problems.length)mk={name:marketplaceName(o.repo),owner:{name:o.author||o.owner},description:T('{owner} 发布的教学技能',{owner:o.author||o.owner}),plugins:[]};
 const entry:Entry={name,source:`./${dir}`,description:o.skill.description.replace(/\s+/g,' ').slice(0,300),version:o.skill.version};
 if(mk){
  const same=mk.plugins.find(p=>p&&p.name===name);
  if(same&&same.source!==entry.source)problems.push(`仓库里已经有一个叫「${name}」的插件，来源不是这里发布的（${JSON.stringify(same.source).slice(0,80)}）。为了不覆盖它，这次没有发布。`);
  else mk={...mk,plugins:[...mk.plugins.filter(p=>!(p&&p.name===name)),entry].sort((a,b)=>String(a.name).localeCompare(String(b.name)))};
 }
 const files:Record<string,string|Uint8Array>={};
 if(mk&&!problems.length){
  files['.claude-plugin/marketplace.json']=JSON.stringify(mk,null,2)+'\n';
  // 续十: Claude Code's validator (claude plugin validate, 2.1.321) asks each plugin folder for a README and a licence
  const spdx=/^license:\s*"?([A-Za-z0-9][A-Za-z0-9.+-]*)"?\s*$/m.exec(String(o.files['SKILL.md']??''))?.[1];
  const license=spdx&&spdx!=='LICENSE.txt'?spdx:null;
  files[`${dir}/.claude-plugin/plugin.json`]=JSON.stringify({name,version:o.skill.version,description:entry.description,author:{name:o.author||o.owner},...(license?{license}:{})},null,2)+'\n';
  if(typeof o.files['LICENSE.txt']==='string')files[`${dir}/LICENSE`]=o.files['LICENSE.txt'];
  files[`${dir}/README.md`]=pluginReadme({name,version:o.skill.version,description:String(entry.description??''),owner:o.owner,repo:o.repo,marketplace:mk.name,zip,dir,license,T});
  for(const [p,v] of Object.entries(o.files))files[`${dir}/skills/${name}/${p}`]=v;
  files[zip]=o.zip;
  const block=readmeBlock({owner:o.owner,repo:o.repo,marketplace:mk.name,entries:mk.plugins,T});
  const old=o.existing.readme;
  files['README.md']=old===null?`# ${o.repo}\n\n${block}\n`:old.includes(README_START)&&old.includes(README_END)&&old.indexOf(README_START)<old.indexOf(README_END)
   ?old.slice(0,old.indexOf(README_START))+block+old.slice(old.indexOf(README_END)+README_END.length):old.replace(/\s*$/,'')+'\n\n'+block+'\n';
 }
 return{files,problems,marketplace:mk?.name??'',plugin:name,pluginDir:dir,zipPath:zip};
}
/** Paths this publish owns and no longer needs: old files of this plugin, and older ZIPs of it under downloads/. */
export function stalePaths(existing:string[],plan:RepoPlan){
 const zips=new RegExp(`^downloads/${plan.plugin.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}-\\d+\\.\\d+\\.\\d+\\.zip$`);
 return existing.filter(p=>!(p in plan.files)&&(p.startsWith(plan.pluginDir+'/')||zips.test(p))).sort();
}
