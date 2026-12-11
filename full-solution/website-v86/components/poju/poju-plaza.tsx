'use client';
// 分身广场 (2026-11-10): all of the owner's selves in one isometric square — the same drawing language as the 多分身办公室
// (our own SVG, Agents Office-like layout): one raised pod per self with its figure, desk signs for its goals, materials
// and tasks, a card saying what it is doing now, and the time line of what the owner and the selves said and did.
import {useMemo,useRef,useState} from 'react';
import type {StudioWorld} from '../../lib/studio-types';
import {when,opId,type Request} from './poju-api';
import {iso,pts,shade,Slab,Plant,PropDesk,Station,labelled,type P} from './poju-office-scene';
import {plazaModel,sceneOf,type PlazaSelf,type FeedItem,type FeedKind} from './poju-plaza-model';
import {t,tx} from './poju-i18n';

/** Where a self is and what it does in a scene ("书桌旁 · 写点东西", from sceneOf), each part in the interface language. */
const sceneText=(s:string)=>s.split(' · ').map(x=>t(x)).join(' · ');

const tint=(hex:string,f:number)=>{const n=parseInt(hex.slice(1),16),c=[(n>>16)&255,(n>>8)&255,n&255].map(v=>Math.round(v+(255-v)*f));return '#'+c.map(v=>v.toString(16).padStart(2,'0')).join('');};
const SLOTS:Record<string,P>={tl:[-12,0],t:[-8.6,-8.6],tr:[0,-12],r:[8.6,-8.6],br:[12,0],b:[8.6,8.6],bl:[0,12],l:[-8.6,8.6]};
const ORDER:Record<number,string[]>={1:['t'],2:['tl','tr'],3:['tl','t','tr'],4:['tl','tr','bl','br'],5:['tl','t','tr','bl','br'],6:['tl','t','tr','bl','b','br'],7:['tl','t','tr','r','bl','b','br'],8:['tl','t','tr','r','br','b','bl','l']};
const PW=6,PD=4.8,PH=.9;
const FIG:Record<string,string>={running:'running',wait:'wait',idle:'idle',new:'idle'};

export type Beat={actorId:string;line:string;caption:string};
export function PlazaScene({selves,onOpen,today,beat=null,pair=null}:{selves:PlazaSelf[];onOpen:(id:string)=>void;today:number;beat?:Beat|null;pair?:[string,string]|null}){
 const slots=ORDER[Math.min(8,selves.length)]??[];
 const pods=selves.slice(0,8).map((s,i)=>{const [cx,cy]=SLOTS[slots[i]];return{s,cx,cy};});
 const card=(cx:number,cy:number)=>{const [bx,by]=iso(cx-PW/2,cy-PD/2,PH),[px]=iso(cx,cy),side=px<-90?-1:px>90?1:0,cw=210,ch=118;return{x:bx+side*cw*.3-cw/2,y:by-ch-12,w:cw,h:ch};};
 const box=useMemo(()=>{const far=!pods.length;let x0=far?-440:-230,x1=far?440:230,y0=far?-300:-170,y1=far?280:150;for(const p of pods){const a=p.cx-PW/2,b=p.cy-PD/2;const L=iso(a,b+PD)[0],R=iso(a+PW,b)[0],B=iso(a+PW,b+PD)[1],c=card(p.cx,p.cy);x0=Math.min(x0,L-24,c.x-12);x1=Math.max(x1,R+24,c.x+c.w+12);y0=Math.min(y0,c.y-12);y1=Math.max(y1,B+30);}return{x:x0,y:y0,w:x1-x0,h:y1-y0};
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[selves.length]);
 const centre=iso(0,0,.5);
 return <div className="pj-sc pj-plaza-sc">
  <svg className="pj-sc-svg" viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`} role="img" aria-label={t('分身广场：你的每个分身一个工位')}>
   <defs><radialGradient id="pj-pl-glow"><stop offset="0" stopColor="#FFFFFF"/><stop offset="1" stopColor="#EEF1F4" stopOpacity="0"/></radialGradient></defs>
   <ellipse cx={0} cy={30} rx={520} ry={300} fill="url(#pj-pl-glow)"/>
   {pods.map(({s,cx,cy})=>{const len=Math.hypot(cx,cy),ux=cx/len,uy=cy/len,nx=-uy*.8,ny=ux*.8,a=3.6,e=len-2;return <polygon key={'w'+s.id} points={pts([iso(ux*a+nx,uy*a+ny,.12),iso(ux*e+nx,uy*e+ny,.12),iso(ux*e-nx,uy*e-ny,.12),iso(ux*a-nx,uy*a-ny,.12)])} fill="#E4D9C6" stroke="#D9CCB5" strokeWidth={.6}/>;})}
   <g>
    <Slab x={-3.6} y={-3.6} w={7.2} d={7.2} h={.5} top="#EDF0F5"/>
    <Slab x={-3.2} y={-3.2} w={6.4} d={6.4} h={.03} z={.5} top="#F5F7FA"/>
    <Slab x={-.9} y={-.9} w={1.8} d={1.8} h={.5} z={.53} top="#FFFFFF"/>
    <Plant x={-2.6} y={1.9} z={.53}/><Plant x={1.9} y={-2.6} z={.53}/>
   </g>
   {pods.map(({s,cx,cy})=>{const x=cx-PW/2,y=cy-PD/2,floor=tint(s.color,.82),hot=s.state==='running';
    return <g key={s.id} className="pj-sc-pod" role="button" tabIndex={0} aria-label={labelled(s.name,tx(s.doing))} onClick={()=>onOpen(s.id)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();onOpen(s.id);}}}>
     <Slab x={x} y={y} w={PW} d={PD} h={PH} top={floor} stroke="rgba(32,43,59,.12)"/>
     <Slab x={x+.3} y={y+.3} w={PW-.6} d={PD-.6} h={.03} z={PH} top={tint(s.color,.88)} stroke="rgba(255,255,255,.7)"/>
     {[{label:t('目标 {n}',{n:s.goals}),kind:'note' as const},{label:t('资料 {n}',{n:s.materials}),kind:'doc' as const},{label:t('事项 {n}',{n:s.tasks.length}),kind:'screen' as const,hot}].map((q,i)=><PropDesk key={i} x={x+.5+i*1.75} y={y+.45} z={PH} p={q}/>)}
     <Station x={x+PW/2-.95} y={y+PD-2.25} z={PH} color={s.color} state={beat?.actorId===s.id?'running':FIG[s.state]} label={s.name}/>
     <Plant x={x+PW-.85} y={y+PD-.85} z={PH}/><Plant x={x+.35} y={y+PD-.85} z={PH}/>
    </g>;})}
   {pair&&(()=>{const a=pods.find(p=>p.s.id===pair[0]),b=pods.find(p=>p.s.id===pair[1]);if(!a||!b)return null;const [x1,y1]=iso(a.cx,a.cy,1.4),[x2,y2]=iso(b.cx,b.cy,1.4),d=`M${x1},${y1} Q${(x1+x2)/2},${Math.min(y1,y2)-120} ${x2},${y2}`;return <g><path d={d} className="pj-sc-wire" data-kind="handoff" data-state="running"/><circle r={4.5} className="pj-sc-packet"><animateMotion dur="1.6s" repeatCount="indefinite" path={d}/></circle></g>;})()}
   <foreignObject x={centre[0]-130} y={centre[1]-86} width={260} height={70} className="pj-sc-fo">
    <div className="pj-sc-centre"><span className="pj-sc-brain" data-focus="no"><span className="pj-sc-brain-dot"/><b>{t('你')}</b><em>{selves.length?t('{n} 个分身',{n:selves.length}):t('还没有分身')}</em></span>{selves.length>0&&<span className="pj-sc-note">{t('今天 {n} 条动态',{n:today})}</span>}</div>
   </foreignObject>
   {pods.map(({s,cx,cy})=>{const c=card(cx,cy);
    return <foreignObject key={'c'+s.id} x={c.x} y={c.y} width={c.w} height={c.h} className="pj-sc-fo">
     <button type="button" className="pj-sc-card pj-pl-card" data-hot={s.state==='running'?'yes':undefined} style={{['--c' as any]:s.color}} onClick={()=>onOpen(s.id)}>
      <span className="pj-sc-card-h"><i/>{s.name}</span>
      <span className="pj-pl-doing" data-state={s.state}>{tx(s.doing)}</span>
      <span className="pj-sc-card-foot"><span>{t('目标')} <b>{s.goals}</b></span><span>{t('资料')} <b>{s.materials}</b></span><span>{t('事项')} <b>{s.tasks.length}</b></span></span>
     </button>
    </foreignObject>;})}
   {pods.map(({s,cx,cy})=>{const live=beat?.actorId===s.id,text=live?beat!.line:s.lastLine;if(!text)return null;const [hx,hy]=iso(cx-PW/2+PW/2-.95+.9,cy-PD/2+PD-2.25+1.75,PH),[px]=iso(cx,cy),side=px<-90?-1:px>90?1:0,bw=live?220:170,bh=live?96:52;
    return <foreignObject key={'b'+s.id} x={hx-bw/2+side*36} y={hy-46-bh} width={bw} height={bh} className="pj-sc-fo"><div className="pj-pl-bubble" data-live={live?'yes':undefined} style={{['--c' as any]:s.color}}><p>{text}</p>{live&&beat!.caption&&<small>{t('{caption}（构想）',{caption:sceneText(beat!.caption)})}</small>}{!live&&s.scene&&<small>{sceneText(s.scene)}</small>}</div></foreignObject>;})}
  </svg>
  {!selves.length&&<div className="pj-pl-empty"><p>{t('广场上还没有分身。建一个「求职中的我」「写论文的我」，以后这方面的事它都记得。')}</p><a className="pj-btn primary" href="#/me">{t('建立第一个分身')}</a></div>}
 </div>;
}

const KINDS:[FeedKind|'all',string][]=[['all','全部'],['talk','对话'],['scene','构想'],['research','研究'],['task','事项'],['about','目标和资料']];
export function Feed({items,showSelf=true,empty}:{items:FeedItem[];showSelf?:boolean;empty:string}){
 const [kind,setKind]=useState<FeedKind|'all'>('all');
 const shown=items.filter(i=>kind==='all'||i.kind===kind);
 return <section className="pj-feed" aria-label={t('动态')}>
  <div className="pj-of-filters" role="tablist">{KINDS.map(([k,label])=><button key={k} type="button" role="tab" aria-selected={kind===k} onClick={()=>setKind(k)}>{t(label)} <b>{k==='all'?items.length:items.filter(i=>i.kind===k).length}</b></button>)}</div>
  {shown.length?<ul className="pj-feed-list">{shown.map(i=><li key={i.key}><a href={i.go}>
   <i style={{background:i.who==='you'?'#202B3B':i.color}} aria-hidden="true"/>
   <span>{showSelf&&<b>{i.who==='you'?t('你 → {name}',{name:i.selfName}):i.selfName}</b>}<span>{tx(i.text)}</span></span>
   <small>{when(i.at)}</small></a></li>)}</ul>:<p className="pj-muted">{tx(empty)}</p>}
 </section>;
}

const SCENE_START='我们不急着决定。就从现在的处境，看看接下来一个小片段。';
const sleep=(ms:number)=>new Promise(r=>setTimeout(r,ms));
export function Plaza({world,tasks,request,onChanged}:{world:StudioWorld;tasks:any[]|null;request:Request;onChanged:()=>Promise<void>}){
 const m=useMemo(()=>plazaModel(world,tasks??[]),[world,tasks]);
 const [beat,setBeat]=useState<Beat|null>(null),[pair,setPair]=useState<[string,string]|null>(null),[playing,setPlaying]=useState<{id:string;n:number;of:number}|null>(null),[err,setErr]=useState('');
 const stopped=useRef(false);
 // One imagined scene: a single model call, then each beat is kept (advance) and shown in turn; it can be stopped.
 const play=async(kind:'explore'|'duet',selfId:string,text:string,otherSelfId?:string)=>{
  const s=(world.selves as any[]).find(x=>x.id===selfId);if(!s||playing)return;setErr('');stopped.current=false;
  try{
   setPlaying({id:'',n:0,of:0});if(otherSelfId)setPair([selfId,otherSelfId]);
   let run=(await request('/api/runs',{operationId:opId(),generation:world.generation,selfId,baseVersion:s.version,kind,text,materialIds:[],...otherSelfId?{otherSelfId}:{}})).run;
   if(run.status==='failed')throw Error(run.error?.message||'这一幕没有展开，原话已保留。');
   for(let i=0;['ready','running'].includes(run.status)&&run.index<run.beats.length&&i<4;i++){
    if(stopped.current){await request(`/api/runs/${encodeURIComponent(run.id)}/stop`,{generation:world.generation,operationId:opId()});break;}
    const b=run.beats[run.index];setPlaying({id:run.id,n:run.index+1,of:run.beats.length});
    run=(await request(`/api/runs/${encodeURIComponent(run.id)}/advance`,{generation:world.generation,expectedIndex:run.index,operationId:`advance-${run.id}-${run.index}`})).run;
    setBeat({actorId:b.actorId,line:b.line,caption:sceneOf(b.target,b.action)});await sleep(2600);
   }
  }catch(e:any){setErr(e.code==='run_active'?'上一幕还没结束，先等它播完或停止。':e.code==='model_not_configured'?'AI 还没有连接。':e.message);}
  finally{setPlaying(null);setPair(null);await onChanged().catch(()=>{});setTimeout(()=>setBeat(null),2500);}
 };
 return <div className="pj-plaza">
  <div className="pj-plaza-stage">
   <header className="pj-plaza-head"><h1>{t('分身广场')}</h1><p className="pj-muted">{t('你的每个分身都在这里。点一个分身，进入它的工作室：和它说话，看它的目标、资料、做过的事和成果。')}</p></header>
   <PlazaScene selves={m.selves} onOpen={id=>{location.hash=`#/self/${id}`;}} today={m.counts.today} beat={beat} pair={pair}/>
  </div>
  <aside className="pj-of-panel pj-plaza-panel" aria-label={t('分身动态')}>
   {m.selves.length>0&&<ScenePanel selves={m.selves} configured={!!(world as any).ai?.configured} playing={playing} err={err} onPlay={play} onStop={()=>{stopped.current=true;}}/>}
   <header className="pj-of-status-h"><h2>{t('分身动态')}</h2><small>{t('{n} 个分身',{n:m.counts.selves})}{m.counts.running?' · '+t('{n} 个正在工作',{n:m.counts.running}):''}{m.counts.waiting?' · '+t('{n} 件等你',{n:m.counts.waiting}):''}</small></header>
   <Feed items={m.feed} empty={m.selves.length?t('还没有动态。和分身说句话，或用它开始一件事。'):t('建立分身后，这里会按时间列出你们说的话、做的事。')}/>
   <div className="pj-of-panel-foot"><a className="pj-btn" href="#/me">{t('管理分身')}</a></div>
  </aside>
 </div>;
}

function ScenePanel({selves,configured,playing,err,onPlay,onStop}:{selves:PlazaSelf[];configured:boolean;playing:{id:string;n:number;of:number}|null;err:string;onPlay:(kind:'explore'|'duet',self:string,text:string,other?:string)=>void;onStop:()=>void}){
 const [mode,setMode]=useState<'explore'|'duet'>('explore'),[a,setA]=useState(selves[0]?.id??''),[b,setB]=useState(selves[1]?.id??''),[text,setText]=useState('');
 const self=selves.find(s=>s.id===a)??selves[0],other=selves.find(s=>s.id===b&&s.id!==self?.id)??selves.find(s=>s.id!==self?.id);
 const can=configured&&!playing&&!!self&&!self.paused&&(mode==='explore'||(!!other&&!!text.trim()));
 return <section className="pj-pl-scene" aria-label={t('看一幕')}>
  <div className="pj-pl-scene-tabs" role="tablist"><button role="tab" aria-selected={mode==='explore'} onClick={()=>setMode('explore')}>{t('展开一幕')}</button><button role="tab" aria-selected={mode==='duet'} onClick={()=>setMode('duet')} disabled={selves.length<2} title={selves.length<2?t('需要两个分身'):undefined}>{t('两个分身对话')}</button></div>
  <div className="pj-pl-scene-row"><select value={self?.id} onChange={e=>setA(e.target.value)} aria-label={t('哪个分身')}>{selves.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select>
   {mode==='duet'&&<><span>{t('和')}</span><select value={other?.id} onChange={e=>setB(e.target.value)} aria-label={t('和哪个分身')}>{selves.filter(s=>s.id!==self?.id).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></>}</div>
  <textarea value={text} maxLength={mode==='duet'?1200:4000} rows={2} onChange={e=>setText(e.target.value)} placeholder={mode==='duet'?t('聊什么？比如：同样是没精神的晚上，你们会怎样度过？'):t('想看它此刻做什么（可以不写）')}/>
  {playing?<div className="pj-row"><span className="pj-pl-scene-now">{playing.of?t('正在播第 {n}/{of} 段',{n:playing.n,of:playing.of}):t('正在展开…')}</span><button className="pj-btn" onClick={onStop}>{t('停止')}</button></div>
   :<button className="pj-btn primary" disabled={!can} onClick={()=>mode==='duet'&&other?onPlay('duet',self!.id,text.trim(),other.id):onPlay('explore',self!.id,text.trim()||t(SCENE_START))}>{mode==='duet'?t('听它们聊这一幕'):t('让这一幕展开')}</button>}
  {err&&<p className="pj-error" role="alert">{tx(err)}</p>}
  <p className="pj-muted">{t('这是构想的生活片段，不是对未来的预测。最多三段，可以随时停止；每次调用一次 AI。')}{mode==='duet'?t('只共享这两个分身的设定和这次的话题，不共享各自的私聊和记忆。'):''}{!configured?' '+t('AI 还没有连接。'):''}{self?.paused?' '+t('这个分身暂停中。'):''}</p>
 </section>;
}
