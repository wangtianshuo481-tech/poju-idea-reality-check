import publication from './ref-platform-payload.json' with {type:'json'};
import type {RosterScope} from '../../unified/ref-coverage';
import {canonicalJson} from '../../unified/ref-library';
import {labFacets,labSearch} from '../../unified/ref-skills';
import {publicRosterUrl,rosterName} from '../../unified/roster-curation';
import {facultyFromRoster,facultySearch} from './faculty-pilot';
import {sha256,type Ctx} from './db';
import {labFromRoster} from './ref-roster-lab';

type Discovery={platform:'mynavi'|'jpss';url:string};
export type PlatformScope=Omit<RosterScope,'entries'>&{discovery:Discovery[];entries:PlatformEntry[]};
type Corroboration={unit:string;role:string;labName?:string;sourceUrl:string;detailUrl?:string};
export type PlatformEntry={name:string;refId:string;match:'new';role?:string;unit?:string;url?:string;topic?:string;topicSourceUrl?:string;evidenceNote?:string;sourceYear?:number;currentRoleSourceUrl?:string;corroboration?:Corroboration[];educationContext?:'undergraduate-seminar'|'research-lab'|'graduate-faculty'|'unknown'};
export type PlatformPublication={version:string;checkedOn:string;scopes:PlatformScope[]};
export const platformRoster=publication as PlatformPublication;

function address(value:string){
 const u=new URL(value);
 return u.host.toLowerCase()+u.pathname.replace(/\/$/,'')+u.search;
}
function dedicated(url:string|undefined,roster:string|undefined){
 return url&&(!roster||address(url)!==address(roster))?address(url):'';
}
export async function platformRefId(scope:Pick<PlatformScope,'schoolCode'|'kind'|'source'>,entry:Pick<PlatformEntry,'name'|'url'>){
 const key=[scope.schoolCode,scope.kind,rosterName(entry.name),dedicated(entry.url,scope.source.url)];
 return 'jp-'+scope.kind+'-'+scope.schoolCode.toLowerCase()+'-'+(await sha256(canonicalJson(key))).slice(0,20);
}

function assertSource(url:string){
 if(!publicRosterUrl(url)||/[\p{C}<>]/u.test(url))throw Error('Invalid reference source URL');
}
function officialHost(url:string){
 const host=new URL(url).hostname;
 return !/(^|\.)(mynavi\.jp|jpss\.jp)$/.test(host);
}
function safeText(value:string){
 if(!value.trim()||/[\p{C}]/u.test(value))throw Error('Unexpected control character or empty source field');
}
function checkScope(scope:PlatformScope,day:string){
 if('publicationState' in scope&&scope.publicationState!=='approved')throw Error('Scope has not cleared publication review '+scope.id);
 if(!/^F\d{12}$/.test(scope.schoolCode)||!['lab','faculty'].includes(scope.kind)||!scope.id||scope.source.checkedOn>day||
  !/^\d{4}-\d{2}-\d{2}$/.test(scope.source.checkedOn)||!scope.entries.length||
  (scope.expected!==null&&(!Number.isInteger(scope.expected)||scope.expected<scope.entries.length)))throw Error('Invalid publication scope '+scope.id);
 [scope.schoolName,scope.unit,scope.source.title].forEach(safeText);
 assertSource(scope.source.url);
 if(!officialHost(scope.source.url))throw Error('Platform discovery cannot establish official evidence');
 for(const link of scope.discovery){
  assertSource(link.url);const domain=link.platform==='mynavi'?'mynavi.jp':link.platform==='jpss'?'jpss.jp':'';
  const host=new URL(link.url).hostname;
  if(!domain||!(host===domain||host.endsWith('.'+domain)))throw Error('Unverified discovery platform '+link.url);
 }
}
type EvidenceIdentity={kind:string;id:string;school:string;name:string;unit:string;url:string;roster:string};
type Decision={id:string;action:'existing'|'review';candidates:string[]};
function identityKey(record:EvidenceIdentity){return [record.kind,record.school,rosterName(record.name)].join('|');}
function sameIdentity(input:EvidenceIdentity,prior:EvidenceIdentity){
 if(identityKey(input)!==identityKey(prior))return false;
 const profile=dedicated(input.url,input.roster);
 if(profile&&profile===dedicated(prior.url,prior.roster))return true;
 return !!input.roster&&!!prior.roster&&address(input.roster)===address(prior.roster)&&
  !!input.unit&&rosterName(input.unit)===rosterName(prior.unit)&&
  (!profile||!dedicated(prior.url,prior.roster));
}
function researchQuestion(topic:string){
 const methods:[RegExp,string][]=[
  [/情報|計算|機械学習|データ|アルゴリズム|統計|数理/,'找出原文中的数据或模型，提出一个可用对照数据检验的问题。'],
  [/医|薬|健康|看護|生命|細胞/,'分清原文观察的对象、方法和适用范围，写下还需哪类研究证据。'],
  [/材料|物性|物理|エネルギー|化学|構造|機械/,'从原文中找出研究对象与测量条件，说明改变哪个条件有助于回答你的问题。'],
  [/経済|経営|社会|政治|法学|政策|教育|文化|歴史|言語/,'找出原文处理的案例或材料，提出一个可以用明确来源回答的比较问题。'],
 ];
 return methods.find(([pattern])=>pattern.test(topic))?.[1]??'对照一项校方公开成果，写出研究问题、使用的方法及与个人目标的一处具体联系。';
}
type ExportSkill={id:string;version:string;checkedOn:string;evidence:string;title:string;when:string;confirmed:string[];steps:string[];standard:string[];sources:{role:string;title:string;url:string}[];sha256:string};
export type ProjectedRow={kind:'jp_lab'|'jp_faculty';id:string;school:string;identity:EvidenceIdentity;skill:ExportSkill;discovery:Discovery[];
 data:string;hash:string;search:string;facets:string};
export async function preparePlatformRows(pack:PlatformPublication):Promise<ProjectedRow[]>{
 const rows:ProjectedRow[]=[],ids=new Set<string>(),scopeIds=new Set<string>();
 if(!/^[a-z0-9-]{1,100}$/.test(pack.version)||!/^\d{4}-\d{2}-\d{2}$/.test(pack.checkedOn))throw Error('Invalid publication metadata');
 for(const scope of pack.scopes){
  checkScope(scope,pack.checkedOn);
  if(scopeIds.has(scope.id))throw Error('Duplicate roster scope '+scope.id);scopeIds.add(scope.id);
  for(const entry of scope.entries){
   const unit=entry.unit??scope.unit,id=await platformRefId(scope,entry);
   if(entry.match!=='new'||entry.refId!==id||ids.has(id))throw Error('Invalid or duplicate platform reference '+entry.refId);
   for(const s of [entry.name,unit,entry.role,entry.topic,entry.evidenceNote])if(s!==undefined)safeText(s);
   if(scope.kind==='faculty'&&!entry.role?.trim())throw Error('Missing official role '+id);
   const year=entry.sourceYear,releaseYear=Number(pack.checkedOn.slice(0,4));
   if(year!==undefined&&(!Number.isInteger(year)||year<1900||year>releaseYear+1||!entry.evidenceNote))throw Error('Dated reference needs its original scope '+id);
   if(entry.evidenceNote&&entry.evidenceNote.length>400)throw Error('Invalid temporal evidence note '+id);
   if(scope.kind==='faculty'&&entry.evidenceNote&&(year===undefined||year<releaseYear)&&!entry.currentRoleSourceUrl)throw Error('Historical role lacks current faculty source '+id);
   if(Boolean(entry.topic)!==Boolean(entry.topicSourceUrl))throw Error('Research clue needs a named official source '+id);
   for(const url of [entry.url,entry.topicSourceUrl,entry.currentRoleSourceUrl])if(url){assertSource(url);if(!officialHost(url))throw Error('Third-party official source '+id);}
   for(const link of entry.corroboration??[]){
    if(scope.kind!=='faculty')throw Error('Unexpected faculty corroboration '+id);
    for(const text of [link.unit,link.role,link.labName].filter((v):v is string=>!!v))safeText(text);
    for(const url of [link.sourceUrl,link.detailUrl].filter((v):v is string=>!!v)){assertSource(url);if(!officialHost(url))throw Error('Invalid corroboration '+id);}
   }
   const data=scope.kind==='lab'?labFromRoster(scope,entry):facultyFromRoster(scope,{...entry,role:entry.role!});
   const skill=data.skill!;
   const context=entry.educationContext??'unknown';
   if(!['undergraduate-seminar','research-lab','graduate-faculty','unknown'].includes(context))throw Error('Unknown educational context '+id);
   const undergraduate=context==='undergraduate-seminar';
   const topic=entry.topic,clue=topic?'校方所列研究线索为「'+topic+'」。':'';
   skill.when='为'+scope.schoolName+'「'+entry.name+'」准备有出处的研究方向核对表。';
   skill.confirmed=[scope.schoolName+'「'+unit+'」'+(entry.evidenceNote?'校方资料记载':'校方名单列有')+entry.name+(entry.role?'（'+entry.role+'）':'')+'。',...(entry.evidenceNote?[entry.evidenceNote]:[]),...(undergraduate?['该条目来自学部ゼミ资料，所核范围为学部。']:[]),...(clue?[clue]:[])];
   skill.steps=['打开「'+scope.source.title+'」，核对「'+entry.name+'」与「'+unit+'」的对应关系。',topic?
    '回到校方原文中的「'+topic+'」。'+researchQuestion(topic):
    '在校方资料里查找「'+entry.name+'」公开的研究主题，记录原文及出处。尚无原文的主题标为待核。',
    undergraduate?'分别查学部配属办法与大学院所属记录。只有目标课程另有官方依据时，再查该年度募集要项、资格、事前联系与接收情况。':'区分学部配属、大学院入试及研究生路径，查目标年度募集要项、资格、期限与接收情况，再准备联系草稿。'];
   skill.standard=['保留学校、'+entry.name+'、'+unit+'及校方原网址。',topic?'把「'+topic+'」的校方事实、个人匹配理由及待查问题分开列出。':'写明当前确认的是校方名单身份，补充研究方向时附个人档案或研究室原文。','目标路径、年度资格、期限和接收情况须查当期官方文件。'];
   if('clue' in data){
    for(const link of entry.corroboration??[]){
     if(!data.affiliations.includes(link.unit))data.affiliations.push(link.unit);
     skill.confirmed.push('学部校方资料另列「'+link.unit+'」的'+entry.name+'（'+link.role+'）'+(link.labName?'，并标有「'+link.labName+'」':'')+'。');
     const citations=[{role:'directory',title:scope.schoolName+' · '+link.unit,url:link.sourceUrl},
      ...(link.detailUrl?[{role:'research',title:link.labName??link.unit,url:link.detailUrl}]:[])];
     for(const source of citations)if(!skill.sources.some(s=>s.url===source.url)){skill.sources.push(source);data.relatedSources.push(source);}
    }
    data.steps=skill.steps;data.clue=skill.confirmed.join('');data.clueSourceUrl=entry.topicSourceUrl??scope.source.url;
    if(topic){
     data.translations={en:{field:unit,clue:'Research topic listed by the university: '+topic,steps:['Verify '+entry.name+' and the affiliation on the university roster.','Read the university source for '+topic+' and connect it to your research plan.','Check current admissions and contact requirements.'],unknowns:data.translations?.en?.unknowns??[]},
      ja:{field:unit,clue:'大学の掲載する研究情報「'+topic+'」',steps:['大学の名簿で'+entry.name+'の所属を確認する。','大学の原文で「'+topic+'」と研究計画との接点を調べる。','希望年度の募集要項で出願資格、日程、事前連絡の要否を確認する。'],unknowns:data.translations?.ja?.unknowns??[]}};
    }
   }
   if(entry.currentRoleSourceUrl&&!skill.sources.some(s=>s.url===entry.currentRoleSourceUrl))skill.sources.push({role:'directory',title:entry.name+' · 現行教員名簿',url:entry.currentRoleSourceUrl});
   if(entry.topicSourceUrl&&!skill.sources.some(s=>s.url===entry.topicSourceUrl))skill.sources.push({role:'research',title:entry.name+' · 研究情報',url:entry.topicSourceUrl});
   const structuredSkillHash=await sha256(canonicalJson({...skill,sha256:''}));
   const exported={...skill,sha256:structuredSkillHash};
   const read=JSON.stringify({...data,skill:exported,educationContext:context,...(entry.evidenceNote?{evidenceNote:entry.evidenceNote,sourceYear:entry.sourceYear}:{}),discoverySources:scope.discovery});
   const kind=scope.kind==='lab'?'jp_lab':'jp_faculty';
   const identity={kind,id,school:scope.schoolCode,name:entry.name,unit,url:entry.url??'',roster:scope.source.url};
   rows.push({kind,id,school:scope.schoolCode,identity,skill:exported,discovery:scope.discovery,data:read,hash:await sha256(canonicalJson(JSON.parse(read))),
    search:'cardKind' in data?labSearch(data):'',facets:'cardKind' in data?labFacets(data):'|school:'+scope.schoolCode+'|skill|'});
   ids.add(id);
  }
 }
 return rows;
}

type Db=Ctx['db'];
const fence="NOT EXISTS (SELECT 1 FROM ref_batches WHERE state='open') AND NOT EXISTS (SELECT 1 FROM ref_catalog_imports WHERE state IN ('open','ready'))";
const schoolGate="(SELECT COUNT(DISTINCT id) FROM ref_items WHERE kind='jp_school' AND state='active' AND json_extract(data,'$.successor') IS NULL AND id IN(SELECT value FROM json_each(?)))=?";
const generation='(SELECT COALESCE(MAX(rowid),0) FROM ref_items)';
async function existingIdentities(db:Db,codes:string[]){
 const list:EvidenceIdentity[]=[];
 for(const code of codes){
  const prior=await db.prepare(`SELECT kind,id,json_extract(data,'$.schoolCode') school,json_extract(data,'$.name') name,
   COALESCE(json_extract(data,'$.affiliations[0]'),json_extract(data,'$.field'),'') unit,
   COALESCE(json_extract(data,'$.profileUrl'),json_extract(data,'$.url'),'') url,
   COALESCE(json_extract(data,'$.roster.url'),json_extract(data,'$.directoryUrl'),'') roster FROM ref_items
   WHERE kind IN('jp_faculty','jp_lab') AND json_extract(data,'$.schoolCode')=?
   AND COALESCE(json_extract(data,'$.cardKind'),'lab')<>'directory'`).bind(code).all<EvidenceIdentity>();
  list.push(...prior.results.filter(row=>row.name));
  for(const {id,data} of facultySearch({q:'',school:code,limit:10000,offset:0}).items)
   list.push({id,kind:'jp_faculty',school:code,name:data.name,unit:data.affiliations[0]??'',url:data.profileUrl,roster:data.roster?.url??''});
 }
 return list;
}
export async function installPlatformRoster(db:Db,pack:PlatformPublication){
 if(!pack.scopes.length)return;
 const codes=[...new Set(pack.scopes.map(s=>s.schoolCode))],encoded=JSON.stringify(codes);
 const gate=fence+' AND '+schoolGate;
 const probe=await db.prepare(`SELECT EXISTS(SELECT 1 FROM ref_batches WHERE id=?) done,(${gate}) ready,${generation} generation`)
  .bind(pack.version,encoded,codes.length).first<{done:number;ready:number;generation:number}>();
 if(!probe||probe.done||!probe.ready)return;
 const domains=await db.prepare(`SELECT id,json_extract(data,'$.site.url') site FROM ref_items
  WHERE kind='jp_school' AND state='active' AND id IN(SELECT value FROM json_each(?))`).bind(encoded).all<{id:string;site:string}>();
 const sites=new Map(domains.results.map(r=>[r.id,r.site&&new URL(r.site).hostname.replace(/^www\./,'')]));
 for(const scope of pack.scopes){
  const school=sites.get(scope.schoolCode);
  for(const url of [scope.source.url,...scope.entries.flatMap(e=>[e.topicSourceUrl,e.url,e.currentRoleSourceUrl,...(e.corroboration??[]).flatMap(x=>[x.sourceUrl,x.detailUrl])])].filter((x):x is string=>!!x)){
   const host=new URL(url).hostname;
   // A changed campus domain requires curator reconciliation. Leave this supplement waiting and the existing library readable.
   if(!school||(host!==school&&!host.endsWith('.'+school)))return;
  }
 }
 const [planned,prior,digest]=await Promise.all([preparePlatformRows(pack),existingIdentities(db,codes),sha256(canonicalJson(pack))]);
 const additions:ProjectedRow[]=[],skipped:Decision[]=[];
 const index=new Map<string,EvidenceIdentity[]>();
 function keys(record:EvidenceIdentity){
  const root=record.kind+'|'+record.school+'|',profile=dedicated(record.url,record.roster);
  const name=rosterName(record.name);
  const alias=record.kind==='jp_lab'&&name.endsWith('研究室')&&name.length>3?name.slice(0,-3):name;
  return [root+'id:'+record.id,root+'name:'+alias,...(profile?[root+'url:'+profile]:[])];
 }
 for(const candidate of [...prior,...planned.map(row=>row.identity)]){
  for(const key of keys(candidate)){const found=index.get(key);if(found)found.push(candidate);else index.set(key,[candidate]);}
 }
 for(const row of planned){
  const matches=[...new Set(keys(row.identity).flatMap(key=>index.get(key)??[]))].filter(x=>x!==row.identity);
  if(matches.length){
   const ids=[...new Set(matches.map(x=>x.id))].sort();
   skipped.push({id:row.id,action:ids.length===1&&matches.some(x=>sameIdentity(row.identity,x))?'existing':'review',candidates:ids});
  }else additions.push(row);
 }
 const id=pack.version,stamp=new Date().toISOString(),op=crypto.randomUUID();
 const owned="EXISTS(SELECT 1 FROM ref_batches WHERE id=? AND state='finished' AND json_extract(report,'$.operation')=?)";
 const report={operation:op,parts:{},retired:{},partial:true,planned:planned.length,skipped};
 const statements=[db.prepare(`INSERT INTO ref_batches(id,label,digest,operator,state,started_at,finished_at,report)
  SELECT ?,?,?,'reference-roster','finished',?,?,? WHERE ${gate} AND ${generation}=? ON CONFLICT(id) DO NOTHING`)
  .bind(id,'日本大学 · 校方来源补全',digest,stamp,stamp,JSON.stringify(report),encoded,codes.length,probe.generation)];
 // Every row is an immutable first revision. The batch and its actual row counts commit in one D1 transaction.
 const perStatement=40;
 for(let i=0;i<additions.length;i+=perStatement){
  const chunk=additions.slice(i,i+perStatement).map(({kind,id,search,facets,data,hash})=>({kind,id,search,facets,data,hash}));
  statements.push(db.prepare(`INSERT INTO ref_items(kind,id,rev,hash,state,batch_id,seen_batch,search,facets,data,created_at,updated_at)
   SELECT json_extract(value,'$.kind'),json_extract(value,'$.id'),1,json_extract(value,'$.hash'),'active',?,?,
    json_extract(value,'$.search'),json_extract(value,'$.facets'),json_extract(value,'$.data'),?,?
   FROM json_each(?) WHERE ${owned} AND NOT EXISTS(SELECT 1 FROM ref_items old WHERE old.kind=json_extract(value,'$.kind') AND old.id=json_extract(value,'$.id'))`)
   .bind(id,id,stamp,stamp,JSON.stringify(chunk),id,op));
 }
 statements.push(db.prepare(`UPDATE ref_batches SET report=json_set(report,'$.roster',json_object(
  'labs',(SELECT COUNT(*) FROM ref_items WHERE batch_id=? AND kind='jp_lab'),
  'faculty',(SELECT COUNT(*) FROM ref_items WHERE batch_id=? AND kind='jp_faculty'))) WHERE id=? AND ${owned}`).bind(id,id,id,id,op));
 await db.batch(statements);
}

export function platformSkillMarkdown(row:ProjectedRow){
 const {skill}=row,data=JSON.parse(row.data);
 const quote=(s:string)=>JSON.stringify(s);
 const bullets=(items:string[])=>items.map(item=>'- '+item).join('\n');
 const sources=skill.sources.map(src=>'- '+src.role+' · ['+src.title.replace(/[\[\]]/g,'')+'](<'+src.url+'>)').join('\n');
 const discovery=row.discovery.map(link=>'- '+link.platform+' · <'+link.url+'>').join('\n');
 const front=['---','name: '+skill.id,'description: '+quote(skill.when),'version: '+quote(skill.version),'category: '+(row.kind==='jp_lab'?'lab':'faculty'),
  'school_code: '+row.school,'entity_key: '+quote(data.name),'evidence_depth: '+skill.evidence,'checked_on: '+skill.checkedOn,'---'];
 return [...front,'','# '+skill.title,'','## 何时使用','',skill.when,'','## 这次已确认到哪里','',bullets(skill.confirmed),'','## 工作步骤','',
  skill.steps.map((s,i)=>(i+1)+'. '+s).join('\n'),'','## 交付与完成标准','',skill.standard.join('\n\n'),'','## 官方出处','',sources,
  ...(discovery?['','## 第三方发现线索','',discovery]:[]),''].join('\n');
}
