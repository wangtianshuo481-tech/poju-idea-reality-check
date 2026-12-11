import {z} from 'zod';
import {growthBindingSchema} from '../growth/domain';
import {taskMaterialGrants} from './task-materials';
import {taskMethodGrant} from './task-methods';
const id=z.string().regex(/^[\w-]{1,100}$/),text=(n:number)=>z.string().trim().max(n);
const day=z.string().refine(v=>v===''||/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v);
export const CONTEXT_KINDS=['self_judgment','fact','preference','constraint','inference','unknown'] as const;
export const ACTION_STATES=['active','waiting','paused','done','cancelled'] as const;
export const contextEntrySchema=z.object({id,kind:z.enum(CONTEXT_KINDS),text:text(800).min(1),allowAI:z.boolean()}).strict();
export const contextTaskSchema=z.object({id,title:text(300).min(1),state:z.enum(ACTION_STATES),minutes:z.number().int().min(0).max(10080),deadline:day,dependsOn:id.nullable(),waitingFor:text(300),mergedInto:id.nullable()}).strict();
export const contextDraftSchema=z.object({title:text(160).min(1),goal:text(1000),state:z.enum(['active','paused','cancelled']),allowAI:z.boolean(),weeklyMinutes:z.number().int().min(0).max(10080).nullable(),entries:z.array(contextEntrySchema).max(24),tasks:z.array(contextTaskSchema).max(24)}).strict();
export const workspaceContextSchema=contextDraftSchema.extend({growth:growthBindingSchema.optional(),taskMaterials:taskMaterialGrants.optional(),taskMethod:taskMethodGrant.optional(),taskSelves:z.array(id).max(5).optional(),standalone:z.boolean(),privacyRevision:z.number().int().nonnegative()}).strict();
export type ContextDraft=z.infer<typeof contextDraftSchema>;
export type WorkspaceContext=z.infer<typeof workspaceContextSchema>;
export const emptyWorkspaceContext=(title='当前事项'):WorkspaceContext=>({title,goal:'',state:'active',allowAI:false,weeklyMinutes:null,entries:[],tasks:[],standalone:false,privacyRevision:0});
export function contextProblems(d:ContextDraft,before?:WorkspaceContext){
 const out:string[]=[],ids=new Set(d.tasks.map(t=>t.id));
 if(ids.size!==d.tasks.length||new Set(d.entries.map(e=>e.id)).size!==d.entries.length)out.push('背景或安排的编号重复。');
 for(const t of d.tasks){
  if(t.dependsOn&&(t.dependsOn===t.id||!ids.has(t.dependsOn)||!!d.tasks.find(x=>x.id===t.dependsOn)?.mergedInto))out.push('依赖的安排不存在或指向自己。');
  if(t.mergedInto&&(t.mergedInto===t.id||!ids.has(t.mergedInto)||t.state!=='cancelled'||(d.tasks.find(x=>x.id===t.mergedInto)?.mergedInto||d.tasks.find(x=>x.id===t.mergedInto)?.state==='cancelled')))out.push('合并后请保留目标安排，并把原安排标为取消。');
  const seen=new Set([t.id]);let p=t.dependsOn;while(p){if(seen.has(p)){out.push('安排之间存在循环依赖。');break;}seen.add(p);p=d.tasks.find(x=>x.id===p)?.dependsOn??null;}
 }
 for(const t of before?.tasks??[])if(!ids.has(t.id))out.push('已有安排请暂缓或取消，保留完成记录。');
 return [...new Set(out)];
}
export function contextImpact(before:WorkspaceContext,after:ContextDraft,today:string){
 const rows=after.tasks.map(t=>{const old=before.tasks.find(x=>x.id===t.id);const action=!old?'新增安排':t.mergedInto!==old.mergedInto&&t.mergedInto?'合并安排':t.state!==old.state?({paused:'暂缓安排',cancelled:'取消安排',done:'记录完成',waiting:'等待外部',active:'恢复推进'}[t.state]):t.title!==old.title?'替换安排':JSON.stringify(t)!==JSON.stringify(old)?'调整安排':'保留安排';return{id:t.id,action,before:old??null,after:t};});
 const active=after.tasks.filter(t=>t.state==='active'),minutes=active.reduce((n,t)=>n+t.minutes,0),warnings:string[]=[];
 if(after.weeklyMinutes!==null&&minutes>after.weeklyMinutes)warnings.push('当前安排超过每周可用时间，请暂缓、合并或缩小范围。');
 if(after.tasks.some(t=>t.state==='active'&&t.deadline&&t.deadline<today))warnings.push('有安排已过日期，请核对实际期限。');
 if(active.some(t=>t.dependsOn&&after.tasks.find(x=>x.id===t.dependsOn)?.state!=='done'))warnings.push('部分安排仍在等待前置事项。');
 if(after.tasks.some(t=>t.state==='waiting'&&!t.waitingFor))warnings.push('等待中的安排尚未写明等待谁或什么结果。');
 const withdrawn=(before.allowAI&&!after.allowAI?1:0)+before.entries.filter(e=>before.allowAI&&e.allowAI&&!after.entries.some(n=>n.id===e.id&&n.allowAI)).length;
 return{rows,minutesBefore:before.tasks.filter(t=>t.state==='active').reduce((n,t)=>n+t.minutes,0),minutesAfter:minutes,weeklyMinutes:after.weeklyMinutes,warnings,withdrawn,backgroundChanged:JSON.stringify(before.entries)!==JSON.stringify(after.entries),goalChanged:before.goal!==after.goal,stateChanged:before.state!==after.state};
}
export const contextDecisionSchema=z.object({thread:id,fromVersion:z.number().int().nonnegative(),toVersion:z.number().int().positive(),at:text(40),reason:text(1000).min(1),before:contextDraftSchema,after:contextDraftSchema}).strict();
export function contextDraft(d:WorkspaceContext):ContextDraft{const{standalone,privacyRevision,taskMaterials,taskMethod,taskSelves,growth,...draft}=d;return draft;}

/** Deterministic proposal only: keep fixed-date tasks first, preserve dependencies, never rewrite done/waiting work. */
export function lighterContextPlan(d:ContextDraft):ContextDraft{
 if(d.weeklyMinutes===null)return d;
 const active=d.tasks.filter(t=>t.state==='active').sort((a,b)=>(a.deadline||'9999').localeCompare(b.deadline||'9999')),kept=new Set<string>();let used=0;
 for(const t of active){const group=new Map<string,typeof t>();let x:typeof t|undefined=t;const seen=new Set<string>();while(x&&x.state==='active'&&!kept.has(x.id)&&!seen.has(x.id)){seen.add(x.id);group.set(x.id,x);x=d.tasks.find(y=>y.id===x!.dependsOn);}const n=[...group.values()].reduce((a,b)=>a+b.minutes,0);if(used+n<=d.weeklyMinutes){used+=n;for(const k of group.keys())kept.add(k);}}
 return{...d,tasks:d.tasks.map(t=>t.state==='active'&&!kept.has(t.id)?{...t,state:'paused'}:t)};
}
