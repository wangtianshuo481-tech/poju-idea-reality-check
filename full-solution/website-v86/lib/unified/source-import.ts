// Outside sources for materials and methods (2026-11-12, 续八). An author brings what already exists instead of retyping
// it: a web page, a PDF link, the subtitle file of a teaching video, or an Agent Skill someone published on GitHub.
// Nothing here invents a format: pages keep their own text, subtitles are SubRip (.srt) or WebVTT (.vtt), and skills are
// read in the Agent Skills layout (a folder with SKILL.md). Pure: no I/O.
import {pageText} from './url-guard';

// ——— links ————————————————————————————————————————————————————————————
/** Video sites whose pages carry a player, not the lecture's words. Their subtitle file is the way in. */
const VIDEO_HOSTS=/(?:^|\.)(?:youtube\.com|youtu\.be|youtube-nocookie\.com|bilibili\.com|b23\.tv|v\.qq\.com|ixigua\.com|douyin\.com|iesdouyin\.com|kuaishou\.com|vimeo\.com|xiaohongshu\.com|icourse163\.org|coursera\.org\/lecture|ted\.com\/talks)$/i;
export function videoHost(u:URL):string|null{const h=u.hostname.toLowerCase().replace(/^www\./,'');return VIDEO_HOSTS.test(h)?h:null;}

export type GithubRef={owner:string;repo:string;/** ref and path segments as written after tree/ or blob/ (a ref may contain "/") */rest:string[];kind:'repo'|'tree'|'blob'|'raw'};
const GH_NAME=/^[A-Za-z0-9_.-]{1,100}$/;
/** github.com/{owner}/{repo}[/(tree|blob)/{ref}/{path}] or raw.githubusercontent.com/{owner}/{repo}/{ref}/{path}. */
export function parseGithubUrl(raw:string):GithubRef|null{
 let u:URL;try{u=new URL(raw.trim());}catch{return null;}
 if(u.protocol!=='https:')return null;
 const host=u.hostname.toLowerCase(),seg=u.pathname.split('/').filter(Boolean).map(s=>{try{return decodeURIComponent(s);}catch{return s;}});
 if(seg.some(s=>s==='..'||s==='.'))return null;
 if(host==='raw.githubusercontent.com'){if(seg.length<4||!GH_NAME.test(seg[0])||!GH_NAME.test(seg[1]))return null;return{owner:seg[0],repo:seg[1],rest:seg.slice(2),kind:'raw'};}
 if(host!=='github.com'&&host!=='www.github.com')return null;
 if(seg.length<2||!GH_NAME.test(seg[0])||!GH_NAME.test(seg[1]))return null;
 const repo=seg[1].replace(/\.git$/i,'');
 if(seg.length===2)return{owner:seg[0],repo,rest:[],kind:'repo'};
 if((seg[2]==='tree'||seg[2]==='blob')&&seg.length>=4)return{owner:seg[0],repo,rest:seg.slice(3),kind:seg[2] as 'tree'|'blob'};
 return null;
}
/** A file link on github.com is read from the raw file host, so the material holds the file and not GitHub's page around it. */
export function rawGithubFile(raw:string):string|null{
 const g=parseGithubUrl(raw);if(!g||g.kind!=='blob'||g.rest.length<2)return null;
 return`https://raw.githubusercontent.com/${g.owner}/${g.repo}/${g.rest.map(encodeURIComponent).join('/')}`;
}

// ——— web pages ————————————————————————————————————————————————————————
const decodeEntities=(t:string)=>t.replace(/&nbsp;/g,' ').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'").replace(/&#(\d+);/g,(_,n)=>{const c=Number(n);return c>0&&c<0x110000?String.fromCodePoint(c):' ';}).replace(/&amp;/g,'&');
function pageTitle(html:string):string{
 const og=html.match(/<meta[^>]+property=["']og:title["'][^>]*>/i)?.[0]?.match(/content=["']([^"']*)["']/i)?.[1];
 const t=og??html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]??'';
 return decodeEntities(t).replace(/\s+/g,' ').trim().slice(0,200);
}
/** Main text of a page, the way reader views do it: the <article> (or <main>) with the most text when it has real
 *  content, otherwise <body> without navigation, header, footer, aside and forms. */
export function htmlMain(html:string):{title:string;text:string}{
 const title=pageTitle(html);
 const clean=html.replace(/<!--[\s\S]*?-->/g,' ').replace(/<(script|style|noscript|template|svg|iframe)\b[\s\S]*?<\/\1>/gi,' ');
 const longest=(tag:string)=>{let best='';for(const m of clean.matchAll(new RegExp(`<${tag}\\b[\\s\\S]*?<\\/${tag}>`,'gi'))){const t=pageText(m[0]);if(t.length>best.length)best=t;}return best;};
 const art=longest('article');if(art.length>=200)return{title,text:art};
 const main=longest('main');if(main.length>=200)return{title,text:main};
 const body=(clean.match(/<body\b[\s\S]*<\/body>/i)?.[0]??clean).replace(/<(nav|header|footer|aside|form)\b[\s\S]*?<\/\1>/gi,' ');
 return{title,text:pageText(body)};
}

// ——— subtitles ————————————————————————————————————————————————————————
const TIME=/^\s*((?:\d{1,2}:)?\d{1,2}:\d{2}[.,]\d{1,3})\s*-->\s*((?:\d{1,2}:)?\d{1,2}:\d{2}[.,]\d{1,3})/;
function seconds(t:string){const p=t.replace(',','.').split(':').map(Number);return p.length===3?p[0]*3600+p[1]*60+p[2]:p[0]*60+p[1];}
const stamp=(s:number)=>{const h=Math.floor(s/3600),m=Math.floor(s%3600/60),x=Math.floor(s%60);const two=(n:number)=>String(n).padStart(2,'0');return h?`${h}:${two(m)}:${two(x)}`:`${two(m)}:${two(x)}`;};
export function looksLikeSubtitle(name:string,text:string){return /\.(srt|vtt)$/i.test(name)||/^\uFEFF?WEBVTT\b/.test(text)||/^\s*\d+\s*\n\s*(?:\d{1,2}:)?\d{1,2}:\d{2}[.,]\d{1,3}\s*-->/m.test(text.slice(0,2000));}
/** Spoken text of a SubRip or WebVTT file: cue numbers, timings, styling and the repeated lines of rolling captions
 *  removed. A [mm:ss] mark opens a paragraph about once a minute, so a passage can be found again in the video. */
export function subtitleText(raw:string,paragraphSeconds=60):{text:string;cues:number;duration:number|null}{
 const blocks=raw.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').split(/\n{2,}/);
 const paras:{at:number;lines:string[]}[]=[];let last='',cues=0,end:number|null=null;
 for(const b of blocks){
  const lines=b.split('\n');const ti=lines.findIndex(l=>TIME.test(l));
  if(ti<0)continue; // header, NOTE, STYLE, REGION or a stray number
  const m=lines[ti].match(TIME)!;const start=seconds(m[1]);end=Math.max(end??0,seconds(m[2]));cues++;
  const said=lines.slice(ti+1).map(l=>decodeEntities(l.replace(/<[^>]*>/g,'').replace(/\{\\[^}]*\}/g,'')).replace(/\s+/g,' ').trim()).filter(Boolean);
  for(const l of said){
   if(l===last)continue;last=l;
   const cur=paras[paras.length-1];
   if(!cur||start-cur.at>=paragraphSeconds)paras.push({at:start,lines:[l]});else cur.lines.push(l);
  }
 }
 const text=paras.map(p=>`[${stamp(p.at)}] `+p.lines.reduce((s,l)=>!s?l:/[\u3000-\u9fff\uff00-\uffef]$/.test(s)&&/^[\u3000-\u9fff\uff00-\uffef]/.test(l)?s+l:s+' '+l,'')).join('\n\n');
 return{text,cues,duration:end};
}

// ——— licenses of reused skills ————————————————————————————————————————
/** Licenses that allow passing a work on to others (with its notice kept). Anything else, or no license at all, means
 *  the author may study and use it privately but may not publish it onward without the original author's permission. */
export const REDISTRIBUTABLE=['MIT','MIT-0','Apache-2.0','BSD-2-Clause','BSD-3-Clause','ISC','0BSD','Unlicense','CC0-1.0','CC-BY-4.0','CC-BY-SA-4.0','MPL-2.0'] as const;
const SPDX_LOOKUP=new Map(REDISTRIBUTABLE.map(x=>[x.toLowerCase(),x]));
/** An SPDX identifier from a front-matter value or a LICENSE file's first lines; null when it cannot be told. */
export function detectLicense(text:string|null|undefined):string|null{
 if(!text)return null;const t=text.trim();if(!t)return null;
 const id=SPDX_LOOKUP.get(t.toLowerCase());if(id)return id;
 if(/^[A-Za-z0-9.+-]{2,40}$/.test(t))return t; // an identifier this build does not list (e.g. GPL-3.0, CC-BY-NC-4.0)
 const head=t.slice(0,1500);
 if(/MIT No Attribution/i.test(head))return 'MIT-0';
 if(/^\s*MIT License/i.test(head)||/Permission is hereby granted, free of charge/i.test(head))return 'MIT';
 if(/Apache License[\s\S]{0,40}Version 2\.0/i.test(head))return 'Apache-2.0';
 if(/This is free and unencumbered software released into the public domain/i.test(head))return 'Unlicense';
 if(/CC0 1\.0 Universal/i.test(head))return 'CC0-1.0';
 if(/BSD 3-Clause|Neither the name of/i.test(head))return 'BSD-3-Clause';
 if(/BSD 2-Clause/i.test(head))return 'BSD-2-Clause';
 if(/ISC License/i.test(head))return 'ISC';
 if(/Mozilla Public License,? (?:Version|v\.?) ?2\.0/i.test(head))return 'MPL-2.0';
 if(/Attribution-ShareAlike 4\.0/i.test(head))return 'CC-BY-SA-4.0';
 if(/Attribution-NonCommercial/i.test(head))return 'CC-BY-NC-4.0';
 if(/Attribution 4\.0 International/i.test(head))return 'CC-BY-4.0';
 if(/GNU GENERAL PUBLIC LICENSE/i.test(head))return 'GPL';
 return null;
}
export const redistributable=(spdx:string|null)=>!!spdx&&(REDISTRIBUTABLE as readonly string[]).includes(spdx);
