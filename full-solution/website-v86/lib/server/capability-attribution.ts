import type {CapabilityContent} from '../capability-types';
import {attributionSchema,capabilityFields,latestAttribution,type CapabilityAttribution,type AttributionOrigin} from '../capability-attribution';
import {sha,now,fail} from './store';
async function refs(content:CapabilityContent,path:string,origin?:AttributionOrigin){const [group,id]=path.split('/');const ids=group==='sources'?[id]:group==='methods'?(content.methods.find(m=>m.id===id)?.sourceIds??[]):origin==='ai_draft'&&['description','audience'].includes(path)?content.sources.map(s=>s.id):[];return content.sources.filter(s=>ids.includes(s.id)&&s.readStatus==='provided_text').map(s=>({id:s.id,hash:s.hash}));}
export async function updateAttribution(content:CapabilityContent,version:number,operationId:string,origin:AttributionOrigin,previous?:{content:CapabilityContent;attribution?:CapabilityAttribution;version:number}){
 let changes=previous?.attribution?structuredClone(previous.attribution.changes):[];
 if(previous&&!changes.length)changes=[{version:previous.version,at:now(),operationId,fields:await Promise.all(Object.entries(capabilityFields(previous.content)).map(async([path,value])=>({path,valueHash:await sha({value}),origin:'legacy_unknown' as const,sources:await refs(previous.content,path)})))}];
 const old=latestAttribution(changes.length?{format:1,notice:'process_record_not_authorship_proof',changes}:undefined),fields=[];
 for(const[path,value]of Object.entries(capabilityFields(content))){const valueHash=await sha({value});if(old.get(path)?.valueHash!==valueHash){let kind=origin;if(origin==='ai_draft'&&!['description','audience'].includes(path)&&!path.startsWith('methods/'))kind=path==='priceYen'||path==='license'||path==='sharedSourceIds'?'system':'author_input';if(path.startsWith('sources/')&&/\/(hash|readStatus)$/.test(path))kind='system';fields.push({path,valueHash,origin:kind,sources:await refs(content,path,kind)});}}
 for(const path of old.keys())if(!(path in capabilityFields(content)))fields.push({path,valueHash:null,origin,sources:[]});
 if(fields.length)changes.push({version,at:now(),operationId,fields});
 if(changes.length>64||changes.reduce((n,c)=>n+c.fields.length,0)>1280)fail(413,'attribution_limit','这份包的来源变更记录已达上限；原稿保留，请先导出存档再建立独立包。');
 return attributionSchema.parse({format:1,notice:'process_record_not_authorship_proof',changes});
}
export async function validateAttribution(content:CapabilityContent,value:CapabilityAttribution,packageVersion?:number){
 const parsed=attributionSchema.safeParse(value);if(!parsed.success)fail(400,'attribution_backup','字段来源记录不完整。');let previous=0;for(const change of value.changes){if(change.version<=previous||packageVersion&&change.version>packageVersion||new Set(change.fields.map(f=>f.path)).size!==change.fields.length)fail(400,'attribution_backup','字段来源版本重复或倒序。');previous=change.version;}
 const fields=capabilityFields(content),latest=latestAttribution(value);if(latest.size!==Object.keys(fields).length)fail(400,'attribution_backup','字段来源范围与内容不一致。');for(const[path,text]of Object.entries(fields)){const f=latest.get(path);if(!f||f.valueHash!==await sha({value:text}))fail(400,'attribution_backup','字段来源与原文字指纹不一致。');for(const source of f.sources){const own=content.sources.find(s=>s.id===source.id);const sourceValueHash=await sha({value:source.hash}),recorded=value.changes.some(c=>c.fields.some(f=>f.path===`sources/${source.id}/hash`&&f.valueHash===sourceValueHash));if((!own||own.hash!==source.hash)&&!recorded)fail(400,'attribution_backup','字段所关联资料的版本不一致。');}}
}
