// 日本升学资料库 (2026-11-16): the records of a reference package — school identity records (文部科学省 学校コード),
// each school's official site entry with where that entry came from, lab cards and discovery sources — checked and turned
// into library items with a stable id, a search text and facets. Nothing here is fetched or trusted beyond its shape:
// a record that fails a check is reported and left out, a record without a source is kept and reported, a site address is
// kept exactly as given (an http:// entry stays http://). Names keep their official Japanese form. Pure: no I/O.
import {fill} from '../i18n/core';
export const REF_KINDS=['jp_school','jp_lab','jp_source'] as const;
export type RefKind=typeof REF_KINDS[number];
export const OWNERSHIPS=['national','public','private'] as const;
export type Ownership=typeof OWNERSHIPS[number];

export type SchoolData={code:string;name:string;prefectureCode:string;prefecture:string;ownership:Ownership;
 /** the official site entry and the page it was taken from; null when the package has none */
 site:{url:string;sourceUrl:string|null}|null;
 /** a school that merged into another: where its students and applicants go now */
 successor:{code:string;name:string}|null;
 dataset:{id:string;version:string|null}};
export type LabData={id:string;university:string;schoolCode:string|null;name:string;field:string;scope:string;url:string;admissionsUrl:string|null;
 /** lab: one research group · directory: a directory or research programme to keep looking from */cardKind:string;checkedOn:string|null};
export type SourceData={id:string;category:string;title:string;titleZh:string|null;url:string;publisher:string;authority:string;usage:string;usageText:string|null;
 scope:string;limitations:string;checkedOn:string|null;licenseUrl:string|null;downloads:{format:string;version:string|null;url:string}[]};
export type RefData=SchoolData|LabData|SourceData;
export type RefItem={kind:RefKind;id:string;data:RefData;search:string;facets:string};
export type RefProblem={kind:RefKind;id:string;code:'invalid'|'missing_source'|'note';message:string};

const str=(v:unknown,max=2000)=>typeof v==='string'?v.trim().slice(0,max):'';
const isHttp=(u:string)=>{try{const x=new URL(u);return(x.protocol==='http:'||x.protocol==='https:')&&!!x.hostname;}catch{return false;}};
const isDay=(d:string)=>/^\d{4}-\d{2}-\d{2}$/.test(d);
export const normSearch=(t:string)=>t.normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();
/** Stable JSON (object keys sorted), so the same record always has the same hash. */
export function canonicalJson(v:unknown):string{
 if(Array.isArray(v))return'['+v.map(canonicalJson).join(',')+']';
 if(v&&typeof v==='object')return'{'+Object.keys(v as object).sort().map(k=>JSON.stringify(k)+':'+canonicalJson((v as any)[k])).join(',')+'}';
 return JSON.stringify(v??null);
}
export const OWNERSHIP_TEXT:Record<Ownership,{zh:string;ja:string;en:string}>={national:{zh:'国立',ja:'国立',en:'national'},public:{zh:'公立',ja:'公立',en:'public'},private:{zh:'私立',ja:'私立',en:'private'}};
/** 47 prefectures by JIS code, in the official Japanese form */
export const PREFECTURES=['北海道','青森','岩手','宮城','秋田','山形','福島','茨城','栃木','群馬','埼玉','千葉','東京','神奈川','新潟','富山','石川','福井','山梨','長野','岐阜','静岡','愛知','三重','滋賀','京都','大阪','兵庫','奈良','和歌山','鳥取','島根','岡山','広島','山口','徳島','香川','愛媛','高知','福岡','佐賀','長崎','熊本','大分','宮崎','鹿児島','沖縄'];

/** A school's search text and facets from its identity record (the same for the first import and every later merge). */
export function schoolIndexBase(d:SchoolData):{search:string;facets:string}{
 const ot=OWNERSHIP_TEXT[d.ownership]??{zh:'',en:''};const site=d.site,successor=d.successor;
 return{search:normSearch([d.name,d.code,d.prefecture,d.prefectureCode,ot.zh,ot.en,site?.url??'',successor?`${successor.name} ${successor.code}`:''].join(' ')),
  facets:`|pref:${d.prefectureCode}|own:${d.ownership}|${successor?'legacy|':''}${site?'site|':''}${site&&site.url.startsWith('http:')?'http|':''}${site&&!site.sourceUrl?'nosource|':''}`};
}
/** schools.json + school-sites.json + legacy-schools.json → school items. */
export function schoolItems(schools:unknown,sites:unknown,legacy:unknown,dataset:{id:string;version:string|null}={id:'mext-school-codes',version:null}):{items:RefItem[];problems:RefProblem[]}{
 const items:RefItem[]=[],problems:RefProblem[]=[];const bad=(id:string,message:string)=>problems.push({kind:'jp_school',id,code:'invalid',message});
 const siteMap=sites&&typeof sites==='object'&&!Array.isArray(sites)?sites as Record<string,unknown>:{};
 const legacyMap=legacy&&typeof legacy==='object'&&!Array.isArray(legacy)?legacy as Record<string,unknown>:{};
 const rows=Array.isArray(schools)?schools:[];if(!Array.isArray(schools))problems.push({kind:'jp_school',id:'*',code:'invalid',message:'schools 不是列表，没有导入学校。'});
 const names=new Map<string,string>();const seen=new Set<string>();
 for(const r of rows){const code=str((r as any)?.id,20);
  if(!/^[A-Z]\d{12}$/.test(code)){bad(code||'?','学校代码格式不对（应为 1 个字母加 12 位数字），没有导入。');continue;}
  if(seen.has(code)){bad(code,'同一个学校代码出现了两次，后一条没有导入。');continue;}
  const name=str((r as any).name,120),pc=str((r as any).prefectureCode,2),own=str((r as any).ownership,20) as Ownership;
  if(!name){bad(code,'没有校名，没有导入。');continue;}
  if(!/^\d{2}$/.test(pc)||Number(pc)<1||Number(pc)>47){bad(code,'都道府县代码不在 01–47，没有导入。');continue;}
  if(!OWNERSHIPS.includes(own)){bad(code,'设立类别不是国立、公立或私立，没有导入。');continue;}
  seen.add(code);names.set(code,name);
 }
 for(const r of rows){const code=str((r as any)?.id,20);if(!seen.has(code)||items.some(x=>x.id===code))continue;
  const name=names.get(code)!,pc=str((r as any).prefectureCode,2),own=str((r as any).ownership,20) as Ownership,pref=str((r as any).prefecture,20)||PREFECTURES[Number(pc)-1];
  const sv=siteMap[code] as any;let site:SchoolData['site']=null;
  if(sv&&typeof sv==='object'){const url=str(sv.url,500),src=str(sv.sourceUrl,500);
   if(!isHttp(url))problems.push({kind:'jp_school',id:code,code:'invalid',message:'官网入口不是 http(s) 地址，没有收录这个入口（学校本身已导入）。'});
   else{site={url,sourceUrl:isHttp(src)?src:null};if(!site.sourceUrl)problems.push({kind:'jp_school',id:code,code:'missing_source',message:'官网入口没有出处，已收录并标为缺出处。'});}}
  const to=str(legacyMap[code],20);let successor:SchoolData['successor']=null;
  if(to){if(names.has(to)&&to!==code)successor={code:to,name:names.get(to)!};else problems.push({kind:'jp_school',id:code,code:'invalid',message:'继承学校的代码不在名录里，没有记下继承关系。'});}
  if(!site&&!successor)problems.push({kind:'jp_school',id:code,code:'note',message:'名录里有这所学校，但资料包没有它的官网入口。'});
  const data:SchoolData={code,name,prefectureCode:pc,prefecture:pref,ownership:own,site,successor,dataset};
  items.push({kind:'jp_school',id:code,data,...schoolIndexBase(data)});
 }
 for(const k of Object.keys(legacyMap))if(!seen.has(k))problems.push({kind:'jp_school',id:k,code:'invalid',message:'继承关系里的旧校代码不在名录里，没有导入。'});
 for(const k of Object.keys(siteMap))if(!seen.has(k))problems.push({kind:'jp_school',id:k,code:'invalid',message:'官网入口对应的学校代码不在名录里，没有导入这个入口。'});
 return{items,problems};
}

/** lab-cards.json → lab items, matched to a school by its official name when the name is in the library. */
export function labItems(cards:unknown,schoolByName:Map<string,string>):{items:RefItem[];problems:RefProblem[]}{
 const items:RefItem[]=[],problems:RefProblem[]=[];
 if(!Array.isArray(cards)){problems.push({kind:'jp_lab',id:'*',code:'invalid',message:'研究室卡不是列表，没有导入。'});return{items,problems};}
 for(const r of cards){const id=str((r as any)?.id,80);
  if(!/^[a-z0-9][a-z0-9-]{1,79}$/.test(id)){problems.push({kind:'jp_lab',id:id||'?',code:'invalid',message:'资料卡编号格式不对，没有导入。'});continue;}
  if(items.some(x=>x.id===id)){problems.push({kind:'jp_lab',id,code:'invalid',message:'同一个资料卡编号出现了两次，后一条没有导入。'});continue;}
  const university=str((r as any).university,120),name=str((r as any).name,200),url=str((r as any).url,500),adm=str((r as any).admissionsUrl,500),checked=str((r as any).checkedOn,10);
  if(!university||!name){problems.push({kind:'jp_lab',id,code:'invalid',message:'没有大学或研究室名称，没有导入。'});continue;}
  if(!isHttp(url)){problems.push({kind:'jp_lab',id,code:'missing_source',message:'没有可打开的官方页面，没有导入（资料卡必须能回到原页）。'});continue;}
  const schoolCode=schoolByName.get(university)??null;
  if(!schoolCode)problems.push({kind:'jp_lab',id,code:'note',message:fill('「{university}」在学校名录里没有同名记录，没有和学校关联。',{university})});
  if(!isHttp(adm))problems.push({kind:'jp_lab',id,code:'note',message:'没有招生入口；申请条件要另查校方要项。'});
  if(!isDay(checked))problems.push({kind:'jp_lab',id,code:'missing_source',message:'没有核对日期。'});
  const data:LabData={id,university,schoolCode,name,field:str((r as any).field,300),scope:str((r as any).scope,1000),url,admissionsUrl:isHttp(adm)?adm:null,cardKind:str((r as any).kind,20)||'lab',checkedOn:isDay(checked)?checked:null};
  items.push({kind:'jp_lab',id,data,search:normSearch([university,name,data.field,data.scope,schoolCode??''].join(' ')),facets:`|lkind:${data.cardKind}|${schoolCode?'school:'+schoolCode+'|':''}`});
 }
 return{items,problems};
}

/** discovery-sources.json → source items; its usage definitions travel with each source so a source says what it may be used for. */
export function sourceItems(doc:unknown):{items:RefItem[];problems:RefProblem[];coverage:string|null;rules:string[]}{
 const items:RefItem[]=[],problems:RefProblem[]=[];const d=doc&&typeof doc==='object'?doc as any:{};
 const defs:Record<string,string>=d.usageDefinitions&&typeof d.usageDefinitions==='object'?d.usageDefinitions:{};
 if(!Array.isArray(d.sources)){problems.push({kind:'jp_source',id:'*',code:'invalid',message:'来源目录里没有 sources 列表，没有导入。'});return{items,problems,coverage:null,rules:[]};}
 for(const r of d.sources){const id=str(r?.id,80);
  if(!/^[a-z0-9][a-z0-9._-]{1,79}$/i.test(id)){problems.push({kind:'jp_source',id:id||'?',code:'invalid',message:'来源编号格式不对，没有导入。'});continue;}
  if(items.some(x=>x.id===id)){problems.push({kind:'jp_source',id,code:'invalid',message:'同一个来源编号出现了两次，后一条没有导入。'});continue;}
  const url=str(r.url,500),title=str(r.title,300),checked=str(r.checkedOn,10),usage=str(r.usage,40);
  if(!title||!isHttp(url)){problems.push({kind:'jp_source',id,code:'invalid',message:'没有标题或可打开的地址，没有导入。'});continue;}
  if(!isDay(checked))problems.push({kind:'jp_source',id,code:'missing_source',message:'没有核对日期。'});
  if(!defs[usage])problems.push({kind:'jp_source',id,code:'note',message:fill('用途「{usage}」没有定义，按“只保存链接”理解。',{usage:usage||'—'})});
  const lic=str(r.licenseUrl,500);
  const downloads=Array.isArray(r.downloads)?r.downloads.filter((x:any)=>isHttp(str(x?.url,500))).slice(0,6).map((x:any)=>({format:str(x.format,20),version:str(x.version,80)||null,url:str(x.url,500)})):[];
  const data:SourceData={id,category:str(r.category,40),title,titleZh:str(r.titleZh,300)||null,url,publisher:str(r.publisher,200),authority:str(r.authority,40),usage:defs[usage]?usage:'link-only',usageText:defs[usage]??defs['link-only']??null,
   scope:str(r.scope,1000),limitations:str(r.limitations,1000),checkedOn:isDay(checked)?checked:null,licenseUrl:isHttp(lic)?lic:null,downloads};
  items.push({kind:'jp_source',id,data,search:normSearch([title,data.titleZh??'',data.publisher,data.category,data.scope,data.limitations,id].join(' ')),facets:`|cat:${data.category}|usage:${data.usage}|auth:${data.authority}|`});
 }
 return{items,problems,coverage:str(d.coverage,2000)||null,rules:Array.isArray(d.evidenceRules)?d.evidenceRules.map((x:unknown)=>str(x,600)).filter(Boolean).slice(0,12):[]};
}

/** What one import does to the library, given the latest revision of each record already there. */
export type Latest={rev:number;hash:string;state:string};
export function planUpsert(items:{id:string;hash:string}[],latest:Map<string,Latest>){
 const insert:{id:string;rev:number;hash:string;why:'added'|'modified'}[]=[],supersede:string[]=[],restore:string[]=[],touch:string[]=[];
 for(const x of items){const l=latest.get(x.id);
  if(!l){insert.push({id:x.id,rev:1,hash:x.hash,why:'added'});continue;}
  if(l.hash===x.hash){if(l.state==='retired')restore.push(x.id);else touch.push(x.id);continue;}
  supersede.push(x.id);insert.push({id:x.id,rev:l.rev+1,hash:x.hash,why:'modified'});
 }
 return{insert,supersede,restore,touch};
}
