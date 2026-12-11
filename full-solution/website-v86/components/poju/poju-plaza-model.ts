// 分身广场 / 分身动态 (2026-11-10), as data: every self of the owner, what it is doing now, and one time line of what the
// owner and the selves said and did — read only from the owner's own records (world: selves, events, memories,
// materials, runs; and the owner's tasks). Nothing here is invented: a self is "working" only while a request runs.
// No runtime imports: plain Node tests load it.
// Interface languages (2026-11-11): every sentence here stays Chinese and is a catalog key (lib/i18n/cat-plaza.ts, with
// {name} where a value goes in); the page shows it with tx(). Chinese used only for matching is marked keep().
/** A catalog key with its {name} values filled in (the same text the page translates back with tx()). */
const fill=(src:string,v:Record<string,string|number>)=>src.replace(/\{(\w+)\}/g,(w,k:string)=>k in v?String(v[k]):w);
/** Chinese that is matched, not shown (the i18n check skips it). */
const keep=(s:string)=>s;
export type PlazaState='running'|'wait'|'idle'|'new';
export type PlazaSelf={id:string;name:string;color:string;idea:string;goals:number;materials:number;tasks:{id:string;title:string;status:string;updatedAt:string}[];state:PlazaState;doing:string;lastAt:string|null;lastLine:string;scene:string;paused:boolean};
/** Where a self is and what it is doing in an imagined scene (the island's words). */
export const SPOT_LABELS:Record<string,string>={door:'门边',desk:'书桌旁',books:'书架旁',window:'窗边',seat:'座位上',tree:'树旁'};
export const ACTION_LABELS:Record<string,string>={walk:'走一走',sit:'坐一会儿',read:'看看书',write:'写点东西',look:'看看周围',rest:'歇一会儿'};
export const sceneOf=(spot?:string,action?:string)=>[SPOT_LABELS[spot??'']??'',ACTION_LABELS[action??'']??''].filter(Boolean).join(' · ');
export type FeedKind='talk'|'scene'|'research'|'task'|'about';
export type FeedItem={key:string;at:string;selfId:string;selfName:string;color:string;kind:FeedKind;who:'you'|'self';text:string;go:string};

const clip=(s:unknown,n=60)=>{const t=String(s??'').replace(/【合成演示】/g,'').replace(/#{1,6}\s*/g,'').replace(/\*\*/g,'').replace(/(^|\s)\d+\.\s+/g,'$1').replace(/\s+/g,' ').trim();return t.length>n?t.slice(0,n)+'…':t;};
/** The older system's change notes, said plainly; scene-only moves are not shown. */
export function changeText(t:string){if(/换了位置|停一会儿|继续生活|布置/.test(t))return null;if(/建立了想法、材料与技能资料库|来到小岛|遇见/.test(t))return '建立了这个分身';if(/撤回了上次/.test(t))return '撤回了上次修改';if(/更新了这个分身|调整了这条生活|调整了/.test(t))return '更新了分身设定';return clip(t);}
const live=(s:any)=>!s.trashedAt;

/** Tasks the owner linked to a self. */
export function tasksOf(selfId:string,tasks:any[]){return tasks.filter(t=>t.assignment?.selfId===selfId);}
const taskBusy=(t:any)=>t.run?.status==='planning'||(t.navigator?.runs??[]).some((r:any)=>r.status==='planning');
const taskWaits=(t:any)=>(t.navigator?.feedback??[]).some((f:any)=>f.status==='proposed');
export function taskStatus(t:any){return taskBusy(t)?'正在处理':taskWaits(t)?'有修订等你查看':t.navigator?.deliverable?'已有方案':(t.messages??[]).some((m:any)=>m.role==='assistant')?'可以继续':'刚开始';}

export function plazaModel(world:any,tasks:any[]){
 const selves=(world.selves??[]).filter(live);
 const runs=(world.runs??[]) as any[],events=(world.events??[]) as any[],memories=(world.memories??[]) as any[],materials=(world.materials??[]) as any[];
 const goalNotes=new Set(memories.map(m=>m.sourceEventId));
 const kindOf=new Map<string,string>(runs.map(r=>[r.id,r.kind]));
 const out:PlazaSelf[]=selves.map((s:any)=>{
  const goals=memories.filter(m=>m.selfId===s.id&&m.active!==false&&m.guidance?.state==='confirmed').length;
  const mats=materials.filter(m=>m.selfId===s.id&&m.attached&&!m.deletion).length;
  const ts=tasksOf(s.id,tasks).map(t=>({id:t.id,title:clip(t.title,40),status:taskStatus(t),updatedAt:t.updatedAt,raw:t}));
  const talking=runs.find(r=>(r.selfId===s.id||r.otherSelfId===s.id)&&['planning','ready','running'].includes(r.status));
  const busyTask=ts.find(t=>taskBusy(t.raw)),waitTask=ts.find(t=>taskWaits(t.raw));
  const last=[...events.filter(e=>e.selfId===s.id&&e.type!=='system').map(e=>e.createdAt),...ts.map(t=>t.updatedAt)].sort().at(-1)??null;
  const state:PlazaState=talking||busyTask?'running':waitTask?'wait':!goals&&!mats&&!ts.length&&!events.some(e=>e.selfId===s.id&&(e.type==='user'||e.type==='speech'))?'new':'idle';
  const doing=talking?(talking.kind==='talk'?'正在和你对话':talking.kind==='duet'?'正在和另一个分身对话':talking.kind==='search'?'正在上网研究':'正在演一幕'):busyTask?fill('正在处理《{title}》',{title:busyTask.title}):waitTask?fill('《{title}》有修订等你看',{title:waitTask.title}):state==='new'?'刚建立，还没有一起做过事':ts[0]?fill('最近在《{title}》',{title:[...ts].sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt))[0].title}):'在等你开口';
  const scened=runs.some(r=>(r.kind==='explore'||r.kind==='duet')&&(r.selfId===s.id||r.otherSelfId===s.id));
  return{id:s.id,name:s.name,color:s.color??'#244E91',idea:s.idea??'',goals,materials:mats,tasks:ts.map(({raw,...t})=>t),state,doing,lastAt:last,lastLine:clip(s.lastLine,46),scene:scened?sceneOf(s.position,s.activity):'',paused:!!s.paused};
 });
 const byId=new Map(out.map(s=>[s.id,s]));
 const feed:FeedItem[]=[];
 const push=(it:Omit<FeedItem,'selfName'|'color'>)=>{const s=byId.get(it.selfId);if(s)feed.push({...it,selfName:s.name,color:s.color});};
 for(const e of events){if(!byId.has(e.selfId))continue;
  if(e.type==='user'&&!goalNotes.has(e.id)){const k=kindOf.get(e.runId);push({key:'e'+e.id,at:e.createdAt,selfId:e.selfId,kind:k==='explore'||k==='duet'?'scene':'talk',who:'you',text:fill(k==='duet'?'你请它们聊：{text}':k==='explore'?'你开了一幕：{text}':'你说：{text}',{text:clip(e.text)}),go:k==='explore'||k==='duet'?'#/plaza':`#/self/${e.selfId}`});}
  else if(e.type==='speech'){const k=kindOf.get(e.runId);push({key:'e'+e.id,at:e.createdAt,selfId:e.selfId,kind:k==='explore'||k==='duet'?'scene':'talk',who:'self',text:k==='duet'||k==='explore'?fill(k==='duet'?'（两个分身对话）{text}':'（构想的一幕）{text}',{text:clip(e.text,80)}):clip(e.text,80),go:k==='explore'||k==='duet'?'#/plaza':`#/self/${e.selfId}`});}
  else if(e.type==='change'){const t=changeText(e.text);if(t)push({key:'e'+e.id,at:e.createdAt,selfId:e.selfId,kind:'about',who:'you',text:t,go:`#/self/${e.selfId}/about`});}}
 for(const m of memories)if(byId.has(m.selfId)&&m.active!==false&&m.guidance?.state==='confirmed')push({key:'m'+m.id,at:m.createdAt,selfId:m.selfId,kind:'about',who:'you',text:fill(m.guidance.role==='goal'?'记下目标：{text}':'记下现实反馈：{text}',{text:clip(m.text)}),go:`#/self/${m.selfId}/about`});
 for(const m of materials){if(!byId.has(m.selfId)||m.deletion||!m.createdAt)continue;
  if(m.origin==='model_search_summary'){const n=(m.searchOrigin?.citations??[]).length;push({key:'r'+m.id,at:m.createdAt,selfId:m.selfId,kind:'research',who:'self',text:fill(n?'研究完成：「{title}」，{n} 个来源':'研究完成：「{title}」',{title:clip(String(m.title).replace(keep('为这个分身找到的材料 · '),''),30),n}),go:`#/self/${m.selfId}/research`});}
  else if(m.attached)push({key:'r'+m.id,at:m.createdAt,selfId:m.selfId,kind:'about',who:'you',text:fill('加入资料《{title}》',{title:clip(m.title,30)}),go:`#/self/${m.selfId}/about`});}
 for(const r of runs)if(r.kind==='search'&&r.status==='failed'&&byId.has(r.selfId))push({key:'s'+r.id,at:r.updatedAt??r.createdAt,selfId:r.selfId,kind:'research',who:'self',text:fill('研究没有完成：{message}',{message:clip(r.error?.message??'',40)}),go:`#/self/${r.selfId}/research`});
 for(const t of tasks){const sid=t.assignment?.selfId;if(!sid||!byId.has(sid))continue;
  const replies=(t.messages??[]).filter((m:any)=>m.role==='assistant');const lastReply=replies.at(-1);
  if(lastReply)push({key:'t'+t.id+':r',at:lastReply.createdAt??t.updatedAt,selfId:sid,kind:'task',who:'self',text:fill('在《{title}》里回答：{text}',{title:clip(t.title,24),text:clip(lastReply.text,50)}),go:`#/task/${t.id}`});
  const team=(t.navigator?.teams??[]).at(-1);if(team?.merge)push({key:'t'+t.id+':team',at:team.at??t.updatedAt,selfId:sid,kind:'task',who:'self',text:fill('在《{title}》里分工完成，下一步：{next}',{title:clip(t.title,24),next:clip(team.merge.next,40)}),go:`#/task/${t.id}`});
  if(taskWaits(t))push({key:'t'+t.id+':wait',at:t.updatedAt,selfId:sid,kind:'task',who:'self',text:fill('《{title}》有修订等你查看',{title:clip(t.title,24)}),go:`#/task/${t.id}`});}
 feed.sort((a,b)=>b.at.localeCompare(a.at));
 const today=new Date().toISOString().slice(0,10);
 return{selves:out,feed:feed.slice(0,80),counts:{selves:out.length,running:out.filter(s=>s.state==='running').length,waiting:out.filter(s=>s.state==='wait').length,today:feed.filter(f=>f.at.slice(0,10)===today).length}};
}

/** 分身研究室: research summaries are filed with this title prefix and come back with markdown marks. */
export const RESEARCH_PREFIX=keep('为这个分身找到的材料 · ');
export const researchTitle=(t:string)=>String(t??'').replace(RESEARCH_PREFIX,'');
/** Model summaries come with markdown marks; show plain text. A cited link becomes `cite(its title)`: by default the
 *  Chinese `（来源：…）`; the page may pass `s=>t('（来源：{title}）',{title:s})` to show it in the interface language. */
export const plainText=(t:string,cite:(title:string)=>string=s=>fill('（来源：{title}）',{title:s}))=>String(t??'').replace(/\(\[([^\]]+)\]\((https?:[^)\s]+)\)\)/g,(_,title:string)=>cite(title)).replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g,'$1').replace(/\*\*|__/g,'').replace(/^#{1,6}\s*/gm,'');
