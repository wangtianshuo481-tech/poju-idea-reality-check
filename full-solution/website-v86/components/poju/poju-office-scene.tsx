'use client';
// 多分身办公室 · 场景 (2026-11-10, v3): an isometric office drawn in SVG (our own drawing, no third-party art), laid out the
// way Agents Office lays out departments: raised pods round a central platform, each pod furnished with what that
// participant is actually working on (one labelled desk per source read, hand-off note, checked quotes), the participant
// at the front desk, a compact number card beside each pod, wires between them, and the task itself on the platform.
// Every label and number comes from the office model; nothing is decoration except the plants.
import {useEffect,useMemo,useRef,useState,type KeyboardEvent as KE} from 'react';
import type {Desk} from './poju-office-model';
import {t,tx,currentLang} from './poju-i18n';

const W=26,H=13,Z=13;
export type P=[number,number];
export const iso=(x:number,y:number,z=0):P=>[(x-y)*W,(x+y)*H-z*Z];
export const pts=(a:P[])=>a.map(p=>p[0].toFixed(1)+','+p[1].toFixed(1)).join(' ');
export const shade=(hex:string,f:number)=>{const n=parseInt(hex.slice(1),16),c=[(n>>16)&255,(n>>8)&255,n&255].map(v=>Math.max(0,Math.min(255,Math.round(v*f))));return '#'+c.map(v=>v.toString(16).padStart(2,'0')).join('');};
/** "Name: value" in an accessible label, with the colon of the interface language. */
export const labelled=(name:string,value:string)=>name+(currentLang()==='en'?': ':'：')+value;
/** A desk's status in the interface language (a status of several items is translated item by item). */
export const deskStatus=(d:Desk)=>d.parts?d.parts.map(tx).join(' '):tx(d.status);
/** Rough rendered width of a label: CJK glyphs are square, the rest about half. */
const tw=(s:string,fs:number)=>[...s].reduce((n,ch)=>n+(/[⺀-￿]/.test(ch)?fs:fs*.6),0);

/** A raised slab: top face plus the two faces turned to the viewer. */
export function Slab({x,y,w,d,h,top,z=0,stroke='rgba(32,43,59,.10)'}:{x:number;y:number;w:number;d:number;h:number;top:string;z?:number;stroke?:string}){
 const t=z+h,a=iso(x,y,t),b=iso(x+w,y,t),c=iso(x+w,y+d,t),e=iso(x,y+d,t);
 return <g><polygon points={pts([e,c,iso(x+w,y+d,z),iso(x,y+d,z)])} fill={shade(top,.86)} stroke={stroke}/><polygon points={pts([b,c,iso(x+w,y+d,z),iso(x+w,y,z)])} fill={shade(top,.74)} stroke={stroke}/><polygon points={pts([a,b,c,e])} fill={top} stroke={stroke}/></g>;
}
/** A small white name tag floating over a desk, like a desk sign. */
export function Tag({x,y,text,hot,off}:{x:number;y:number;text:string;hot?:boolean;off?:boolean}){
 const w=tw(text,10.5)+16;
 return <g className="pj-sc-tag" data-hot={hot?'yes':undefined} data-off={off?'yes':undefined}>
  <line x1={x} y1={y+6} x2={x} y2={y+15} stroke="#C3CAD4" strokeWidth={1}/>
  <rect x={x-w/2} y={y-8.5} width={w} height={17} rx={8.5}/>
  <text x={x} y={y+3.8} textAnchor="middle">{text}</text>
 </g>;
}
export function Plant({x,y,z}:{x:number;y:number;z:number}){
 const [px,py]=iso(x+.22,y+.22,z+.45);
 return <g aria-hidden="true"><Slab x={x} y={y} w={.45} d={.45} h={.45} z={z} top="#C9B79C"/><ellipse cx={px} cy={py-7} rx={8} ry={9} fill="#6F9A5E"/><ellipse cx={px-3} cy={py-11} rx={5} ry={6} fill="#86B072"/></g>;
}
export type SceneProp={label:string;kind:'doc'|'out'|'check'|'note'|'screen';hot?:boolean;off?:boolean};
/** One side desk holding one thing the participant is working on. */
export function PropDesk({x,y,z,p}:{x:number;y:number;z:number;p:SceneProp}){
 const top=z+.55,[tx,ty]=iso(x+.75,y+.45,top+1.5);
 return <g opacity={p.off?.5:1}>
  <Slab x={x} y={y} w={1.5} d={.9} h={.55} z={z} top="#EFE6D6"/>
  {p.kind==='doc'&&[0,1,2].map(i=><Slab key={i} x={x+.35+i*.04} y={y+.2} w={.75} d={.5} h={.07} z={top+i*.08} top={i%2?'#F4F1EA':'#FFFFFF'}/>)}
  {p.kind==='screen'&&<><Slab x={x+.25} y={y+.15} w={.1} d={.6} h={.55} z={top} top="#3B4656"/><Slab x={x+.6} y={y+.25} w={.6} d={.4} h={.04} z={top} top="#D7DCE3"/></>}
  {p.kind==='out'&&<><Slab x={x+.3} y={y+.18} w={.9} d={.55} h={.18} z={top} top="#7FA2C8"/><Slab x={x+.4} y={y+.26} w={.7} d={.4} h={.05} z={top+.18} top="#FFFFFF"/></>}
  {p.kind==='check'&&<><Slab x={x+.35} y={y+.2} w={.75} d={.5} h={.06} z={top} top="#FFFFFF"/>{(()=>{const [cx,cy]=iso(x+.72,y+.45,top+.06);return <path d={`M${cx-5},${cy} l3.5,3.5 l6,-7`} stroke="#2E7D4F" strokeWidth={2} fill="none"/>;})()}</>}
  {p.kind==='note'&&<Slab x={x+.4} y={y+.2} w={.6} d={.5} h={.05} z={top} top="#F2D27A"/>}
  <Tag x={tx} y={ty} text={p.label} hot={p.hot} off={p.off}/>
 </g>;
}
/** The participant's own desk: desk, monitor, chair and the figure, its state shown on the figure. */
export function Station({x,y,z,color,state,label}:{x:number;y:number;z:number;color:string;state:string;label?:string}){
 const [hx,hy]=iso(x+.9,y+1.75,z);
 const ghost=state==='off';
 return <g opacity={ghost?.6:1}>
  <Slab x={x} y={y} w={1.9} d={1} h={.75} z={z} top="#E9DFCF"/>
  <Slab x={x+.35} y={y+.12} w={.12} d={.75} h={.62} z={z+.75} top="#3B4656"/>
  <Slab x={x+.9} y={y+.3} w={.6} d={.4} h={.04} z={z+.75} top="#D7DCE3"/>
  <Slab x={x+.7} y={y+1.35} w={.6} d={.55} h={.5} z={z} top="#9AA4B1"/>
  <g className="pj-sc-figure" data-state={state}>
   <ellipse cx={hx} cy={hy-16} rx={10} ry={11.5} fill={ghost?'#fff':color} stroke={ghost?'#9AA4B1':'none'} strokeDasharray={ghost?'2 2':undefined}/>
   <circle cx={hx} cy={hy-34} r={8} fill={ghost?'#fff':'#F2D7C2'} stroke={ghost?'#9AA4B1':shade(color,.8)} strokeWidth={1.2}/>
   {state==='running'&&<g className="pj-sc-typing"><circle cx={hx+13} cy={hy-42} r={2.2}/><circle cx={hx+19} cy={hy-42} r={2.2}/><circle cx={hx+25} cy={hy-42} r={2.2}/></g>}
   {state==='done'&&<g><circle cx={hx+10} cy={hy-40} r={6.5} fill="#2E7D4F"/><path d={`M${hx+7},${hy-40} l2,2.5 l4,-5`} stroke="#fff" strokeWidth={1.6} fill="none"/></g>}
   {state==='wait'&&<g><circle cx={hx+10} cy={hy-40} r={7} fill="#B7791F"/><text x={hx+10} y={hy-36.5} textAnchor="middle" fontSize={10} fontWeight={700} fill="#fff">!</text></g>}
  </g>
  {label&&<text x={hx} y={hy+16} textAnchor="middle" className="pj-sc-label name">{label}</text>}
 </g>;
}

type Pod={id:string;desk?:Desk;cx:number;cy:number;w:number;d:number;color:string;kind:string};
const SLOTS:Record<string,P>={tl:[-12.5,0],t:[-8.8,-8.8],tr:[0,-12.5],r:[9.2,-9.2],br:[12.5,0],b:[9.2,9.2],bl:[0,12.5],l:[-9.2,9.2]};
const ROLE_SLOTS:Record<number,string[]>={1:['t'],2:['tl','tr'],3:['tl','t','tr']};
const FLOOR:Record<string,string>={lead:'#D9E4F1',assistant:'#E1E5EA',role0:'#D8E5EF',role1:'#E0E9D3',role2:'#EEDFCF',owner:'#E4DEEE',shelf:'#E3ECDF',ghost:'#F1F3F6'};
const PW=6,PD=4.8,PH=.9;

export type SceneCard={id:string;title:string;dot:string;big:string;unit:string;rows:[string,string][];foot:[string,number][];hot?:boolean};
export function OfficeScene({desks,team,teamState,edges,shelf,mainLabel,versions:drafts=0,taskLabel,centreNote,cards,props,focus,onFocus,status}:{desks:Desk[];team:any;teamState:string|null;edges:any[];shelf:any[];mainLabel:string;versions?:number;taskLabel:string;centreNote:string;cards:Record<string,SceneCard>;props:Record<string,SceneProp[]>;focus:string|null;onFocus:(id:string|null)=>void;status:string}){
 // Lay the pods out on a ring around the task platform.
 const pods=useMemo(()=>{const out:Pod[]=[];const roles=desks.filter(d=>d.kind==='role');const rs=ROLE_SLOTS[roles.length]??[];
  roles.forEach((d,i)=>{const [cx,cy]=SLOTS[rs[i]];out.push({id:d.id,desk:d,cx,cy,w:PW,d:PD,color:d.color,kind:'role'+i});});
  const lead=desks.find(d=>d.id==='lead');if(lead){const [cx,cy]=SLOTS.bl;out.push({id:'lead',desk:lead,cx,cy,w:PW,d:PD,color:lead.color,kind:lead.kind});}
  const owner=desks.find(d=>d.id==='owner');if(owner){const [cx,cy]=SLOTS.br;out.push({id:'owner',desk:owner,cx,cy,w:PW,d:PD,color:owner.color,kind:'owner'});}
  const shelfSlot=roles.length===1?'tl':roles.length===3?'b':'t';const [sx,sy]=SLOTS[shelfSlot];out.push({id:'shelf',cx:sx,cy:sy,w:PW,d:PD,color:'#5B7F62',kind:'shelf'});
  // Selves that only supplied material, or might be relevant, stand aside in the first free places.
  const used=new Set([...rs,shelfSlot,'bl','br']),free=['tr','tl','r','l','b'].filter(k=>!used.has(k));
  const aside=desks.filter(d=>d.kind==='supplier'||d.kind==='candidate');
  aside.slice(0,2).forEach((d,i)=>{const [cx,cy]=SLOTS[free[i]];out.push({id:d.id,desk:d,cx,cy,w:4.4,d:3.6,color:d.color,kind:'ghost'});});
  return out;},[desks]);
 const podOf=(id:string)=>id.startsWith('shelf:')?pods.find(p=>p.id==='shelf'):id==='table'?{id:'table',cx:0,cy:0,w:8,d:8,color:'#244E91',kind:'table'} as Pod:pods.find(p=>p.id===id);
 const top=(p:Pod,z=PH):P=>iso(p.cx,p.cy,z);
 // Where each pod's card sits: above the pod's back corner, pushed outward on the sides so the pod stays visible.
 const cardBox=(p:Pod)=>{const ghost=p.kind==='ghost',cw=ghost?170:196,ch=ghost?78:142;const x0=p.cx-p.w/2,y0=p.cy-p.d/2;const [bx,by]=iso(x0,y0,PH);const [px]=iso(p.cx,p.cy);
  const side=px<-90?-1:px>90?1:0;return{x:bx+side*cw*.32-cw/2,y:by-ch-14,w:cw,h:ch,ax:bx,ay:by};};
 // Camera: the overview frames every pod and card; a focused pod is brought close.
 const full=useMemo(()=>{let x0=-260,x1=260,y0=-200,y1=160;
  for(const p of pods){const a=p.cx-p.w/2,b=p.cy-p.d/2;const L=iso(a,b+p.d)[0],R=iso(a+p.w,b)[0],B=iso(a+p.w,b+p.d)[1];const c=cardBox(p);
   x0=Math.min(x0,L-14,c.x-10);x1=Math.max(x1,R+14,c.x+c.w+10);y0=Math.min(y0,c.y-12);y1=Math.max(y1,B+40);}
  return{x:x0,y:y0,w:x1-x0,h:y1-y0};
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[pods]);
 const target=useMemo(()=>{if(!focus)return full;const p=podOf(focus);if(!p)return full;const [x,y]=top(p);return{x:x-265,y:y-262,w:530,h:370};
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[focus,pods,full]);
 const [zoom,setZoom]=useState(1);
 const [view,setView]=useState(full);const cur=useRef(full);
 useEffect(()=>{const goal={x:target.x+target.w*(1-1/zoom)/2,y:target.y+target.h*(1-1/zoom)/2,w:target.w/zoom,h:target.h/zoom},from={...cur.current},t0=performance.now(),ms=matchMedia('(prefers-reduced-motion: reduce)').matches?0:380;let raf=0;
  const step=(t:number)=>{const k=ms?Math.min(1,(t-t0)/ms):1,e=1-Math.pow(1-k,3);const v={x:from.x+(goal.x-from.x)*e,y:from.y+(goal.y-from.y)*e,w:from.w+(goal.w-from.w)*e,h:from.h+(goal.h-from.h)*e};cur.current=v;setView(v);if(k<1)raf=requestAnimationFrame(step);};raf=requestAnimationFrame(step);return()=>cancelAnimationFrame(raf);},[target,zoom]);
 useEffect(()=>{setZoom(1);},[focus]);
 // Focusing one pod keeps it and the pods it is wired to; everything else steps back.
 const end=(v:string)=>v.startsWith('shelf:')?'shelf':v;
 const linked=(a:string,b:string)=>edges.some(e=>{const f=end(e.from),t=end(e.to);return f===a&&t===b||f===b&&t===a;});
 const dim=(id:string)=>!!focus&&focus!==id&&!linked(focus,id);
 const wireDim=(e:any)=>!!focus&&end(e.from)!==focus&&end(e.to)!==focus;
 const key=(id:string)=>(e:KE)=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();onFocus(focus===id?null:id);}};
 // Wires: what each role read, what it handed on, what went into the result.
 const wire=(e:any)=>{const a=podOf(e.from),b=podOf(e.to);if(!a||!b)return null;const [x1,y1]=top(a,1.2),[x2,y2]=top(b,1.2);const lift=e.kind==='handoff'?110:50;const mx=(x1+x2)/2,my=Math.min(y1,y2)-lift;return{d:`M${x1},${y1} Q${mx},${my} ${x2},${y2}`,mx,my:(y1+y2)/2*.5+my*.5};};
 const centre=iso(0,0,.5);
 // Pages of the current draft stacked on the platform (the label is in the interface language, so the count comes as a number).
 const versions=Math.min(4,Math.max(0,drafts));
 return <div className="pj-sc" data-focus={focus?'yes':'no'}>
  <svg className="pj-sc-svg" viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`} role="img" aria-label={t('办公室全景：每个参与者一个工位')} onClick={e=>{if(e.target===e.currentTarget)onFocus(null);}}>
   <defs><radialGradient id="pj-sc-glow"><stop offset="0" stopColor="#FFFFFF"/><stop offset="1" stopColor="#EEF1F4" stopOpacity="0"/></radialGradient></defs>
   <ellipse cx={0} cy={40} rx={520} ry={300} fill="url(#pj-sc-glow)"/>
   {/* walkways from the task platform to every pod */}
   {pods.map(p=>{const len=Math.hypot(p.cx,p.cy),ux=p.cx/len,uy=p.cy/len,nx=-uy*.8,ny=ux*.8,s=3.8,e=len-2;return <polygon key={'walk'+p.id} points={pts([iso(ux*s+nx,uy*s+ny,.12),iso(ux*e+nx,uy*e+ny,.12),iso(ux*e-nx,uy*e-ny,.12),iso(ux*s-nx,uy*s-ny,.12)])} fill="#E4D9C6" stroke="#D9CCB5" strokeWidth={.6} opacity={dim(p.id)?.35:1}/>;})}
   {/* the task platform */}
   <g className="pj-sc-pod" data-dim={dim('table')?'yes':undefined} role="button" tabIndex={0} aria-label={t('这件事：{task}',{task:taskLabel})} aria-pressed={focus==='table'} onClick={()=>onFocus(focus==='table'?null:'table')} onKeyDown={key('table')}>
    <Slab x={-4} y={-4} w={8} d={8} h={.5} top="#EDF0F5"/>
    <Slab x={-3.6} y={-3.6} w={7.2} d={7.2} h={.03} z={.5} top="#F5F7FA"/>
    <Slab x={-1.5} y={-1.2} w={3} d={2.4} h={.4} z={.53} top="#FFFFFF"/>
    {Array.from({length:Math.max(1,versions)}).map((_,i)=><Slab key={i} x={-1.05} y={-.8} w={2.1} d={1.6} h={.09} z={.93+i*.13} top={versions?(i%2?'#F7F4EC':'#FFFFFF'):'#EEF1F5'}/>)}
   </g>
   {pods.map(p=>{const x=p.cx-p.w/2,y=p.cy-p.d/2,floor=FLOOR[p.kind]??'#E3E6EA',st=p.desk?.state??'idle',pr=(props[p.id]??[]).slice(0,3);
    return <g key={p.id} className="pj-sc-pod" data-kind={p.kind} data-dim={dim(p.id)?'yes':undefined} data-focus={focus===p.id?'yes':undefined} role="button" tabIndex={0} aria-pressed={focus===p.id} aria-label={labelled(tx(p.desk?.name??'资料架'),p.desk?deskStatus(p.desk):t('这件事能读的资料'))} onClick={()=>onFocus(focus===p.id?null:p.id)} onKeyDown={key(p.id)}>
     <Slab x={x} y={y} w={p.w} d={p.d} h={PH} top={floor} stroke={focus===p.id?shade(p.color,.9):'rgba(32,43,59,.12)'}/>
     <Slab x={x+.3} y={y+.3} w={p.w-.6} d={p.d-.6} h={.03} z={PH} top={shade(floor,1.035)} stroke="rgba(255,255,255,.7)"/>
     {p.kind==='shelf'?<g>
       {shelf.slice(0,6).map((s,i)=>{const sx=x+.55+(i%3)*1.75,sy=y+.55+Math.floor(i/3)*2.1,on=s.state==='in';const [tx,ty]=iso(sx+.6,sy+.3,PH+1.6+1.2);
        return <g key={s.id} opacity={on?1:.55}><Slab x={sx} y={sy} w={1.25} d={.6} h={1.6} z={PH} top={on?'#6E9A78':'#D5DAE0'}/>
         {[.35,.75,1.15].map(h=><Slab key={h} x={sx+.08} y={sy+.6} w={1.1} d={.02} h={.06} z={PH+h} top={on?'#4F7A5A':'#BFC6CF'}/>)}
         <Tag x={tx} y={ty} text={s.title.replace(/【[^】]*】/g,'').replace(/[（(].*$/,'').slice(0,6)+(on?'':t(' · 未带入'))} off={!on}/></g>;})}
       {!shelf.length&&<text {...(()=>{const [tx,ty]=iso(p.cx,p.cy,PH);return{x:tx,y:ty};})()} textAnchor="middle" className="pj-sc-label">{t('没有带入资料')}</text>}
       <Plant x={x+p.w-.8} y={y+p.d-.8} z={PH}/>
      </g>
      :<g>
       {pr.map((q,i)=><PropDesk key={i} x={x+.5+i*1.75} y={y+.45} z={PH} p={q}/>)}
       <Station x={x+p.w/2-.95} y={y+p.d-2.25} z={PH} color={p.color} state={st} label={tx((p.desk?.name??'').replace(/【[^】]*】/,''))}/>
       {p.kind!=='ghost'&&<Plant x={x+p.w-.85} y={y+p.d-.85} z={PH}/>}
       {p.kind!=='ghost'&&<Plant x={x+.35} y={y+p.d-.85} z={PH}/>}
      </g>}
    </g>;})}
   {/* wires */}
   {edges.map(e=>{const w=wire(e);if(!w)return null;return <path key={e.id} d={w.d} className="pj-sc-wire" data-kind={e.kind} data-state={e.state} data-dim={wireDim(e)?'yes':undefined}/>;})}
   {edges.filter(e=>e.kind==='read'&&e.state==='running').map(e=>{const w=wire(e);return w?<circle key={'p'+e.id} r={3.5} className="pj-sc-packet read"><animateMotion dur="1.6s" repeatCount="indefinite" path={w.d}/></circle>:null;})}
   {edges.filter(e=>e.kind==='handoff').map(e=>{const w=wire(e);if(!w)return null;const moving=desks.find(d=>d.id===e.to)?.state==='running';return <g key={'h'+e.id}>
     {moving&&<circle r={4.5} className="pj-sc-packet"><animateMotion dur="1.4s" repeatCount="indefinite" path={w.d}/></circle>}
     <foreignObject x={w.mx-90} y={w.my-16} width={180} height={30} className="pj-sc-fo"><button type="button" className="pj-sc-chip" data-state={e.state} onClick={()=>onFocus(e.to)} title={t('点开看交了什么')}>{t('交：{label}',{label:tx(e.label)})}</button></foreignObject></g>;})}
   {/* the task's own sign on the platform */}
   <foreignObject x={centre[0]-120} y={centre[1]-92} width={240} height={64} className="pj-sc-fo">
    <div className="pj-sc-centre">
     <button type="button" className="pj-sc-brain" data-focus={focus==='table'?'yes':undefined} onClick={()=>onFocus(focus==='table'?null:'table')} title={taskLabel}><span className="pj-sc-brain-dot"/><b>{t('这件事')}</b><em>{mainLabel}</em></button>
     {centreNote&&<span className="pj-sc-note">{centreNote}</span>}
    </div>
   </foreignObject>
   {/* compact cards beside the pods */}
   {pods.map(p=>{const c=cards[p.id];if(!c)return null;const b=cardBox(p);
    return <g key={'card'+p.id} className="pj-sc-cardwrap" data-dim={dim(p.id)?'yes':undefined}>
     <foreignObject x={b.x} y={b.y} width={b.w} height={b.h} className="pj-sc-fo">
      <button type="button" className="pj-sc-card" data-kind={p.kind} data-hot={c.hot?'yes':undefined} data-focus={focus===p.id?'yes':undefined} style={{['--c' as any]:c.dot}} onClick={()=>onFocus(focus===p.id?null:p.id)}>
       <span className="pj-sc-card-h"><i/>{c.title}</span>
       <span className="pj-sc-card-big"><b>{c.big}</b><small>{c.unit}</small></span>
       {p.kind!=='ghost'&&<span className="pj-sc-card-rows">{c.rows.map(([k,v])=><span key={k}><small>{k}</small><b>{v}</b></span>)}</span>}
       {c.foot.length>0&&<span className="pj-sc-card-foot">{c.foot.map(([k,v])=><span key={k}>{k} <b>{v}</b></span>)}</span>}
      </button>
     </foreignObject></g>;})}
  </svg>
  <div className="pj-sc-zoom" role="group" aria-label={t('缩放')}><button type="button" onClick={()=>setZoom(z=>Math.min(2.4,z*1.3))} aria-label={t('放大')}>+</button><button type="button" onClick={()=>setZoom(z=>Math.max(.7,z/1.3))} aria-label={t('缩小')}>−</button><button type="button" onClick={()=>{setZoom(1);onFocus(null);}} aria-label={t('回到全景')}>⌂</button></div>
  <p className="pj-sc-status" role="status"><i data-state={teamState==='running'?'running':'idle'}/>{status}</p>
 </div>;
}
