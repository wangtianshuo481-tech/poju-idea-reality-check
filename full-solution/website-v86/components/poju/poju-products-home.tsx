'use client';
// 首页 (2026-11-11): the three products, and what to continue in each. The cards keep their Chinese source and are
// shown through t(); the "continue" lines are built while rendering, so a language change re-renders them.
import {useEffect,useState} from 'react';
import type {StudioWorld} from '../../lib/studio-types';
import {when,type Request} from './poju-api';
import {t,tx} from './poju-i18n';

const PRODUCTS=[
 {key:'a',href:'#/decide',name:'破局决策',line:'一件还没决定的事',body:'分清事实和未知，列出几条实质不同的路，程序核算钱、时间和截止，写出第一步；有新情况只更新受影响的部分。',cta:'理清一件事'},
 {key:'b',href:'#/coach',name:'分身指导',line:'想做成或学会一件事',body:'一步一个通过标准，卡住时按需给提示到完整示范；看提示通过和独立通过分开记，最后用新题和隔天再测确认真会了。',cta:'开始一次指导'},
 {key:'c',href:'#/teach',name:'教学制作台',line:'把自己的方法教给别人',body:'按你的资料起草方法，逐条改步骤、提示、常见错误和标准；试教后发布固定版本，学员卡在哪里会回到你这里。',cta:'做一套方法'},
];

type Item={href:string;title:string;at:string;p:string;d?:any;c?:any;m?:any};
/** The grey line under an item: product and where it stands, parts joined by " · ". */
function meta(x:Item){
 const parts:string[]=[];
 if(x.d){const d=x.d;parts.push(t('破局决策'),tx(d.stage));if(d.stale)parts.push(t('{n} 条路线待更新',{n:d.stale}));}
 else if(x.c){const c=x.c;parts.push(t('分身指导'),c.planned?t('独立通过 {done}/{total}',{done:c.summary.independent,total:c.summary.steps}):t('还没设计步骤'));if(c.retentionDue&&Date.parse(c.retentionDue)<=Date.now())parts.push(t('该再测了'));}
 else{const m=x.m;parts.push(t('教学制作台'),m.lastVersion?`v${m.lastVersion.number}`:t('草稿'));if(m.changedSincePublish)parts.push(t('有未发布的修改'));}
 return parts.join(' · ');
}

export function ProductsHome({world,request}:{world:StudioWorld;request:Request}){
 const [items,setItems]=useState<Item[]|null>(null),[error,setError]=useState('');
 useEffect(()=>{(async()=>{try{
  const [a,b,c]=await Promise.all([request('/api/decisions'),request('/api/coachings'),request('/api/teach/methods')]);
  if([a,b,c].some(v=>v.ownerKey!==world.ownerKey))throw Error('账户已改变，请刷新。');
  const list:Item[]=[...a.decisions.filter((d:any)=>!d.archived).map((d:any)=>({href:'#/decide/'+d.id,title:d.title,at:d.updatedAt,p:'a',d})),
   ...b.coachings.filter((x:any)=>!x.archived).map((x:any)=>({href:'#/coach/'+x.id,title:x.goal,at:x.updatedAt,p:'b',c:x})),
   ...c.methods.filter((m:any)=>!m.archived).map((m:any)=>({href:'#/teach/'+m.id+'/edit',title:m.title,at:m.updatedAt,p:'c',m}))];
  setItems(list.sort((x,y)=>y.at.localeCompare(x.at)).slice(0,8));}catch(e:any){setError(e.message);}})();},[request,world.ownerKey]);
 return <div className="pj-home pj-phome">
  <section className="pj-hero"><h1>{t('今天想处理哪一类事？')}</h1><p>{t('三件事各有自己的做法和完成标准。所有内容只有你能看到。')}</p></section>
  <div className="pj-pcards">{PRODUCTS.map(p=><a key={p.key} className="pj-pcard" data-p={p.key} href={p.href}><span className="pj-pcard-line">{t(p.line)}</span><strong>{t(p.name)}</strong><p>{t(p.body)}</p><em>{t(p.cta)} →</em></a>)}</div>
  <section className="pj-continue"><h2>{t('接着做')}</h2>
   {error?<p className="pj-error">{tx(error)}</p>:items===null?<p className="pj-muted">{t('正在载入…')}</p>:items.length?<div className="pj-clist">{items.map(x=><a key={x.href} className="pj-continue-row" data-p={x.p} href={x.href}><strong>{x.title||(x.c?t('一次指导'):'')}</strong><span>{meta(x)} · {when(x.at)}</span><em>{t('继续')}</em></a>)}</div>
    :<p className="pj-muted">{t('还没有开始任何一件。选上面一个开始。')}</p>}
  </section>
  <p className="pj-muted pj-small pj-more-note">{t('以前的「随手问」「我的事项」「分身广场」「发现指导」都还在，在左边「更多」里。')}</p>
 </div>;
}
