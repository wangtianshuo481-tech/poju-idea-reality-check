// 多分身办公室 (2026-11-09), as data: who is helping, what each used and produced, the hand-offs, and the task rail.
// Read only from the task's own records (requests, drafts and versions, 分工 runs). No runtime imports: plain Node tests load it.
// Interface languages (2026-11-11): every label and sentence here stays Chinese and is a catalog key (lib/i18n/cat-plaza.ts,
// with {name} where a value goes in); the page shows it with tx(). Chinese used only for matching is marked keep().
/** A catalog key with its {name} values filled in (the same text the page translates back with tx()). */
const fill=(src:string,v:Record<string,string|number>)=>src.replace(/\{(\w+)\}/g,(w,k:string)=>k in v?String(v[k]):w);
/** Chinese that is matched, not shown (the i18n check skips it). */
const keep=(s:string)=>s;
export type State='running'|'wait'|'done'|'idle'|'off';
/** `parts`: a status made of several separate items (joined with a space in `status`), so each can be translated. */
export type Desk={id:string;kind:'owner'|'lead'|'assistant'|'role'|'supplier'|'candidate';name:string;tag:string;duty:string;state:State;status:string;parts?:string[];source:string;color:string};
export type RailItem={key:string;group:'wait'|'run'|'done';text:string;desk?:string;go?:'draft'|'chat'|'about'|'materials'|'team'};
const ROLE_COLORS=['#4F7AA8','#6E8B4E','#9A6F4C'];
export const strip=(s:string)=>String(s??'').replace(/【合成演示】/g,'').trim();
/** How a revision is named everywhere: a merged split result by what it is, anything else by the owner's own words
 * (inner quotes removed, cut with an ellipsis), so a label never ends inside a quotation. */
export function revisedBy(text:string,n=24){const t=strip(text);if(/^按分工核对的结论/.test(t))return '按分工汇总的下一步修订';const s=t.replace(/[“”"「」]/g,'').replace(/s+/g,' ').trim();return fill('按“{text}”修订',{text:s.length>n?s.slice(0,n)+'…':s});}
const firstLine=(s:string,n=22)=>{const l=strip(s).split('\n')[0].replace(/^交给[^：:的]*的\s*/,'').replace(/^交给[^：:]*[：:]\s*/,'').replace(/[：:]\s*$/,'').trim();return l.length>n?l.slice(0,n)+'…':l;};
const EDITOR:Record<string,string>={original:'AI 初稿',owner:'你改的',ai:'采用 AI 改写',outline:'提纲',section:'分节生成',feedback:'按新情况修订'};
const CN:Record<string,number>={半:30,一:1,两:2,二:2,三:3,四:4,五:5,十:10};

/** The time the owner last said they have (e.g. 今天只剩 10 分钟), from their own words in order. */
export function timeBudget(task:any,before?:string){
 const said=[...(task.messages??[]).filter((m:any)=>m.role==='user').map((m:any)=>({at:m.createdAt,text:m.text})),...(task.navigator?.feedback??[]).filter((f:any)=>f.status==='applied').map((f:any)=>({at:f.createdAt,text:f.text}))].filter((x:any)=>!before||x.at<=before).sort((a:any,b:any)=>a.at.localeCompare(b.at));
 let out:{minutes:number;said:string}|null=null;
 for(const x of said){const m=[...String(x.text).matchAll(/(?:只剩|只有|还有|剩下?)\s*(\d+|[半一两二三四五十])\s*(?:个)?(分钟|小时)/g)].at(-1);if(!m)continue;const n=/\d/.test(m[1])?Number(m[1]):CN[m[1]]??0;const minutes=m[2]===keep('小时')?(m[1]===keep('半')?30:n*60):n;if(minutes>0){const t=String(x.text),i=t.indexOf(m[0]),day=t.slice(Math.max(0,i-2),i);out={minutes,said:(/今天|今晚|这周|明天/.test(day)?day:'')+m[0]};}}
 return out;
}

/** Minutes stated in one sentence (今天只有 25 分钟 / 半小时), or null. */
export function minutesIn(text:string){return timeBudget({messages:[{role:'user',createdAt:'1970-01-01T00:00:00.000Z',text}]})?.minutes??null;}
/** The office, as data: desks, the material shelf, hand-offs and the task rail. Pure (tests read it). */
export function officeModel({task,artifacts,current,self,world,scope,busy,candidate=null}:{task:any;artifacts:any[];current:any;self:any;world:any;scope:any;busy:string;candidate?:{self:{id:string;name:string};words:string[]}|null}){
 const nav=task.navigator,teams=(nav?.teams??[]) as any[],runOf=(t:any)=>(nav?.runs??[]).find((r:any)=>r.id===t.runId);
 const stateOf=(t:any):'running'|'done'|'failed'=>{const r=runOf(t);return r?.status==='planning'?'running':r?.status==='failed'?'failed':r||t.merge||!t.steps.length?'done':'failed';};
 const latest=teams.at(-1),latestFailed=!!latest&&stateOf(latest)==='failed',earlier=latestFailed?[...teams].reverse().find(t=>t!==latest&&stateOf(t)==='done'):undefined;
 const team=earlier??latest,teamRun=team?runOf(team):null,teamState:'running'|'done'|'failed'|null=team?stateOf(team):null;
 const failedNewer=earlier?{at:latest.at,message:String(runOf(latest)?.error?.message??''),done:latest.steps.filter((x:any)=>x.status==='done').length,total:latest.steps.length}:null;
 const excludedNow=new Set<string>((scope?.materials??[]).filter((m:any)=>!m.used).map((m:any)=>m.id));
 const readNowExcluded=team?[...new Set<string>(team.steps.flatMap((s:any)=>s.sources.filter((x:any)=>excludedNow.has(x.id)).map((x:any)=>x.title)))]:[];
 const usedNow=new Set<string>((scope?.materials??[]).filter((m:any)=>m.used).map((m:any)=>m.title));
 const addedSince=team?(team.excluded as string[]).filter(t=>usedNow.has(t)):[];
 const selves=(world.selves??[]) as any[];
 // Requests that carried a self (what it supplied), and the replies written with it.
 const asks=(task.messages??[]).filter((m:any)=>m.role==='user'&&m.selfContext),replies=(id:string)=>(task.messages??[]).filter((m:any)=>m.role==='assistant'&&asks.some((a:any)=>a.runId===m.runId&&a.selfContext.selfId===id));
 const lastAsk=asks.at(-1)?.selfContext;
 const plain=(task.messages??[]).filter((m:any)=>m.role==='assistant'&&!asks.some((a:any)=>a.runId===m.runId));
 const desks:Desk[]=[];
 const waits:RailItem[]=[],runs:RailItem[]=[],dones:RailItem[]=[];
 const proposal=[...(nav?.feedback??[])].reverse().find((f:any)=>f.status==='proposed'&&f.proposal);
 if(proposal)waits.push({key:'proposal',group:'wait',text:fill('有修订等你查看：{what}',{what:revisedBy(proposal.text,18)}),go:'draft'});
 if(addedSince.length&&teamState==='done')waits.push({key:'added',group:'wait',text:fill('分工时没带入{titles}，现在已带入：结果还没用到它，可以重新分工',{titles:addedSince.map(t=>'《'+t+'》').join('')}),go:'team'});
 if(team&&teamState==='done'&&team.merge?.ask&&!readNowExcluded.length&&!addedSince.length)waits.push({key:'ask:'+team.id,group:'wait',text:fill('等你决定：{ask}',{ask:strip(team.merge.ask)}),desk:'table'});
 if(readNowExcluded.length)waits.push({key:'stale',group:'wait',text:fill('分工读过{titles}，你之后把它排除了：结论里涉及它的部分不再适用',{titles:readNowExcluded.map(t=>'《'+t+'》').join('')}),go:'team'});
 // Lead: the linked self, or the temporary assistant.
 const isDraft=(msg:any)=>artifacts.some((e:any)=>e.artifact.sourceMessageId===msg.id);
 const writtenBy=(id:string)=>artifacts.filter((e:any)=>(e.selfUse?.writers??[]).some((w:any)=>w.selfId===id));
 // The lead itself works while a split is being planned and while the pieces are merged.
 const leadTeam=team&&teamState==='running'?(!team.steps.length?'正在分工':team.steps.every((s:any)=>s.status==='done')?'正在汇总':''):'';
 if(self){const n=replies(self.id).filter((x:any)=>!isDraft(x)).length,d=writtenBy(self.id);const running=busy&&busy!==keep('正在分工')||task.run?.status==='planning'||!!leadTeam;
  const mats=lastAsk?.materials.length?lastAsk.materials.map((x:any)=>'《'+x.title+'》').join(''):'',method=lastAsk?.method?String(lastAsk.method):'';
  desks.push({id:'lead',kind:'lead',name:self.name,tag:'关联的分身',color:'#244E91',
   duty:team?'这件事关联的分身：每次回答和写稿带入你确认的目标和资料；这次分工由它安排、最后由它汇总':'这件事关联的分身：每次回答和写稿带入你确认的目标和资料',
   state:running?'running':n||d.length?'done':'idle',
   status:running?fill('进行中：{what}',{what:leadTeam||busy||'正在回复'}):n||d.length?(d.length?fill('回答 {n} 次，写了{titles}',{n,titles:d.map((e:any)=>'《'+e.artifact.title+'》').join('')}):fill('回答 {n} 次',{n})):'已关联，还没有用它回答过',
   source:lastAsk?fill(mats&&method?'依据：最近一次请求记下带入了 目标 {n} 条、{titles}、方法“{method}”':mats?'依据：最近一次请求记下带入了 目标 {n} 条、{titles}':method?'依据：最近一次请求记下带入了 目标 {n} 条、方法“{method}”':'依据：最近一次请求记下带入了 目标 {n} 条',{n:lastAsk.goals.length,titles:mats,method}):'依据：这件事的关联记录'});}
 else{const n=plain.filter((x:any)=>!isDraft(x)).length;const running=!!busy&&busy!==keep('正在分工')||task.run?.status==='planning'||!!leadTeam;
  desks.push({id:'lead',kind:'assistant',name:'临时助手',tag:'没有关联分身',color:'#667487',duty:team?'只用你在这件事里说的话和加的资料；这次分工由它安排和汇总':'只用你在这件事里说的话和加的资料',
   state:running?'running':n?'done':'idle',status:running?fill('进行中：{what}',{what:leadTeam||busy||'正在回复'}):n?fill('回答了 {n} 次',{n}):'还没有回答',source:'依据：讨论记录'});}
 // Temporary work roles from the latest 分工.
 if(team)team.steps.forEach((s:any,i:number)=>{
  const st:State=s.status==='running'&&teamState==='running'?'running':s.status==='done'?'done':teamState==='failed'?'wait':teamState==='running'?'idle':'wait';
  const refs=s.needs.join('、'),wait=s.needs.length?fill('等 {refs} 交来结果',{refs}):'排队';
  const read=s.sources.map((x:any)=>'《'+x.title+'》').join(''),reading=read?fill('正在读{titles}',{titles:read}):'正在读交来的结果';
  const at=(v:string)=>new Date(v).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'});
  desks.push({id:'role:'+s.ref,kind:'role',name:s.role,tag:fill('临时工作角色 {ref}',{ref:s.ref}),duty:strip(s.duty),color:ROLE_COLORS[i]??'#667487',state:st,
   status:st==='running'?fill('进行中：{what}',{what:reading}):s.status==='done'?fill(s.open?'已交回：{n} 条判断，1 处判断不了':'已交回：{n} 条判断',{n:(s.findings??[]).length}):teamState==='failed'?fill('没有完成：{message}',{message:teamRun?.error?.message??''}):teamState==='running'?wait:'没有开始',
   source:fill(s.startedAt&&s.finishedAt?'依据：分工记录 {ref} · {start} 开始 · {end} 交回':s.startedAt?'依据：分工记录 {ref} · {start} 开始':s.finishedAt?'依据：分工记录 {ref} · {end} 交回':'依据：分工记录 {ref}',{ref:s.ref,start:s.startedAt?at(s.startedAt):'',end:s.finishedAt?at(s.finishedAt):''})});
  if(st==='running')runs.push({key:'run:'+s.ref,group:'run',text:fill(read?'{role} 正在读{titles}':'{role} 正在读交来的结果',{role:s.role,titles:read}),desk:'role:'+s.ref});
  else if(teamState==='running'&&s.status!=='done')runs.push({key:'q:'+s.ref,group:'run',text:fill(s.needs.length?'{role}：等 {refs} 交来结果':'{role}：排队',{role:s.role,refs}),desk:'role:'+s.ref});
  if(s.status==='done')dones.push({key:'d:'+s.ref,group:'done',text:fill(s.needs.length?'{role} 交回 {n} 条判断（接手 {refs} 的结果）':'{role} 交回 {n} 条判断',{role:s.role,n:(s.findings??[]).length,refs}),desk:'role:'+s.ref});});
 if(team&&teamState==='running'&&team.steps.length&&team.steps.every((s:any)=>s.status==='done'))runs.push({key:'merge',group:'run',text:fill('「{name}」正在汇总',{name:team.lead.name}),desk:'lead'});
 if(team&&teamState==='running'&&!team.steps.length)runs.push({key:'plan',group:'run',text:fill('「{name}」正在分工',{name:team.lead.name}),desk:'lead'});
 if(team?.merge&&teamState==='done')dones.push({key:'merge',group:'done',text:'汇总：给出了下一步和依据',desk:'table'});
 if(failedNewer)waits.push({key:'failedNewer',group:'wait',text:fill('最近一次重新分工没有完成（{message}）：下面仍是上一次完整的结果',{message:failedNewer.message.slice(0,40)}),go:'team'});
 if(team&&teamState==='failed')waits.push({key:'failed',group:'wait',text:fill('分工没有完成：{message} 已完成的部分可以查看',{message:teamRun?.error?.message??''}),go:'team'});
 if(task.run?.status==='planning'||busy&&busy!==keep('正在分工'))runs.push({key:'reply',group:'run',text:busy||'正在回复',desk:'lead'});
 // Owner.
 const sup=new Map<string,any[]>();for(const m of task.materials??[])if(m.copiedFrom&&m.copiedFrom.selfId!==self?.id)sup.set(m.copiedFrom.selfId,[...(sup.get(m.copiedFrom.selfId)??[]),m]);
 for(const [id,ms] of sup){const parts=ms.map((m:any)=>fill(m.selected?'《{title}》已选中':'《{title}》未选中',{title:m.title}));desks.push({id:'supplier:'+id,kind:'supplier',name:ms[0].copiedFrom.selfName,tag:'只提供资料',color:'#8A94A3',duty:'没有参与回答；它的资料作为副本附加在这件事里',state:'off',status:parts.join(' '),parts,source:'依据：资料的来源记录'});}
 const cand=candidate&&candidate.self.id!==self?.id?candidate:null;
 if(cand&&!sup.has(cand.self.id))desks.push({id:'candidate:'+cand.self.id,kind:'candidate',name:cand.self.name,tag:'候选分身',color:'#8A94A3',duty:'没有参与：要用它，先在“关于我”里关联',state:'off',status:fill('可能相关（都提到{words}）',{words:cand.words.slice(0,2).map((h:string)=>'“'+h+'”').join('')}),source:'依据：只比对了文字重合，不懂意思'});
 desks.push({id:'owner',kind:'owner',name:'你',tag:'这件事归你',color:'#202B3B',duty:'决定带入哪些资料、采用哪一版、今天做哪一件',state:waits.length?'wait':'idle',status:waits.length?fill('等你：{n} 件',{n:waits.length}):'现在没有等你处理的事',source:'依据：待确认的修订、分工里的提问'});
 // Shelf: what this task may read now.
 const shelf=[...(scope?.materials??[]).map((m:any)=>({id:m.id,title:m.title,state:m.used?'in':'out',from:scope.self.name})),...(task.materials??[]).map((m:any)=>({id:m.id,title:m.title,state:m.selected?'in':'idle',from:m.copiedFrom?.selfName??'这件事'}))];
 const goals=(scope?.goals??[]).filter((g:any)=>g.used).length;
 // Main draft and how it got here.
 const main=current??null,revs=(main?.artifact?.revisions??[]) as any[];
 const chain=revs.map((r:any,i:number)=>{const f=r.feedbackId?(nav?.feedback??[]).find((x:any)=>x.id===r.feedbackId):null;const w=i===0?(main.selfUse?.writers??[])[0]:null;
  return{n:i+1,id:r.id,at:r.createdAt,who:r.editor==='owner'?'你':r.editor==='feedback'?'你采用的修订':w?'「'+w.name+'」':'AI',what:r.editor==='feedback'&&f?revisedBy(f.text,24):EDITOR[r.editor]??r.editor,current:r.id===main.artifact.currentRevisionId};});
 for(const c of chain.slice(-2).reverse())dones.push({key:'v'+c.n,group:'done',text:fill('《{title}》第 {n} 版 · {what}',{title:main.artifact.title,n:c.n,what:c.what}),go:'draft'});
 const lastReply=[...(task.messages??[])].reverse().find((m:any)=>m.role==='assistant');
 if(lastReply){const n=(task.messages??[]).filter((m:any)=>m.role==='assistant').length;dones.push({key:'reply',group:'done',text:self?fill('「{name}」回答了（讨论里第 {n} 条）',{name:self.name,n}):fill('临时助手回答了（讨论里第 {n} 条）',{n}),go:'chat'});}
 // Hand-offs between pieces of work, and into the merged result.
 const edges:{id:string;from:string;to:string;kind:'read'|'handoff'|'merge';label:string;state:State}[]=[];
 if(team){for(const s of team.steps){const d=desks.find(x=>x.id==='role:'+s.ref)!;for(const x of s.sources)edges.push({id:`r:${s.ref}:${x.id}`,from:'shelf:'+x.id,to:'role:'+s.ref,kind:'read',label:'',state:d.state});
   for(const n of s.needs){const up=team.steps.find((x:any)=>x.ref===n);edges.push({id:`h:${n}:${s.ref}`,from:'role:'+n,to:'role:'+s.ref,kind:'handoff',label:up?.handoff?firstLine(up.handoff):'等它交来',state:up?.status==='done'?'done':'idle'});}}
  const fed=new Set<string>((team.merge?.why??[]).flatMap((w:any)=>w.from));for(const s of team.steps)if(fed.has(s.ref)||!team.merge&&!team.steps.some((x:any)=>x.needs.includes(s.ref)))edges.push({id:`m:${s.ref}`,from:'role:'+s.ref,to:'table',kind:'merge',label:team.merge?'汇总':'',state:team.merge?'done':'idle'});}
 const teamMinutes=team?(timeBudget(task,team.at)?.minutes??minutesIn(team.question)):null,now=timeBudget(task);
 const timeMoved=!!(team&&teamMinutes&&now&&now.minutes!==teamMinutes)?{was:teamMinutes,now:now.minutes,said:now.said}:null;
 const counts={selves:selves.length,linked:self?1:0,delivered:team?team.steps.filter((s:any)=>s.status==='done').length:0};
 return{desks,shelf,goals,edges,team,teamState,failedNewer,readNowExcluded,addedSince,timeMoved,rail:[...waits,...runs,...dones.slice(0,6)],chain,main,counts,time:timeBudget(task)};
}

/** Findings of the given pieces that a merged sentence rests on: shared numbers first, else shared two-character words. */
export function supportFor(sentence:string,findings:{text:string;quote:any}[]){
 const nums=(t:string)=>new Set(strip(t).match(/\d+/g)??[]),grams=(t:string)=>{const c=strip(t).replace(/[^\u4e00-\u9fff]/g,'');const g=new Set<string>();for(let i=0;i<c.length-1;i++)g.add(c.slice(i,i+2));return g;};
 const sn=nums(sentence),sg=grams(sentence);
 const scored=findings.map(f=>{const fn=nums(f.text);const n=[...fn].filter(x=>sn.has(x)).length;const g=[...grams(f.text)].filter(x=>sg.has(x)).length;return{f,score:n*10+g};}).filter(x=>x.score>=4).sort((a,b)=>b.score-a.score);
 return scored.map(x=>x.f);
}
