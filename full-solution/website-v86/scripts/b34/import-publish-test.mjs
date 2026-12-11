// Outside sources and publishing (2026-11-12, 续八). Import by link (web page main text, PDF read in the browser, subtitle
// files of teaching videos, plain text; video pages, private addresses, logins and oversize refused), subtitle uploads,
// reusing an Agent Skill published on GitHub (choices when a repository has several, source / commit / license recorded,
// scripts not taken in), the license gate (no publishing onward without a license that allows it or the author's stated
// permission), the export in the Agent Skills layout (WorkBuddy custom-Skill rules, Claude Code plugin layout) and
// publishing into the author's own GitHub repository — all against a fake GitHub kept in memory. Nothing here talks to
// GitHub or any other host: every request goes to the injected fetcher, and one that is not expected fails the test.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {zipSync,strToU8,unzipSync,strFromU8} from 'fflate';
import {createUnifiedHost} from './unified-host.mjs';

let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
const code=async p=>{try{await p;return 'ok';}catch(e){return e.code??('ERR '+e.message);}};
let t=Date.parse('2026-11-12T08:00:00Z');const clock={now:()=>t};
const h=await createUnifiedHost({owner:'teacher-a',clock});
const S=await import('../../lib/unified/source-import.ts');
const P=await import('../../lib/unified/skill-package.ts');
const R=await import('../../lib/unified/skill-repo.ts');
const {SAMPLE_GUIDANCE}=await import('../../lib/unified/skill-sample.ts');
const enc=new TextEncoder();
const {translateText:translate}=await import('../../lib/i18n/core.ts');const {CATALOG}=await import('../../lib/i18n/catalog.ts');
const inEnglish=m=>translate(CATALOG,'en',m);
let requests=[];

// ——— pure parts ————————————————————————————————————————————————————————
{
 const vtt='WEBVTT\n\nNOTE made by hand\n\n00:00:01.000 --> 00:00:04.000\n<v Teacher>今天讲<b>研究问题</b>\n\n00:00:04.000 --> 00:00:08.000\n今天讲研究问题\n怎样写得可检验\n\n00:01:10.500 --> 00:01:12.000\nA &amp; B 两组对照\n';
 const s=S.subtitleText(vtt);
 eq(s.cues,3,'three cues');eq(s.duration,72,'duration from the last cue end');
 eq(s.text,'[00:01] 今天讲研究问题怎样写得可检验\n\n[01:10] A & B 两组对照','tags, repeats of rolling captions and timings removed; a [mm:ss] mark per minute');
 const srt='1\r\n00:00:00,500 --> 00:00:02,000\r\nFirst line\r\n\r\n2\r\n00:00:02,000 --> 00:00:03,000\r\nsecond line\r\n';
 eq(S.subtitleText(srt).text,'[00:00] First line second line','SubRip with CRLF');
 ok(S.looksLikeSubtitle('x.txt',srt)&&S.looksLikeSubtitle('a.vtt','')&&!S.looksLikeSubtitle('a.txt','just text'),'subtitle sniffing');
 eq(S.subtitleText('no timings here').cues,0,'no cues in plain text');
 const page='<html><head><title>Fallback</title><meta property="og:title" content="研究方法 &amp; 设计"></head><body><nav>首页 课程 登录</nav><header>站点头</header><article><h1>研究问题怎样写</h1><p>'+'好的研究问题要能被证据检验。'.repeat(20)+'</p><script>steal()</script></article><footer>版权所有</footer></body></html>';
 const m=S.htmlMain(page);eq(m.title,'研究方法 & 设计','og:title, entities decoded');
 ok(m.text.startsWith('研究问题怎样写')&&!/首页|站点头|版权所有|steal/.test(m.text),'the article only: no navigation, header, footer or script');
 const noArticle=S.htmlMain('<body><nav>菜单</nav><div><p>正文第一段</p><p>正文第二段</p></div><aside>广告</aside></body>');
 eq(noArticle.text,'正文第一段\n正文第二段','no article: body without nav and aside');
 ok(S.videoHost(new URL('https://www.youtube.com/watch?v=1'))&&S.videoHost(new URL('https://www.bilibili.com/video/BV1'))&&S.videoHost(new URL('https://b23.tv/x'))&&!S.videoHost(new URL('https://example.org/video.html')),'video sites recognized by host');
 eq(S.parseGithubUrl('https://github.com/acme/skills'),{owner:'acme',repo:'skills',rest:[],kind:'repo'});
 eq(S.parseGithubUrl('https://github.com/acme/skills/tree/feature/x/skills/tutor'),{owner:'acme',repo:'skills',rest:['feature','x','skills','tutor'],kind:'tree'});
 eq(S.parseGithubUrl('http://github.com/acme/skills'),null,'https only');eq(S.parseGithubUrl('https://gitlab.com/acme/skills'),null,'GitHub only');
 eq(S.parseGithubUrl('https://github.com/acme/skills/tree/main/../../x'),null,'no dot segments');
 eq(S.rawGithubFile('https://github.com/acme/notes/blob/main/docs/第1课.md'),'https://raw.githubusercontent.com/acme/notes/main/docs/%E7%AC%AC1%E8%AF%BE.md','a file link is read from the raw host');
 eq(S.detectLicense('MIT'),'MIT');eq(S.detectLicense('apache-2.0'),'Apache-2.0');eq(S.detectLicense('MIT License\n\nPermission is hereby granted, free of charge'),'MIT');
 eq(S.detectLicense('CC-BY-NC-4.0'),'CC-BY-NC-4.0');ok(!S.redistributable('CC-BY-NC-4.0')&&!S.redistributable(null)&&S.redistributable('CC-BY-4.0'),'non-commercial or missing licenses do not allow passing on');
 eq(S.detectLicense('作者本人撰写，仅限个人使用'),null,'free text is not a license id');
 eq(P.agentSkillName('Proposal--Revision_v2-'),'proposal-revision-v2');eq(P.agentSkillName('ab'),'ab-skill');eq(P.agentSkillName('a'.repeat(80)).length,64);
}

// ——— a fake GitHub (REST API + raw files), in memory ———————————————————————————
const sha1=b=>createHash('sha1').update(b).digest('hex');
const gitSha=bytes=>sha1(Buffer.concat([Buffer.from(`blob ${bytes.length}\0`),Buffer.from(bytes)]));
function fakeGithub(){
 const repos=new Map();const blobs=new Map();let n=0;
 const commitOf=(r,files,parent,message)=>{const sha=sha1('commit'+(++n));const tree=new Map();for(const [p,b] of files){const s=gitSha(b);blobs.set(s,b);tree.set(p,s);}r.commits.set(sha,{tree,parent,message});return sha;};
 function repo(full,o={}){const r={full,private:!!o.private,default_branch:'main',push:o.push!==false,license:o.license??null,branches:new Map(),commits:new Map(),trees:new Map(),writes:0};
  if(o.files){const files=new Map(Object.entries(o.files).map(([k,v])=>[k,typeof v==='string'?enc.encode(v):v]));r.branches.set('main',commitOf(r,files,null,'init'));}
  repos.set(full,r);return r;}
 const filesAt=(r,sha)=>{const c=r.commits.get(sha);return c?c.tree:null;};
 const json=(status,body,headers={})=>new Response(body===undefined?'':JSON.stringify(body),{status,headers:{'content-type':'application/json',...headers}});
 async function fetch(url,init={}){
  const u=new URL(url);requests.push({host:u.host,method:init.method??'GET',path:u.pathname});
  const auth=new Headers(init.headers??{}).get('authorization');
  if(u.host==='raw.githubusercontent.com'){const [o,name,sha,...p]=u.pathname.split('/').filter(Boolean).map(decodeURIComponent);const r=repos.get(o+'/'+name);const tree=r&&filesAt(r,r.branches.get(sha)??sha);const s=tree?.get(p.join('/'));return s?new Response(blobs.get(s),{headers:{'content-type':'text/plain; charset=utf-8'}}):new Response('404',{status:404});}
  if(u.host!=='api.github.com')throw new Error('unexpected host '+u.host);
  const seg=u.pathname.split('/').filter(Boolean).map(decodeURIComponent);if(seg[0]!=='repos')return json(404,{message:'Not Found'});
  const r=repos.get(seg[1]+'/'+seg[2]);const rest=seg.slice(3);const method=init.method??'GET';const body=init.body?JSON.parse(init.body):null;
  if(!r||(r.private&&auth!=='Bearer test-token'))return json(404,{message:'Not Found'});
  if(method!=='GET'&&auth!=='Bearer test-token')return json(401,{message:'Bad credentials'});
  if(method!=='GET'&&!r.push)return json(403,{message:'Resource not accessible by personal access token'});
  const empty=!r.branches.size;
  if(!rest.length)return json(200,{full_name:r.full,private:r.private,default_branch:r.default_branch,html_url:'https://github.com/'+r.full,permissions:auth?{push:r.push}:undefined,license:r.license?{spdx_id:r.license.id}:null});
  if(rest[0]==='license'){return r.license?json(200,{license:{spdx_id:r.license.id},content:Buffer.from(r.license.text).toString('base64')}):json(404,{message:'Not Found'});}
  if(rest[0]==='commits'&&rest.length===1){return empty?json(409,{message:'Git Repository is empty.'}):json(200,[{sha:r.branches.get('main')}]);}
  if(rest[0]==='commits'){const ref=rest.slice(1).join('/');const sha=r.branches.get(ref)??(r.commits.has(ref)?ref:null);return sha?json(200,{sha}):json(422,{message:'No commit found for SHA: '+ref});}
  if(rest[0]==='git'&&rest[1]==='ref'&&rest[2]==='heads'){if(empty)return json(409,{message:'Git Repository is empty.'});const sha=r.branches.get(rest.slice(3).join('/'));return sha?json(200,{object:{sha}}):json(404,{message:'Not Found'});}
  if(rest[0]==='git'&&rest[1]==='commits'&&method==='GET'){return r.commits.has(rest[2])?json(200,{sha:rest[2],tree:{sha:'tree-'+rest[2]}}):json(404,{message:'Not Found'});}
  if(rest[0]==='git'&&rest[1]==='trees'&&method==='GET'){const id=rest[2].replace(/^tree-/,'');const tree=filesAt(r,id);if(!tree)return json(404,{message:'Not Found'});
   return json(200,{sha:'tree-'+id,truncated:false,tree:[...tree].map(([path,sha])=>({path,type:'blob',sha,size:blobs.get(sha).length}))});}
  if(rest[0]==='git'&&rest[1]==='blobs'&&method==='GET'){const b=blobs.get(rest[2]);return b?json(200,{content:Buffer.from(b).toString('base64'),encoding:'base64'}):json(404,{message:'Not Found'});}
  if(rest[0]==='git'&&rest[1]==='blobs'&&method==='POST'){const b=Buffer.from(body.content,'base64');const s=gitSha(b);blobs.set(s,new Uint8Array(b));return json(201,{sha:s});}
  if(rest[0]==='git'&&rest[1]==='trees'&&method==='POST'){const base=filesAt(r,String(body.base_tree).replace(/^tree-/,''));const tree=new Map(base??[]);for(const e of body.tree){if(e.sha===null)tree.delete(e.path);else tree.set(e.path,e.sha);}
   const id='t'+(++n);r.trees.set(id,tree);return json(201,{sha:id});}
  if(rest[0]==='git'&&rest[1]==='commits'&&method==='POST'){const tree=r.trees.get(body.tree);const sha=sha1('commit'+(++n));r.commits.set(sha,{tree,parent:body.parents[0],message:body.message});return json(201,{sha});}
  if(rest[0]==='git'&&rest[1]==='refs'&&method==='PATCH'){const br=rest.slice(3).join('/');const c=r.commits.get(body.sha);if(!c||c.parent!==r.branches.get(br))return json(422,{message:'Update is not a fast forward'});r.branches.set(br,body.sha);r.writes++;return json(200,{object:{sha:body.sha}});}
  if(rest[0]==='contents'&&method==='PUT'){if(!empty)return json(422,{message:'sha wanted'});const path=rest.slice(1).join('/');const sha=commitOf(r,new Map([[path,new Uint8Array(Buffer.from(body.content,'base64'))]]),null,body.message);r.branches.set(body.branch??'main',sha);r.writes++;return json(201,{commit:{sha}});}
  return json(404,{message:'Not Found'});
 }
 const head=(full,br='main')=>{const r=repos.get(full);return filesAt(r,r.branches.get(br));};
 const read=(full,path,br='main')=>{const s=head(full,br)?.get(path);return s?strFromU8(blobs.get(s)):null;};
 const readBytes=(full,path,br='main')=>{const s=head(full,br)?.get(path);return s?blobs.get(s):null;};
 /** Someone else pushes to the branch (between a preview and a publish). */
 const pushOther=(full,path,text)=>{const r=repos.get(full);const cur=head(full);const files=new Map([...cur].map(([p,s])=>[p,blobs.get(s)]));files.set(path,enc.encode(text));const sha=commitOf(r,files,r.branches.get('main'),'other');r.branches.set('main',sha);};
 return{repo,fetch,repos,head,read,readBytes,pushOther};
}
const gh=fakeGithub();
const pages=new Map();
async function routed(url,init){const u=new URL(url);if(u.host==='api.github.com'||u.host==='raw.githubusercontent.com')return gh.fetch(url,init);
 requests.push({host:u.host,method:init?.method??'GET',path:u.pathname});const p=pages.get(url);if(!p)throw new Error('unexpected fetch '+url);return typeof p==='function'?p(url,init):p();}
h.setDeps({fetch:routed});

try{
 // ——— import by link ————————————————————————————————————————————————————
 const article='<html><head><title>第 3 讲：研究问题</title></head><body><nav>首页 | 课程 | 登录</nav><article><h1>第 3 讲：研究问题</h1><p>'+'一个好的研究问题要具体、可检验、有边界。'.repeat(30)+'</p></article><footer>版权</footer></body></html>';
 pages.set('https://lab.example.org/lecture-3',()=>new Response(article,{headers:{'content-type':'text/html; charset=utf-8'}}));
 requests=[];
 const a=await h.ok('POST','/materials/from-url',{url:'https://lab.example.org/lecture-3',license:'own_work'},{idem:'url-a-0001'});
 eq(a.material.title,'第 3 讲：研究问题','title from the page');eq(a.material.mime,'text/html');eq(a.needsBrowserText,false);ok(a.jobId,'a parse job is queued');
 eq(a.material.source.url,'https://lab.example.org/lecture-3');eq(a.material.source.finalUrl,'https://lab.example.org/lecture-3');eq(a.material.source.fetchedAt,'2026-11-12T08:00:00.000Z','source and fetch time recorded');
 const again=await h.ok('POST','/materials/from-url',{url:'https://lab.example.org/lecture-3',license:'own_work'},{idem:'url-a-0001'});
 eq(again.material.id,a.material.id,'same key → same material');eq(requests.length,1,'a repeat does not fetch again');
 await h.drain();
 const am=await h.ok('GET','/materials/'+a.material.id);eq(am.material.parse.state,'parsed');
 const joined=am.chunks.map(c=>c.preview).join('');ok(joined.startsWith('第 3 讲：研究问题')&&!/首页|版权/.test(joined),'main text only, without navigation and footer');
 const audit=h.sql.prepare("SELECT action,meta FROM u_audit WHERE action='material.import_url'").all();eq(audit.length,1,'import audited once');ok(JSON.parse(audit[0].meta).url==='https://lab.example.org/lecture-3','audit keeps the link');
 // the original page is handed over as a file, never rendered on this origin
 const dl=await h.ok('POST',`/materials/${a.material.id}/download-url`);const file=await h.http('GET',dl.url.replace('/api/v2',''));
 eq(file.headers.get('content-type'),'application/octet-stream','a saved page downloads as a file');eq(file.headers.get('x-content-type-options'),'nosniff');
 // a PDF link: the server keeps it, the page reads its text (as with an uploaded PDF)
 const pdfBytes=enc.encode('%PDF-1.7\n% synthetic test file, not a real paper\n');
 pages.set('https://papers.example.org/p/1234.pdf',()=>new Response(pdfBytes,{headers:{'content-type':'application/pdf'}}));
 const p=await h.ok('POST','/materials/from-url',{url:'https://papers.example.org/p/1234.pdf',license:'public'});
 eq(p.material.mime,'application/pdf');eq(p.needsBrowserText,true,'PDF text is read in the browser');eq(p.material.parse.state,'uploaded');eq(p.material.title,'1234');
 eq(await code(h.ok('POST',`/materials/${p.material.id}/process`,{})),'REQUIRES_USER_INPUT','no text, no parse');
 await h.ok('POST',`/materials/${p.material.id}/process`,{text:'摘要：本文研究……\n第二页正文',pages:[{page:1,start:0},{page:2,start:8}]});await h.drain();
 eq((await h.ok('GET','/materials/'+p.material.id)).material.parse.pages,2,'pages kept from the browser read');
 // a subtitle file link
 pages.set('https://cdn.example.org/course/week1.vtt',()=>new Response('WEBVTT\n\n00:00:00.000 --> 00:00:03.000\n大家好，这一讲讲变量\n\n00:01:05.000 --> 00:01:09.000\n变量要有可测量的定义\n',{headers:{'content-type':'text/vtt'}}));
 const v=await h.ok('POST','/materials/from-url',{url:'https://cdn.example.org/course/week1.vtt'});
 eq(v.material.mime,'text/vtt');eq(v.material.license,'unknown','license defaults to unknown for links');await h.drain();
 const vm=await h.ok('GET','/materials/'+v.material.id);eq(vm.material.media,{kind:'subtitles',cues:2,duration:69},'cues and length kept');
 ok(vm.chunks[0].preview.startsWith('[00:00] 大家好')&&vm.chunks[0].preview.includes('[01:05] 变量要有'),'subtitle text with time marks');
 // refusals that never reach the network
 requests=[];
 const refuse=async(url,expect,reason)=>{const r=await h.http('POST','/materials/from-url',{url});eq(r.body.error?.code,expect,url);if(reason)eq(r.body.error.detail?.reason,reason,url+' reason');};
 await refuse('https://www.youtube.com/watch?v=abc','INVALID_FILE','video_page');await refuse('https://www.bilibili.com/video/BV1xx','INVALID_FILE','video_page');
 await refuse('http://lab.example.org/x','VALIDATION_FAILED','scheme');await refuse('https://127.0.0.1/x','VALIDATION_FAILED');await refuse('https://localhost/x','VALIDATION_FAILED');
 await refuse('https://10.0.0.8/admin','VALIDATION_FAILED');await refuse('https://user:redacted@example.com/','VALIDATION_FAILED','credentials');await refuse('https://x.nip.io/','VALIDATION_FAILED');
 eq(requests.length,0,'refused links are never fetched');
 const vr=await h.http('POST','/materials/from-url',{url:'https://www.youtube.com/watch?v=abc'});ok(/^“youtube.com” is a video page.*subtitle file/.test(inEnglish(vr.body.error.message)),'the refusal says how to get in (and has an English text)');
 // refusals after fetching: login walls, redirects to private addresses, wrong types, oversize
 pages.set('https://journal.example.org/paywalled',()=>new Response('no',{status:403}));
 pages.set('https://short.example.org/r',()=>new Response('',{status:302,headers:{location:'https://192.168.1.10/secret'}}));
 pages.set('https://files.example.org/tool.exe',()=>new Response(new Uint8Array([0x4d,0x5a,0,1]),{headers:{'content-type':'application/x-msdownload'}}));
 pages.set('https://files.example.org/fake.pdf',()=>new Response('not a pdf',{headers:{'content-type':'application/pdf'}}));
 pages.set('https://files.example.org/huge.txt',()=>new Response(new Uint8Array(8*1024*1024+10).fill(65),{headers:{'content-type':'text/plain'}}));
 pages.set('https://files.example.org/gbk.txt',()=>new Response(new Uint8Array([0xc4,0xe3,0xba,0xc3,0xff,0xfe]),{headers:{'content-type':'text/plain'}}));
 await refuse('https://journal.example.org/paywalled','SOURCE_UNAVAILABLE','access_limited');
 await refuse('https://short.example.org/r','SOURCE_UNAVAILABLE','ip_blocked');
 await refuse('https://files.example.org/tool.exe','SOURCE_UNAVAILABLE','type');
 await refuse('https://files.example.org/fake.pdf','INVALID_FILE','not_pdf');
 await refuse('https://files.example.org/huge.txt','SOURCE_UNAVAILABLE','too_large');
 await refuse('https://files.example.org/gbk.txt','INVALID_FILE','encoding');
 eq((await h.ok('GET','/materials')).materials.length,3,'nothing kept from refused links');
 // a GitHub file link is read from the raw host
 gh.repo('teacher/notes',{files:{'lessons/l1.md':'# 第一课\n\n什么是可检验的问题。'}});
 const gm=await h.ok('POST','/materials/from-url',{url:'https://github.com/teacher/notes/blob/main/lessons/l1.md',license:'own_work'});
 eq(gm.material.source.finalUrl,'https://raw.githubusercontent.com/teacher/notes/main/lessons/l1.md','file content, not the GitHub page');eq(gm.material.mime,'text/markdown');
 // uploading subtitle files directly
 const srt=enc.encode('1\n00:00:00,000 --> 00:00:02,000\n第一句\n\n2\n00:00:02,000 --> 00:00:04,000\n第二句\n');
 const up=await h.ok('POST','/materials/upload-url',{filename:'第2周.srt',size:srt.length,license:'own_work'});
 await h.ok('PUT',up.uploadUrl.replace('/api/v2',''),srt);await h.ok('POST',`/materials/${up.material.id}/process`,{});await h.drain();
 const sm=await h.ok('GET','/materials/'+up.material.id);eq(sm.material.parse.state,'parsed');eq(sm.material.media.cues,2);ok(sm.chunks[0].preview==='[00:00] 第一句第二句','.srt upload read as speech');
 const bad=enc.encode('just words, no timings');const up2=await h.ok('POST','/materials/upload-url',{filename:'empty.vtt',size:bad.length});
 await h.ok('PUT',up2.uploadUrl.replace('/api/v2',''),bad);await h.ok('POST',`/materials/${up2.material.id}/process`,{});await h.drain();
 const fm=await h.ok('GET','/materials/'+up2.material.id);eq(fm.material.parse.state,'failed','a subtitle file without cues fails');ok(/时间轴/.test(fm.material.parse.error),'and says why');
 eq(await code(h.ok('POST','/materials/upload-url',{filename:'clip.avi',size:100})),'INVALID_FILE','other video formats are not accepted');
 eq(await code(h.ok('POST','/materials/upload-url',{filename:'clip.mp4',size:100})),'ok','since 2026-11-16 an MP4 video is accepted (its frames, subtitles or transcript are read)');

 // ——— reusing a skill published on GitHub ————————————————————————————————————————
 const tutorMd='---\nname: socratic-tutor\ndescription: Guides a learner with one question at a time.\nlicense: MIT\nallowed-tools: Bash\n---\n# Socratic tutor\n\n## Steps\n1. Ask what the learner already knows.\n2. Give one hint at a time.\n';
 const MIT='MIT License\n\nCopyright (c) 2026 Example Author\n\nPermission is hereby granted, free of charge, to any person obtaining a copy...';
 gh.repo('example/agent-skills',{license:{id:'MIT',text:MIT},files:{'README.md':'# skills','LICENSE':MIT,'skills/socratic-tutor/SKILL.md':tutorMd,'skills/socratic-tutor/references/questions.md':'# Question bank\n- What do you notice?','skills/socratic-tutor/scripts/setup.py':'print(1)','skills/socratic-tutor/assets/logo.png':new Uint8Array([137,80,78,71]),'skills/flashcards/SKILL.md':'---\nname: flashcards\ndescription: Spaced repetition.\n---\n# Flashcards\n'}});
 requests=[];
 const choice=await h.ok('POST','/skills/import-github',{url:'https://github.com/example/agent-skills'});
 eq(choice.choices.map(c=>c.path),['skills/flashcards','skills/socratic-tutor'],'a repository with several skills lists them');ok(/^[0-9a-f]{40}$/.test(choice.commit),'pinned to a commit');
 eq((await h.ok('GET','/skills')).skills.length,0,'nothing created before choosing');
 const imp=await h.ok('POST','/skills/import-github',{url:`https://github.com/example/agent-skills/tree/${choice.commit}/skills/socratic-tutor`},{idem:'gh-import-0001'});
 ok(imp.skillId,'draft created');eq(imp.upstream.repo,'example/agent-skills');eq(imp.upstream.path,'skills/socratic-tutor');eq(imp.upstream.commit,choice.commit);
 eq(imp.upstream.license,'MIT');eq(imp.upstream.licenseSource,'frontmatter');eq(imp.upstream.redistributable,true,'MIT allows passing it on');
 eq(imp.preview.skipped.sort(),['assets/logo.png','scripts/setup.py'],'scripts and images listed, not taken in');eq(imp.preview.granted,[],'nothing granted');
 ok(imp.preview.warnings.some(w=>/没有导入/.test(w))&&imp.preview.warnings.some(w=>/允许再分发/.test(w)),'the preview says what was left out and what the license allows');
 ok(requests.every(r=>r.host==='api.github.com'||r.host==='raw.githubusercontent.com')&&requests.every(r=>r.method==='GET'),'reading uses GitHub hosts and GET only');
 ok(!requests.some(r=>/setup\.py|logo\.png/.test(r.path)),'skipped files are not even downloaded');
 eq((await h.ok('POST','/skills/import-github',{url:`https://github.com/example/agent-skills/tree/${choice.commit}/skills/socratic-tutor`},{idem:'gh-import-0001'})).skillId,imp.skillId,'same key → same draft');
 const tv=await h.ok('GET','/skills/'+imp.skillId);
 // the full texts go to the material library, linked to the draft, for AI drafting (2026-11-12 live import: excerpts alone were not enough)
 eq(imp.materialIds.length,2,'SKILL.md and the reference text saved as materials');await h.drain();
 const libMats=(await h.ok('GET','/materials')).materials.filter(m=>imp.materialIds.includes(m.id));
 ok(libMats.every(m=>m.parse.state==='parsed'&&m.license==='licensed'&&m.source.url.startsWith('https://github.com/example/agent-skills/blob/'+choice.commit+'/skills/socratic-tutor/')),'parsed, licensed, linked to the exact file at the commit');
 ok(libMats.some(m=>m.title==='socratic-tutor · SKILL.md'&&m.parse.chars===tutorMd.length),'the whole SKILL.md, not an excerpt');
 eq(tv.skill.materialIds,imp.materialIds,'selected for this method');eq(tv.skill.draft.license,'MIT（改编自 example/agent-skills）','license carried over from an MIT source');
 ok(imp.preview.warnings.some(w=>/全文（2 份）已存进资料库/.test(w)),'the preview says so');
 eq(tv.skill.upstream.source,'example/agent-skills/skills/socratic-tutor');eq(tv.skill.upstream.licenseText,undefined,'license text stays on the server');
 ok(tv.skill.draft.materials.some(m=>m.id==='questions'&&m.rights==='unknown'&&!m.shareable),'reference files become private materials of unknown rights');
 ok(tv.gate.checks.some(c=>c.id==='upstream'&&c.ok),'license check passes for MIT');
 // the repository license applies when the skill folder has none; no license at all → private use only
 gh.repo('someone/no-license',{files:{'SKILL.md':'---\nname: quiz-maker\ndescription: Makes quizzes.\n---\n# Quiz maker\n'}});
 const nl=await h.ok('POST','/skills/import-github',{url:'https://github.com/someone/no-license'});
 eq(nl.upstream.license,null);await h.drain();eq((await h.ok('GET','/materials')).materials.filter(m=>nl.materialIds.includes(m.id)).map(m=>m.license),['unknown'],'unlicensed source → rights unknown');eq((await h.ok('GET','/skills/'+nl.skillId)).skill.draft.license,'','no license is invented');eq(nl.upstream.redistributable,false);ok(nl.preview.warnings.some(w=>/需要原作者授权/.test(w)),'the preview says publishing onward needs permission');
 gh.repo('org/apache-skills',{license:{id:'Apache-2.0',text:'Apache License\nVersion 2.0, January 2004'},files:{'tutor/SKILL.md':'---\nname: essay-coach\ndescription: Coaches essays.\n---\n# Essay coach\n'}});
 const ap=await h.ok('POST','/skills/import-github',{url:'https://github.com/org/apache-skills/tree/main/tutor'});
 eq(ap.upstream.license,'Apache-2.0');eq(ap.upstream.licenseSource,'repo','repository license used');ok(ap.upstream.redistributable);
 eq(await code(h.ok('POST','/skills/import-github',{url:'https://gitlab.com/a/b'})),'VALIDATION_FAILED','only GitHub links');
 eq(await code(h.ok('POST','/skills/import-github',{url:'https://github.com/nobody/missing'})),'NOT_FOUND','missing repository');
 gh.repo('teacher/private-skills',{private:true,files:{'SKILL.md':'---\nname: x\ndescription: y\n---\n'}});
 eq(await code(h.ok('POST','/skills/import-github',{url:'https://github.com/teacher/private-skills'})),'NOT_FOUND','private repositories are not read');
 eq(await code(h.ok('POST','/skills/import-github',{url:'https://github.com/teacher/notes'})),'NOT_FOUND','a repository without SKILL.md is not a skill');
 eq(await code(h.ok('POST','/skills/import-github',{url:'https://github.com/example/agent-skills/tree/no-such-branch/skills'})),'NOT_FOUND','unknown branch');

 // ——— the license gate on publishing onward ————————————————————————————————————
 // a complete, testable method (the platform sample, made the author's own) imported as a ZIP without a license
 const g={...SAMPLE_GUIDANCE,is_demo:false,skill_id:'peer-review-steps',title:'同伴互评四步',license:'作者本人撰写，仅限个人使用',materials:[]};
 const zip=zipSync({'SKILL.md':strToU8('---\nname: peer-review-steps\ndescription: x\n---\n# 同伴互评四步\n'),'guidance.json':strToU8(JSON.stringify(g))});
 const zi=await h.ok('POST','/skills/import',zip);const zid=zi.skillId;
 let zv=await h.ok('GET','/skills/'+zid);eq(zv.skill.upstream.kind,'zip');eq(zv.skill.upstream.redistributable,false,'a package without a license is not passed on by default');
 const ready=async(id)=>{const run=await h.ok('POST',`/skills/${id}/tests`);await h.ok('POST',`/skills/${id}/tests/confirm`,{testIds:run.run.results.filter(r=>r.verdict!=='fail').map(r=>r.testId)});
  const cur=await h.ok('GET','/skills/'+id);return h.ok('POST',`/skills/${id}/confirm`,{rules:true,rights:true,statement:'我逐条检查过步骤和判断规则，材料由我本人撰写。',hash:cur.skill.draftHash});};
 zv=await ready(zid);
 const gate=async(id,vis)=>(await h.ok('GET',`/skills/${id}/gate?version=1.0.0&visibility=${vis}${vis==='group'?'&group=班级A':''}`)).checks;
 ok((await gate(zid,'private')).find(c=>c.id==='upstream').ok,'private use is allowed');
 const grp=(await gate(zid,'group')).find(c=>c.id==='upstream');ok(!grp.ok&&/原作者授权/.test(grp.message),'publishing to a group needs permission');
 const refusedPub=await h.http('POST',`/skills/${zid}/publish`,{version:'1.0.0',visibility:'group',group:['班级A']});ok(refusedPub.body.error.detail.codes.includes('upstream'),'publish refused with the reason');
 eq(await code(h.ok('POST',`/skills/${zid}/upstream-permission`,{granted:true,statement:'短'})),'VALIDATION_FAILED','a real statement is needed');
 await h.ok('POST',`/skills/${zid}/upstream-permission`,{granted:true,statement:'这是我自己去年写的方法，原包也是我导出的。'});
 ok((await gate(zid,'group')).find(c=>c.id==='upstream').ok,'with the stated permission, group publishing is allowed');
 const zpub=await h.ok('POST',`/skills/${zid}/publish`,{version:'1.0.0',changelog:'初版',visibility:'group',group:['班级A']});
 eq(await code(h.ok('POST',`/skills/${tv.skill.id}/upstream-permission`,{granted:false})),'ok','permission can be revoked on an imported method');
 const blank=await h.ok('POST','/skills/drafts',{title:'自己写的方法',from:'blank'});
 eq(await code(h.ok('POST',`/skills/${blank.skillId}/upstream-permission`,{granted:true,statement:'不需要这项确认的方法'})),'STATE_CONFLICT','own methods need no such statement');

 // ——— export in the Agent Skills layout ————————————————————————————————————————
 const ex=await h.http('GET',`/skill-versions/${zpub.versionId}/export`);
 eq(ex.headers.get('content-disposition'),'attachment; filename="peer-review-steps-1.0.0.zip"');
 const files=Object.fromEntries(Object.entries(unzipSync(ex.body)).map(([k,b])=>[k,strFromU8(b)]));
 eq(P.checkAgentSkillPackage(files),[],'meets the WorkBuddy custom-Skill rules (root SKILL.md, name, description, text only, SemVer)');
 ok(Object.keys(files).filter(k=>!k.includes('/')).sort().join()==='LICENSE.txt,NOTICE.md,SKILL.md','root: SKILL.md, LICENSE.txt, NOTICE.md');
 ok(Object.keys(files).filter(k=>k.includes('/')).every(k=>k.startsWith('references/')),'everything else under references/');
 const fmt=files['SKILL.md'].split('---')[1];ok(/^name: peer-review-steps$/m.test(fmt)&&/^license: LICENSE\.txt$/m.test(fmt)&&/^metadata:\n  version: "1\.0\.0"/m.test(fmt),'front matter: name, license file, version');
 ok(/一次只做一步/.test(files['SKILL.md'])&&/progress\.md/.test(files['SKILL.md'])&&/每日提醒/.test(files['SKILL.md']),'the learner\'s assistant is told how to guide, keep progress and set reminders');
 ok(/作者确认已获得原作者授权：这是我自己去年写的方法/.test(files['NOTICE.md']),'the notice carries the stated permission');
 eq(JSON.parse(files['references/guidance.json']).skill_id,'peer-review-steps');ok(files['references/progress-template.md'].includes('| '),'progress template');
 // problems are found: wrapped folder, bad name, binary, too many files
 const probs=P.checkAgentSkillPackage({'pkg/SKILL.md':'---\nname: x\ndescription: y\n---\n','a.png':new Uint8Array([1])}).map(x=>x.code);
 ok(probs.includes('skill_md_root')&&probs.includes('binary'),'wrapped SKILL.md and binary files are reported');
 eq(P.checkAgentSkillPackage({'SKILL.md':'---\nname: Bad_Name\ndescription: y\nmetadata:\n  version: "v1"\n---\n'}).map(x=>x.code),['name','version'],'name and version rules');
 eq(P.checkAgentSkillPackage(Object.fromEntries([['SKILL.md','---\nname: abc\ndescription: y\n---\n'],...Array.from({length:300},(_,i)=>[`references/r${i}.md`,'x'])])).map(x=>x.code),['too_many_files']);
 // the exported ZIP imports back with its tests (references/tests.json)
 const back=await h.ok('POST','/skills/import',ex.body);const bv=await h.ok('GET','/skills/'+back.skillId);
 eq(bv.skill.draft.tests.length,g.tests.length,'tests read back from references/tests.json');ok(!bv.skill.draft.materials.some(m=>/progress-template|NOTICE|LICENSE/i.test(m.id+m.title)),'notice, license and template are not taken as materials');
 const zv1=(await h.ok('GET','/skills/'+zid)).versions[0];eq(zv1.hostCheck.ok,true);eq(zv1.packageName,'peer-review-steps');ok(zv1.upstream&&zv1.upstream.permission,'version shows its source and permission');

 // ——— publishing into the author's own GitHub repository (fake GitHub) ————————————————————
 const vid=zpub.versionId;
 eq((await h.ok('GET','/integrations/github')).github,{configured:false,variable:'GITHUB_PUBLISH_TOKEN'},'no token → not configured');
 eq(await code(h.ok('POST',`/skill-versions/${vid}/github/preview`,{repo:'teacher/teaching-skills'})),'REQUIRES_USER_INPUT','no token → says how to configure it');
 h.state.env.GITHUB_PUBLISH_TOKEN='REDACTED';
 eq((await h.ok('GET','/integrations/github')).github.configured,true);
 const view=JSON.stringify(await h.ok('GET','/skills/'+zid));ok(!view.includes('test-token'),'the token never reaches the page');
 eq(await code(h.ok('POST',`/skill-versions/${vid}/github/preview`,{repo:'not a repo'})),'VALIDATION_FAILED');
 eq(await code(h.ok('POST',`/skill-versions/${vid}/github/preview`,{repo:'teacher/missing'})),'NOT_FOUND');
 gh.repo('teacher/teaching-skills');// empty, public
 requests=[];
 const pv=await h.ok('POST',`/skill-versions/${vid}/github/preview`,{repo:'https://github.com/teacher/teaching-skills'});
 eq(pv.repo,{fullName:'teacher/teaching-skills',private:false,branch:'main',defaultBranch:'main',url:'https://github.com/teacher/teaching-skills',empty:true});
 ok(pv.warnings.some(w=>/公开仓库/.test(w)),'a public repository is pointed out');ok(pv.warnings.some(w=>/NOTICE\.md/.test(w)),'the notice is announced');
 eq(pv.install.claudeCode,['/plugin marketplace add teacher/teaching-skills','/plugin install peer-review-steps@teaching-skills']);eq(pv.install.workbuddyZip,'downloads/peer-review-steps-1.0.0.zip');
 ok(pv.changes.every(c=>c.action==='create')&&pv.changes.some(c=>c.path==='plugins/peer-review-steps/skills/peer-review-steps/SKILL.md'),'every file is new; the skill sits in the plugin layout');
 ok(requests.every(r=>r.method==='GET'),'a preview writes nothing');eq(gh.repos.get('teacher/teaching-skills').writes,0);
 eq(await code(h.ok('POST',`/skill-versions/${vid}/github/publish`,{repo:'teacher/teaching-skills',previewHash:'0'.repeat(64),confirm:true})),'STATE_CONFLICT','a stale preview is refused');
 eq(await code(h.ok('POST',`/skill-versions/${vid}/github/publish`,{repo:'teacher/teaching-skills',previewHash:pv.previewHash})),'VALIDATION_FAILED','explicit confirmation required');
 const done=await h.ok('POST',`/skill-versions/${vid}/github/publish`,{repo:'teacher/teaching-skills',previewHash:pv.previewHash,confirm:true},{idem:'gh-pub-0001'});
 ok(/^[0-9a-f]{40}$/.test(done.published.commit)&&done.published.url.endsWith('/plugins/peer-review-steps'),'commit and link returned');
 const writes=gh.repos.get('teacher/teaching-skills').writes;
 eq((await h.ok('POST',`/skill-versions/${vid}/github/publish`,{repo:'teacher/teaching-skills',previewHash:pv.previewHash,confirm:true},{idem:'gh-pub-0001'})).published.commit,done.published.commit,'same key → same answer');
 eq(gh.repos.get('teacher/teaching-skills').writes,writes,'and no second write');
 // what is in the repository now
 const mk=JSON.parse(gh.read('teacher/teaching-skills','.claude-plugin/marketplace.json'));
 eq(mk.name,'teaching-skills');eq(mk.owner,{name:g.author.display_name});eq(mk.plugins,[{name:'peer-review-steps',source:'./plugins/peer-review-steps',description:mk.plugins[0].description,version:'1.0.0'}]);
 ok(!mk.plugins[0].source.includes('..')&&/^[a-z0-9-]+$/.test(mk.name),'marketplace file follows Claude Code’s rules (name, owner, plugins with relative sources)');
 eq(JSON.parse(gh.read('teacher/teaching-skills','plugins/peer-review-steps/.claude-plugin/plugin.json')).name,'peer-review-steps','plugin manifest name = entry name');
 const repoSkill={};for(const [p] of gh.head('teacher/teaching-skills'))if(p.startsWith('plugins/peer-review-steps/skills/peer-review-steps/'))repoSkill[p.slice('plugins/peer-review-steps/skills/peer-review-steps/'.length)]=gh.read('teacher/teaching-skills',p);
 eq(P.checkAgentSkillPackage(repoSkill),[],'the skill folder in the repository is a valid Agent Skill');
 const wb=unzipSync(gh.readBytes('teacher/teaching-skills','downloads/peer-review-steps-1.0.0.zip'));
 ok(wb['SKILL.md']&&!Object.keys(wb).some(k=>k.startsWith('peer-review-steps/')),'WorkBuddy ZIP has SKILL.md at its root');
 eq(P.checkAgentSkillPackage(Object.fromEntries(Object.entries(wb).map(([k,b])=>[k,strFromU8(b)]))),[],'and passes the upload rules');
 const readme=gh.read('teacher/teaching-skills','README.md');ok(readme.includes(R.README_START)&&readme.includes('/plugin install peer-review-steps@teaching-skills'),'README carries install steps');
 const vAfter=(await h.ok('GET','/skills/'+zid)).versions[0];eq(vAfter.github.length,1);eq(vAfter.github[0].repo,'teacher/teaching-skills');
 ok(h.sql.prepare("SELECT 1 FROM u_audit WHERE action='skill_version.github_publish'").get(),'publishing is audited');
 // a second version: changed files update, unchanged stay, the old ZIP goes, README text outside the block is kept
 gh.pushOther('teacher/teaching-skills','README.md',readme.replace('# teaching-skills','# 我的教学技能\n\n老师自己写的介绍。'));
 let cur=await h.ok('GET','/skills/'+zid);
 await h.ok('PATCH',`/skills/${zid}/draft`,{version:cur.skill.version,draft:{description:cur.skill.draft.description+'（第二版）'}});
 await ready(zid);const zpub2=await h.ok('POST',`/skills/${zid}/publish`,{version:'1.1.0',changelog:'说明修订',visibility:'group',group:['班级A']});
 const pv2=await h.ok('POST',`/skill-versions/${zpub2.versionId}/github/preview`,{repo:'teacher/teaching-skills'});
 ok(pv2.counts.update>0&&pv2.counts.unchanged>0,'changed files update, unchanged ones are not re-sent');
 ok(pv2.changes.some(c=>c.path==='downloads/peer-review-steps-1.0.0.zip'&&c.action==='delete')&&pv2.changes.some(c=>c.path==='downloads/peer-review-steps-1.1.0.zip'&&c.action==='create'),'the old ZIP is replaced');
 // someone pushes between preview and publish: nothing is overwritten
 gh.pushOther('teacher/teaching-skills','notes.md','另一个人的提交');
 const w0=gh.repos.get('teacher/teaching-skills').writes;
 eq(await code(h.ok('POST',`/skill-versions/${zpub2.versionId}/github/publish`,{repo:'teacher/teaching-skills',previewHash:pv2.previewHash,confirm:true})),'STATE_CONFLICT','branch moved after the preview → refused');
 eq(gh.repos.get('teacher/teaching-skills').writes,w0,'nothing written');
 const pv3=await h.ok('POST',`/skill-versions/${zpub2.versionId}/github/preview`,{repo:'teacher/teaching-skills'});
 await h.ok('POST',`/skill-versions/${zpub2.versionId}/github/publish`,{repo:'teacher/teaching-skills',previewHash:pv3.previewHash,confirm:true});
 const readme2=gh.read('teacher/teaching-skills','README.md');ok(readme2.startsWith('# 我的教学技能\n\n老师自己写的介绍。')&&readme2.split(R.README_START).length===2,'the author’s README text is kept; one generated block');
 ok(gh.read('teacher/teaching-skills','notes.md')==='另一个人的提交','other files are left alone');ok(!gh.readBytes('teacher/teaching-skills','downloads/peer-review-steps-1.0.0.zip'),'old ZIP removed');
 eq(JSON.parse(gh.read('teacher/teaching-skills','.claude-plugin/marketplace.json')).plugins.map(p=>p.version),['1.1.0']);
 // an existing marketplace with other plugins is merged; a same-name plugin from elsewhere or an unreadable file stops the publish
 gh.repo('teacher/shared',{files:{'.claude-plugin/marketplace.json':JSON.stringify({name:'team-tools',owner:{name:'Team'},plugins:[{name:'formatter',source:'./plugins/formatter'}]}),'README.md':'# Team'}});
 const pvs=await h.ok('POST',`/skill-versions/${zpub2.versionId}/github/preview`,{repo:'teacher/shared'});
 await h.ok('POST',`/skill-versions/${zpub2.versionId}/github/publish`,{repo:'teacher/shared',previewHash:pvs.previewHash,confirm:true});
 const mk2=JSON.parse(gh.read('teacher/shared','.claude-plugin/marketplace.json'));eq(mk2.name,'team-tools');eq(mk2.plugins.map(p=>p.name),['formatter','peer-review-steps'],'other plugins kept');eq(pvs.install.claudeCode[1],'/plugin install peer-review-steps@team-tools');
 gh.repo('teacher/clash',{files:{'.claude-plugin/marketplace.json':JSON.stringify({name:'x',owner:{name:'x'},plugins:[{name:'peer-review-steps',source:{source:'github',repo:'other/thing'}}]})}});
 eq(await code(h.ok('POST',`/skill-versions/${zpub2.versionId}/github/preview`,{repo:'teacher/clash'})),'STATE_CONFLICT','a same-name plugin from elsewhere is not overwritten');
 gh.repo('teacher/broken',{files:{'.claude-plugin/marketplace.json':'{ not json'}});
 eq(await code(h.ok('POST',`/skill-versions/${zpub2.versionId}/github/preview`,{repo:'teacher/broken'})),'STATE_CONFLICT','an unreadable marketplace file is not overwritten');
 gh.repo('teacher/read-only',{push:false,files:{'README.md':'x'}});
 eq(await code(h.ok('POST',`/skill-versions/${zpub2.versionId}/github/preview`,{repo:'teacher/read-only'})),'FORBIDDEN','no push permission');
 eq(await code(h.ok('POST',`/skill-versions/${zpub2.versionId}/github/preview`,{repo:'teacher/teaching-skills',branch:'nope'})),'NOT_FOUND','missing branch');
 // what may not go out: a withdrawn version, an adapted method without permission, the sample space
 await h.ok('POST',`/skill-versions/${vid}/withdraw`,{reason:'换成 1.1.0'});
 eq(await code(h.ok('POST',`/skill-versions/${vid}/github/preview`,{repo:'teacher/teaching-skills'})),'STATE_CONFLICT','withdrawn versions are not published');
 const nlid=nl.skillId;const nlv=await h.ok('GET','/skills/'+nlid);
 await h.ok('PATCH',`/skills/${nlid}/draft`,{version:nlv.skill.version,draft:{...g,skill_id:'quiz-maker',title:'测验',materials:[]}});await ready(nlid);
 const nlpub=await h.ok('POST',`/skills/${nlid}/publish`,{version:'1.0.0',changelog:'私用'});
 eq(await code(h.ok('POST',`/skill-versions/${nlpub.versionId}/github/preview`,{repo:'teacher/teaching-skills'})),'FORBIDDEN','an unlicensed adaptation does not go to GitHub');
 await h.ok('POST','/demo/seed',{},{demo:true});const demoV=(await h.ok('GET','/library',undefined,{demo:true})).versions[0];
 eq(await code(h.ok('POST',`/skill-versions/${demoV.id}/github/preview`,{repo:'teacher/teaching-skills'},{demo:true})),'DEMO_ONLY','sample space never publishes');
 // other accounts see nothing
 h.setOwner('teacher-b');eq(await code(h.ok('POST',`/skill-versions/${zpub2.versionId}/github/preview`,{repo:'teacher/teaching-skills'})),'NOT_FOUND','another account cannot publish this version');
 eq(await code(h.ok('GET','/materials/'+a.material.id)),'NOT_FOUND','or read imported materials');h.setOwner('teacher-a');
 // English page: server messages come translated
 const en=await h.http('POST',`/skill-versions/${vid}/github/preview`,{repo:'teacher/teaching-skills'});ok(/withdrawn version/i.test(inEnglish(en.body.error.message)),'English message');
 ok(requests.length>0&&requests.every(r=>['api.github.com','raw.githubusercontent.com'].includes(r.host)),'only GitHub hosts were contacted for GitHub work (all fake)');
 // optional: write the fake repository's files out, to show what a real publish would put in a repository
 if(process.env.POJU_DUMP_REPO){const {mkdirSync,writeFileSync}=await import('node:fs');const {join,dirname}=await import('node:path');
  for(const [p] of gh.head('teacher/teaching-skills')){const out=join(process.env.POJU_DUMP_REPO,'teacher-teaching-skills',p);mkdirSync(dirname(out),{recursive:true});writeFileSync(out,gh.readBytes('teacher/teaching-skills',p));}}
 console.log(JSON.stringify({passed:true,checks,realProviderCalls:0,networkRequests:0,fakeGithubRepos:gh.repos.size}));
}finally{h.cleanup();}
