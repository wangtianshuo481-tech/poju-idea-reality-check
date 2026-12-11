import {z} from 'zod';
import {VISIBILITY} from './skill-schema';
import type {Draft} from './skill-draft';
import {PERMITTED_RIGHTS} from './skill-gate';

const id=z.string().regex(/^[\w-]{1,100}$/);
export const releaseRequestSchema=z.object({version:z.string().regex(/^\d{1,4}\.\d{1,4}\.\d{1,4}$/),changelog:z.string().trim().max(2000).default(''),visibility:z.enum(VISIBILITY),group:z.array(z.string().trim().min(1).max(80)).max(50).default([]),acknowledgeRisks:z.boolean().default(false)}).strict();
export type ReleaseRequest=z.infer<typeof releaseRequestSchema>;
export const releaseReviewSchema=z.object({request:releaseRequestSchema,reviewHash:z.string().regex(/^[a-f0-9]{64}$/),statement:z.string().trim().min(8).max(600),confirm:z.literal(true)}).strict();
export const releaseCompareSchema=z.object({base:z.union([z.literal('latest'),z.literal('none'),id]).default('latest'),target:z.union([z.literal('draft'),id]).default('draft')}).strict();
export type ReleasePart='overview'|'steps'|'rubric'|'sources'|'permissions'|'entries'|'teaching'|'tests'|'inputs'|'order';
export type ReleaseChange={part:ReleasePart;key:string;field:string;state:'added'|'removed'|'changed';before:unknown;after:unknown};
export const releaseCanonical=(value:unknown):string=>value===undefined?'null':value===null||typeof value!=='object'?JSON.stringify(value)??'null':Array.isArray(value)?'['+value.map(releaseCanonical).join(',')+']':'{'+Object.entries(value).filter(([,v])=>v!==undefined).sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>JSON.stringify(k)+':'+releaseCanonical(v)).join(',')+'}';
/** This is the actual publication projection. A same-named, different material never authorizes a source quote. */
export function publicationProjection(g:Draft){
 const stripped:{id:string;title:string;reason:string}[]=[];
 const materials=g.materials.filter(m=>{if(!m.shareable){stripped.push({id:m.id,title:m.title,reason:'没有标为可随版本分享'});return false;}if(!(PERMITTED_RIGHTS as readonly string[]).includes(m.rights)){stripped.push({id:m.id,title:m.title,reason:'权利不明'});return false;}return true;});
 const travel=new Set(materials.map(m=>m.id));
 const steps=g.steps.map(step=>{if(!step.sources?.length)return step;const sources=step.sources.filter(source=>travel.has(source.material));
  for(const source of step.sources)if(!travel.has(source.material)&&!stripped.some(x=>x.id===source.material))stripped.push({id:source.material,title:source.title,reason:'出处所在的资料没有标为可随版本分享'});
  const {sources:_sources,...rest}=step;return sources.length?{...rest,sources}:rest;});
 return{guidance:{...g,materials,steps},stripped};
}
/** Stable IDs align existing items; reordering is a separate change rather than a remove/add pair. No semantic score. */
export function releaseChanges(before:Draft|null,after:Draft){
 const changes:ReleaseChange[]=[];
 const add=(part:ReleasePart,key:string,field:string,a:unknown,b:unknown)=>{if(releaseCanonical(a)===releaseCanonical(b))return;changes.push({part,key,field,state:a===undefined?'added':b===undefined?'removed':'changed',before:a??null,after:b??null});};
 const scalar=(part:ReleasePart,key:string)=>add(part,key,key,before?.[key as keyof Draft],after[key as keyof Draft]);
 for(const key of ['skill_id','title','description','author','license','intended_users','goals','out_of_scope','prerequisites','escalation','is_demo'])scalar('overview',key);
 scalar('permissions','visibility');
 for(const [part,key]of [['inputs','input_schema'],['permissions','permissions'],['entries','entries'],['teaching','teaching']] as const)scalar(part,key);
 for(const [part,key]of [['steps','steps'],['rubric','rubric'],['sources','materials'],['tests','tests']] as const){
  const a=(before?.[key]??[]) as {id:string;[k:string]:unknown}[],b=after[key] as {id:string;[k:string]:unknown}[];
  const A=new Map(a.map(x=>[x.id,x])),B=new Map(b.map(x=>[x.id,x]));
  for(const item of a)if(!B.has(item.id))add(part,item.id,'item',item,undefined);
  for(const item of b){const old=A.get(item.id);if(!old){add(part,item.id,'item',undefined,item);continue;}
   for(const field of new Set([...Object.keys(old),...Object.keys(item)]))if(field!=='id')add(part,item.id,field,old[field],item[field]);}
  if(a.length&&b.length){const common=new Set(a.filter(x=>B.has(x.id)).map(x=>x.id));const orderA=a.filter(x=>common.has(x.id)).map(x=>x.id),orderB=b.filter(x=>common.has(x.id)).map(x=>x.id);if(releaseCanonical(orderA)!==releaseCanonical(orderB))add('order',key,'order',a.map(x=>x.id),b.map(x=>x.id));}
 }
 return{changes,summary:{total:changes.length,added:changes.filter(x=>x.state==='added').length,removed:changes.filter(x=>x.state==='removed').length,changed:changes.filter(x=>x.state==='changed').length},
 flags:{stepsRemoved:changes.some(x=>x.part==='steps'&&x.state==='removed'),rulesChanged:changes.some(x=>x.part==='rubric'||x.part==='steps'&&['completion_rule','expected_artifact','transitions'].includes(x.field)),permissionsChanged:changes.some(x=>x.part==='permissions'),sourcesChanged:changes.some(x=>x.part==='sources'||x.field==='sources'),pathsChanged:changes.some(x=>x.part==='entries'||x.part==='teaching'||x.part==='order')}};
}
