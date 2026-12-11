// GitHub (2026-11-12, 续八). Two directions, both on GitHub's documented REST API, nothing scraped:
//  - reading an Agent Skill that someone published in a public repository (no token): the repository, the commit the
//    link points to, its file tree, the skill folder's text files from the raw file host (pinned to that commit), and
//    the repository's license;
//  - writing a published method version into the author's own repository with the author's token
//    (GITHUB_PUBLISH_TOKEN: a fine-grained token limited to that repository's contents). One commit through the Git Data
//    API, never forced: if the branch moved after the preview, nothing is written.
// Only api.github.com and raw.githubusercontent.com are contacted; tests inject `deps.fetch`.
import {type Ctx} from './db';
import {uFail,UnifiedError} from '../../unified/errors';
import {parseGithubUrl,detectLicense} from '../../unified/source-import';

const API='https://api.github.com',RAW='https://raw.githubusercontent.com';
export const GITHUB_LIMITS={files:64,fileBytes:512_000,totalBytes:2_000_000};
const TEXT=/\.(md|markdown|json|txt|csv|ya?ml)$/i;
const enc=(p:string)=>p.split('/').map(encodeURIComponent).join('/');
type Res={status:number;json:any;headers:Headers};

function fetcher(c:Ctx){return c.deps?.fetch??fetch;}
async function gh(c:Ctx,method:string,path:string,o:{token?:string;body?:unknown;notFound?:string;allow?:number[]}={}):Promise<Res>{
 const headers:Record<string,string>={'accept':'application/vnd.github+json','user-agent':'PojuAI-skills/1.0','x-github-api-version':'2022-11-28'};
 if(o.token)headers.authorization='Bearer '+o.token;
 if(o.body!==undefined)headers['content-type']='application/json';
 let r:Response;
 try{r=await fetcher(c)(API+path,{method,headers,body:o.body===undefined?undefined:JSON.stringify(o.body),redirect:'follow',signal:AbortSignal.timeout(20000)});}
 catch{throw new UnifiedError('SOURCE_UNAVAILABLE','没有连上 GitHub（网络中断或超时）。',{retry:true});}
 let json:any=null;try{json=await r.json();}catch{json=null;}
 if(r.ok||o.allow?.includes(r.status))return{status:r.status,json,headers:r.headers};
 if(r.status===401)uFail('FORBIDDEN',o.token?'GitHub 拒绝了这个令牌（无效或已过期）。请换一个令牌后重启服务。':'GitHub 拒绝了公开读取。请确认仓库公开，或下载技能包后导入。');
 if((r.status===403||r.status===429)&&(r.headers.get('x-ratelimit-remaining')==='0'||r.headers.has('retry-after')||r.status===429||/rate limit|abuse detection/i.test(String(json?.message??''))))uFail('RATE_LIMITED','GitHub 的访问次数到了上限，请过一会儿再试。');
 if(r.status===403)uFail('FORBIDDEN',o.token?'GitHub 拒绝了这次请求：令牌可能没有这个仓库的写权限。':'GitHub 暂时不允许读取这个公开仓库。导入不需要写入令牌；请稍后重试，或下载技能包后导入。');
 if(r.status===404)uFail('NOT_FOUND',o.notFound??'在 GitHub 上找不到这个地址（不存在，或者是私有的）。');
 if(r.status===409&&/empty/i.test(String(json?.message??'')))uFail('STATE_CONFLICT','这个仓库还是空的。');
 if(r.status===422)uFail('STATE_CONFLICT','GitHub 没有接受这次写入（分支可能刚刚有了新的提交）。没有覆盖任何内容；请重新预览。');
 throw new UnifiedError('SOURCE_UNAVAILABLE',`GitHub 返回 ${r.status}。`,{retry:r.status>=500});
}
async function raw(c:Ctx,owner:string,repo:string,sha:string,path:string):Promise<Uint8Array>{
 let r:Response;
 try{r=await fetcher(c)(`${RAW}/${enc(owner)}/${enc(repo)}/${sha}/${enc(path)}`,{headers:{'user-agent':'PojuAI-skills/1.0'},signal:AbortSignal.timeout(20000)});}
 catch{throw new UnifiedError('SOURCE_UNAVAILABLE','没有连上 GitHub 的文件服务器。',{retry:true});}
 if(!r.ok)uFail('SOURCE_UNAVAILABLE',`读取「${path}」失败（${r.status}）。`);
 const b=new Uint8Array(await r.arrayBuffer());if(b.length>GITHUB_LIMITS.fileBytes)uFail('INVALID_FILE',`「${path}」太大（超过 500 KB），没有导入。`);return b;
}
const b64decode=(s:string)=>{const bin=atob(s.replace(/\s+/g,''));const out=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)out[i]=bin.charCodeAt(i);return out;};
export function b64(bytes:Uint8Array){let s='';for(let i=0;i<bytes.length;i+=0x8000)s+=String.fromCharCode(...bytes.subarray(i,i+0x8000));return btoa(s);}
/** Git's blob id, so files that did not change are not uploaded again. */
export async function gitBlobSha(bytes:Uint8Array){
 const head=new TextEncoder().encode(`blob ${bytes.length}\0`);const all=new Uint8Array(head.length+bytes.length);all.set(head);all.set(bytes,head.length);
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-1',all)),x=>x.toString(16).padStart(2,'0')).join('');
}

// ——— reading a published skill —————————————————————————————————————————————
export type SkillChoice={path:string;name:string};
export type ReadSkill={kind:'choices';repo:string;commit:string;choices:SkillChoice[]}|{kind:'skill';repo:string;commit:string;path:string;url:string;files:Record<string,string>;skipped:string[];repoLicense:{id:string|null;text:string|null}};
/** A skill folder (one with SKILL.md) from a public repository link. When the link covers several skills, their folders
 *  are listed for the author to choose. */
export async function readGithubSkill(c:Ctx,link:string):Promise<ReadSkill>{
 const g=parseGithubUrl(link);
 if(!g)uFail('VALIDATION_FAILED','请填 GitHub 上技能的链接，例如 https://github.com/作者/仓库 或 https://github.com/作者/仓库/tree/main/skills/技能名。');
 const repo=(await gh(c,'GET',`/repos/${enc(g.owner)}/${enc(g.repo)}`,{notFound:'在 GitHub 上找不到这个仓库（不存在，或者是私有的）。'})).json;
 const fullName=String(repo?.full_name??`${g.owner}/${g.repo}`);
 if(repo?.private)uFail('FORBIDDEN','这是私有仓库。这一版只读取公开仓库里的技能。');
 // ref and path: the ref may contain "/", so try the longest ref first that GitHub knows
 let commit='',path='';
 if(!g.rest.length){commit=(await gh(c,'GET',`/repos/${enc(g.owner)}/${enc(g.repo)}/commits/${encodeURIComponent(String(repo.default_branch))}`,{notFound:'在 GitHub 上找不到这个仓库的默认分支。'})).json.sha;}
 else{
  for(let k=Math.min(g.rest.length,20);k>=1&&!commit;k--){
   const r=await gh(c,'GET',`/repos/${enc(g.owner)}/${enc(g.repo)}/commits/${encodeURIComponent(g.rest.slice(0,k).join('/'))}`,{allow:[404,422]});
   if(r.status===200&&typeof r.json?.sha==='string'){commit=r.json.sha;path=g.rest.slice(k).join('/');}
  }
  if(!commit)uFail('NOT_FOUND','在这个仓库里找不到链接里的分支或提交。');
 }
 if(/(^|\/)skill\.md$/i.test(path))path=path.replace(/\/?skill\.md$/i,'');
 let tree=(await gh(c,'GET',`/repos/${enc(g.owner)}/${enc(g.repo)}/git/trees/${commit}?recursive=1`,{notFound:'在 GitHub 上找不到这个提交的文件列表。'})).json;
 let entries:{path:string;type:string;size?:number}[]=Array.isArray(tree?.tree)?tree.tree:[];
 // GitHub truncates large recursive trees. A specific folder must still work even when it was omitted from that tree.
 if(tree?.truncated&&path){
  let sha=commit;
  for(const segment of path.split('/')){
   const level=(await gh(c,'GET',`/repos/${enc(g.owner)}/${enc(g.repo)}/git/trees/${sha}`)).json;
   const folder=(Array.isArray(level?.tree)?level.tree:[]).find((entry:any)=>entry.path===segment&&entry.type==='tree');
   if(!folder?.sha)uFail('NOT_FOUND','在这个提交里找不到指定的技能文件夹。');
   sha=folder.sha;
  }
  tree=(await gh(c,'GET',`/repos/${enc(g.owner)}/${enc(g.repo)}/git/trees/${sha}?recursive=1`)).json;
  if(tree?.truncated)uFail('INVALID_FILE','这个技能文件夹仍然太大，请选择更具体的技能文件夹，或下载技能包后导入。');
  entries=(Array.isArray(tree?.tree)?tree.tree:[]).map((entry:any)=>({...entry,path:path+'/'+entry.path}));
 }
 const under=(p:string)=>!path||p===path||p.startsWith(path+'/');
 const skillDirs=entries.filter(e=>e.type==='blob'&&/(^|\/)SKILL\.md$/i.test(e.path)&&under(e.path)).map(e=>e.path.replace(/\/?SKILL\.md$/i,''));
 if(!skillDirs.length)uFail('NOT_FOUND',tree?.truncated?'这个仓库太大，GitHub 没有给出完整的文件列表；请把链接指到具体的技能文件夹。':'这个位置没有 SKILL.md，不是 Agent Skills 格式的技能。');
 const exact=skillDirs.includes(path)?path:skillDirs.length===1?skillDirs[0]:null;
 if(exact===null)return{kind:'choices',repo:fullName,commit,choices:skillDirs.sort().slice(0,100).map(p=>({path:p,name:p.split('/').pop()||fullName}))};
 const dir=exact;const inDir=(p:string)=>!dir||p.startsWith(dir+'/');
 const nested=skillDirs.filter(d=>d!==dir&&inDir(d+'/x'));
 const blobs=entries.filter(e=>e.type==='blob'&&inDir(e.path)&&!nested.some(n=>e.path.startsWith(n+'/')));
 const files:Record<string,string>={},skipped:string[]=[];let total=0;
 const priority=(p:string)=>/(^|\/)SKILL\.md$/i.test(p)?0:/(^|\/)(?:guidance\.json|licen[cs]e(?:\.\w+)?)$/i.test(p)?1:2;
 for(const e of blobs.sort((a,b)=>priority(a.path)-priority(b.path)||a.path.localeCompare(b.path))){
  const rel=dir?e.path.slice(dir.length+1):e.path;
  if(!TEXT.test(rel)&&!/^(licen[cs]e|copying)$/i.test(rel.split('/').pop()!)){skipped.push(rel);continue;}
  if(Object.keys(files).length>=GITHUB_LIMITS.files||(e.size??0)>GITHUB_LIMITS.fileBytes||total+(e.size??0)>GITHUB_LIMITS.totalBytes){skipped.push(rel);continue;}
  const bytes=await raw(c,g.owner,g.repo,commit,e.path);if(total+bytes.length>GITHUB_LIMITS.totalBytes){skipped.push(rel);continue;}total+=bytes.length;
  let text:string;try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{skipped.push(rel);continue;}
  files[/^(licen[cs]e|copying)$/i.test(rel)?rel+'.txt':rel]=text;
 }
 let repoLicense:{id:string|null;text:string|null}={id:null,text:null};
 const lic=await gh(c,'GET',`/repos/${enc(g.owner)}/${enc(g.repo)}/license?ref=${commit}`,{allow:[404]});
 if(lic.status===200){const spdx=String(lic.json?.license?.spdx_id??'');let text:string|null=null;try{text=lic.json?.content?new TextDecoder().decode(b64decode(String(lic.json.content))):null;}catch{text=null;}
  repoLicense={id:spdx&&spdx!=='NOASSERTION'?spdx:detectLicense(text),text:text?text.slice(0,20000):null};}
 return{kind:'skill',repo:fullName,commit,path:dir,url:`https://github.com/${fullName}/tree/${commit}${dir?'/'+dir:''}`,files,skipped,repoLicense};
}

// ——— publishing ————————————————————————————————————————————————————————
export const tokenOf=(c:Ctx)=>String((c.env as any).GITHUB_PUBLISH_TOKEN??'').trim();
export function githubStatus(c:Ctx){return{configured:!!tokenOf(c),variable:'GITHUB_PUBLISH_TOKEN'};}
export function parseRepo(s:string){const m=s.trim().replace(/^https:\/\/github\.com\//i,'').replace(/\.git$/i,'').replace(/\/+$/,'').match(/^([A-Za-z0-9_.-]{1,100})\/([A-Za-z0-9_.-]{1,100})$/);return m?{owner:m[1],repo:m[2]}:null;}
export type RepoState={fullName:string;private:boolean;defaultBranch:string;branch:string;htmlUrl:string;head:string|null;baseTree:string|null;tree:Map<string,string>;
 read:(path:string)=>Promise<string|null>};
/** What is in the author's repository now: visibility, push permission, the branch head and its files. */
export async function repoState(c:Ctx,owner:string,repo:string,branch:string|null):Promise<RepoState>{
 const token=tokenOf(c);if(!token)uFail('REQUIRES_USER_INPUT','还没有配置 GitHub 令牌：在 dev-secrets.env 里加一行 GITHUB_PUBLISH_TOKEN=…（只给目标仓库 Contents 读写权限的令牌），重启服务后生效。');
 const info=(await gh(c,'GET',`/repos/${enc(owner)}/${enc(repo)}`,{token,notFound:'在 GitHub 上找不到这个仓库（不存在，或者是私有的）。'})).json;
 if(info?.permissions&&info.permissions.push!==true)uFail('FORBIDDEN',`这个令牌对 ${owner}/${repo} 没有写权限。`);
 const fullName=String(info.full_name??`${owner}/${repo}`),def=String(info.default_branch??'main'),br=branch||def;
 const ref=await gh(c,'GET',`/repos/${enc(owner)}/${enc(repo)}/git/ref/heads/${enc(br)}`,{token,allow:[404,409]});
 let head:string|null=null,baseTree:string|null=null;const tree=new Map<string,string>();
 if(ref.status===200){head=String(ref.json.object.sha);
  baseTree=String((await gh(c,'GET',`/repos/${enc(owner)}/${enc(repo)}/git/commits/${head}`,{token})).json.tree.sha);
  const t=(await gh(c,'GET',`/repos/${enc(owner)}/${enc(repo)}/git/trees/${baseTree}?recursive=1`,{token})).json;
  if(t?.truncated)uFail('STATE_CONFLICT','这个仓库太大，GitHub 没有给出完整的文件列表。请换一个专门放技能的仓库。');
  for(const e of t?.tree??[])if(e.type==='blob')tree.set(String(e.path),String(e.sha));}
 else{
  // 404/409 on the ref: an empty repository has no branch yet; any other missing branch is the author's typo
  const any=await gh(c,'GET',`/repos/${enc(owner)}/${enc(repo)}/commits?per_page=1`,{token,allow:[409]});
  if(any.status!==409)uFail('NOT_FOUND',`仓库 ${fullName} 里没有分支「${br}」。`);
  if(br!==def)uFail('STATE_CONFLICT',`仓库 ${fullName} 还是空的，只能先发布到默认分支「${def}」。`);
 }
 const read=async(path:string)=>{if(!tree.has(path))return null;const r=await gh(c,'GET',`/repos/${enc(owner)}/${enc(repo)}/git/blobs/${tree.get(path)}`,{token});return new TextDecoder().decode(b64decode(String(r.json.content??'')));};
 return{fullName,private:!!info.private,defaultBranch:def,branch:br,htmlUrl:String(info.html_url??`https://github.com/${fullName}`),head,baseTree,tree,read};
}
export type Change={path:string;bytes:number;action:'create'|'update'|'unchanged'|'delete';sha:string|null};
/** Per file: new, changed, unchanged (same git blob id) or to be removed. */
export async function diffFiles(state:RepoState,files:Record<string,Uint8Array>,deletes:string[]):Promise<Change[]>{
 const out:Change[]=[];
 for(const [path,bytes] of Object.entries(files).sort(([a],[b])=>a.localeCompare(b))){const sha=await gitBlobSha(bytes);const old=state.tree.get(path);out.push({path,bytes:bytes.length,action:!old?'create':old===sha?'unchanged':'update',sha});}
 for(const p of deletes)out.push({path:p,bytes:0,action:'delete',sha:null});
 return out;
}
/** One commit with every change, on top of the head the preview saw; the ref moves only if nobody pushed meanwhile. */
export async function commitChanges(c:Ctx,owner:string,repo:string,state:RepoState,files:Record<string,Uint8Array>,changes:Change[],message:string){
 const token=tokenOf(c);const base=`/repos/${enc(owner)}/${enc(repo)}`;
 let head=state.head,baseTree=state.baseTree;
 if(!head){
  // an empty repository: the first file goes in through the contents API, which creates the branch
  const first=files['README.md']?'README.md':Object.keys(files)[0];
  await gh(c,'PUT',`${base}/contents/${enc(first)}`,{token,body:{message,content:b64(files[first]),branch:state.branch}});
  const ref=(await gh(c,'GET',`${base}/git/ref/heads/${enc(state.branch)}`,{token})).json;head=String(ref.object.sha);
  baseTree=String((await gh(c,'GET',`${base}/git/commits/${head}`,{token})).json.tree.sha);
  changes=changes.filter(x=>x.path!==first);
 }
 const todo=changes.filter(x=>x.action!=='unchanged');
 if(!todo.length)return{commit:head,url:`https://github.com/${state.fullName}/tree/${head}`,changed:0};
 const tree:{path:string;mode:'100644';type:'blob';sha:string|null}[]=[];
 for(const x of todo){
  if(x.action==='delete'){tree.push({path:x.path,mode:'100644',type:'blob',sha:null});continue;}
  const b=(await gh(c,'POST',`${base}/git/blobs`,{token,body:{content:b64(files[x.path]),encoding:'base64'}})).json;tree.push({path:x.path,mode:'100644',type:'blob',sha:String(b.sha)});
 }
 const t=(await gh(c,'POST',`${base}/git/trees`,{token,body:{base_tree:baseTree,tree}})).json;
 const cm=(await gh(c,'POST',`${base}/git/commits`,{token,body:{message,tree:t.sha,parents:[head]}})).json;
 await gh(c,'PATCH',`${base}/git/refs/heads/${enc(state.branch)}`,{token,body:{sha:cm.sha,force:false}});
 return{commit:String(cm.sha),url:`https://github.com/${state.fullName}/tree/${cm.sha}`,changed:todo.length};
}
