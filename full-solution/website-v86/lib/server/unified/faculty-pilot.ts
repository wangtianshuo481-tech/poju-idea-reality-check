import {researchTopicQuery} from '../../unified/research-topics';
import facultyV1 from '../faculty-pilot.json' with {type:'json'};
import facultyExpansion from '../faculty-expansion.json' with {type:'json'};
import {canonicalJson} from '../../unified/ref-library';
import type {RosterEntry,RosterScope,RosterSource} from '../../unified/ref-coverage';
import {sha256} from './db';
import {foldAcademicSearch,resolveUniversityQuery,partialUniversityCodes} from '../../unified/university-search';

type Source={title:string;url:string;role:string};
type Translation={field:string;clue:string;steps:string[];unknowns:string[]};
type MasterGuidance={program:string;roleLabel:string;sourceUrl:string;observedOn:string};
type Profile={profileId:string;name:string;kana?:string;romaji?:string;title:string;affiliations:string[];profileUrl:string;profileUpdatedOn?:string;
 cluster:string;labName?:string;labUrl?:string;labEvidenceUrl?:string;catalogLabId?:string;field:string;clue:string;clueSourceUrl?:string;steps:string[];unknowns:string[];relatedSources:Source[];
 translations?:Partial<Record<'en'|'ja',Translation>>;masterGuidance?:MasterGuidance[];kakenId?:string;roster?:RosterSource};
type AdmissionScope='master'|'doctorate'|'overview';
type AdmissionEntries=Partial<Record<AdmissionScope,string>>;
type AdmissionRoutes=AdmissionEntries&{doctor?:string;international?:string|AdmissionEntries};
type ExpansionProfile=Profile&{schoolCode:string;university:string;verifiedOn:string;schoolSite?:string;admissions?:AdmissionRoutes};

export const FACULTY_SCHOOL='F115110105046';
const FACULTY_SCHOOL_URL='https://www.niigata-u.ac.jp/';
const university='新潟大学';
const checkedOn='2026-11-17';

export function facultyReferenceId(profileId:string,schoolCode=FACULTY_SCHOOL){
 const school=schoolCode===FACULTY_SCHOOL?'niigata':schoolCode.toLowerCase();
 return `jp-faculty-${school}-${profileId}`;
}
function describe(row:Profile,version:number,day:string,schoolCode=FACULTY_SCHOOL,schoolName=university,id=facultyReferenceId(row.profileId,schoolCode)){
 const evidence=row.roster?'official-faculty-roster' as const:'official-faculty' as const;
 const sources=[row.roster?{title:row.roster.title,url:row.roster.url,role:'directory'}:{title:row.name+' · '+schoolName+'研究者総覧',url:row.profileUrl,role:'profile'},...row.relatedSources];
 const uniqueSources=sources.filter((source,i)=>sources.findIndex(x=>x.url===source.url)===i);
 const skill={id,title:row.name+' · 研究与申请准备',version:`${day}-r${version}`,checkedOn:day,evidence,
  when:`了解${schoolName}「${row.name}」公开的研究方向，并准备有出处的申请核对表或一封本人可编辑的日语联系草稿。`,
  confirmed:[row.clue],steps:row.steps,standard:['写明导师、研究资料出处和自己的研究关联。','把目标年度的招生、联系要求和导师是否接收写入待核项。'],sources:uniqueSources};
 return {...row,schoolCode,university:schoolName,checkedOn:day,evidence,authorship:'platform-curated' as const,
  eligibility:'pending' as const,acceptance:'pending' as const,priorContact:'pending' as const,skill};
}
export type FacultyData=ReturnType<typeof describe>&{schoolSite?:string;admissions?:AdmissionRoutes;verifiedOn?:string};
export type FacultyRow={kind:'jp_faculty';id:string;rev:number;batch:string;updatedAt:string;data:FacultyData};

/** An official roster proves the named appointment and its scope. Use the real profile and admissions rules to go further. */
export function facultyFromRoster(scope:RosterScope,entry:RosterEntry&{refId:string;role:string}):FacultyData{
 const field=entry.unit??scope.unit;
 const source=scope.source;
 const notes={
  zh:{field,clue:'校方名单可核对姓名、职称和所属。具体研究主题请进一步查阅教员资料。',
   steps:['打开校方名单，核对姓名、职称和所属院系。','查教员档案或研究室原文，用一条可引用的研究线索判断方向是否合适。','按目标年度的募集要项核对资格、时间和事前联系规则。准备本人可编辑的联系草稿。'],
   unknowns:['当年申请条件与截止日期','导师是否接收学生及是否必须事前联系','研究主题与自己的具体关联']},
  en:{field,clue:'The university roster verifies the name, role and affiliation. Consult the faculty profile for specific research topics.',
   steps:['Open the university roster and check the name, title and affiliation.','Read the faculty profile or lab page and record one citable research topic that connects to your interests.','Check eligibility, dates and prior-contact rules for your intended admission year. Prepare an editable outreach draft.'],
   unknowns:['Application requirements and deadlines for the intended year','Whether the faculty member takes students and whether prior contact is required','A specific connection between the research and your interests']},
  ja:{field,clue:'大学の名簿で氏名・職位・所属を確認できます。具体的な研究テーマは教員のプロフィールなどで確認してください。',
   steps:['大学の名簿で氏名、職位、所属を確認する。','教員プロフィールや研究室のページを読み、自分の関心との接点が分かる研究情報と出典を一つ記録する。','希望年度の募集要項で資格・日程・事前連絡を確認し、自分で編集できる連絡文を用意する。'],
   unknowns:['希望年度の出願資格と締切','学生受け入れの有無および事前連絡の要否','研究テーマと自分の関心との具体的な接点']},
 };
 return describe({profileId:entry.refId.slice(entry.refId.lastIndexOf('-')+1),name:entry.name,romaji:entry.romaji,
  title:entry.role,affiliations:[field],profileUrl:entry.url??source.url,cluster:'other',...notes.zh,clueSourceUrl:source.url,
  relatedSources:entry.url&&entry.url!==source.url?[{title:entry.name,url:entry.url,role:'research'}]:[],
  roster:source,translations:{en:notes.en,ja:notes.ja}},1,source.checkedOn,scope.schoolCode,scope.schoolName,entry.refId);
}

const NIIGATA_ADMISSIONS={
 master:'https://www.ias.niigata-u.ac.jp/admissions/guidelines/',
 doctorate:'https://www.gs.niigata-u.ac.jp/~gsweb/admission/schedule.html',
 overview:'https://www.niigata-u.ac.jp/academics/graduate/science/',
} as const;

function degreeScope(degree:string):AdmissionScope{
 const text=degree.normalize('NFKC').toLowerCase();
 const other=text.replace(/博士\s*(?:[課课]程\s*)?前期/g,'');
 const master=other!==text||/修士|硕士|碩士|前期[課课]程|master/.test(text);
 const doctorate=/博士|後期課程|后期课程|doctor|\bph[.\s]*d\b/.test(other);
 return master===doctorate?'overview':master?'master':'doctorate';
}

const internationalSelection=/^(外国人留学生(特別)?(選抜|選考|入試)|私費外国人留学生(特別)?選抜|留学生(特別|国際)選抜(プログラム)?|外国留学生(特别)?选拔|外国留學生(特別)?選拔|留学生特别选拔|留學生特別選拔|英語による学位取得コース|international (student )?(selection|admissions?))$/i;
const generalSelection=/^(一般選抜|一般入試|一般选拔|一般選拔|general (selection|admissions?))$/i;

export function facultySchoolSite(d:FacultyData){
 return d.schoolSite??(d.schoolCode===FACULTY_SCHOOL?FACULTY_SCHOOL_URL:null);
}

export function facultyAdmissions(d:FacultyData,degree:string,category=''):{scope:AdmissionScope;url:string|null}{
 const entries=d.admissions??(d.schoolCode===FACULTY_SCHOOL?NIIGATA_ADMISSIONS:null);
 const official=(url?:string)=>d.skill.sources.find(s=>s.role==='admissions'&&s.url===url)?.url??null;
 let scope=degreeScope(degree);
 if(!entries)return {scope:'overview',url:null};
 const selection=category.normalize('NFKC').trim();
 if('international' in entries&&entries.international&&scope!=='overview'){
  if(internationalSelection.test(selection)){
   const entry=entries.international;
   const exact=typeof entry==='string'?null:official(entry[scope]);
   return exact?{scope,url:exact}:{scope:'overview',url:official(typeof entry==='string'?entry:entry.overview)??official(entries.overview)};
  }
  if(!generalSelection.test(selection))scope='overview';
 }
 const exact=official(entries[scope]??(scope==='doctorate'&&'doctor' in entries?entries.doctor:undefined));
 return exact?{scope,url:exact}:{scope:'overview',url:official(entries.overview)};
}

function catalogRow(data:FacultyData,rev:number,batch:string):FacultyRow{
 return {kind:'jp_faculty' as const,id:data.skill.id,rev,batch,updatedAt:data.checkedOn+'T00:00:00.000Z',data};
}

// The original records and their hashes are retained for existing plans. Future corrections use a new revision.
const rows=[
 ...(facultyV1 as Profile[]).map(profile=>catalogRow(describe(profile,1,checkedOn),1,'niigata-faculty-2026-11-17-v1')),
 ...(facultyExpansion as ExpansionProfile[]).map(profile=>catalogRow(describe(profile,1,profile.verifiedOn,profile.schoolCode,profile.university),1,`faculty-expansion-${profile.verifiedOn}-v1`)),
];
const latest=new Map<string,(typeof rows)[number]>();
for(const row of rows){
 const prev=latest.get(row.id);
 if(!/^[\w-]{1,80}$/.test(row.id)||!/^F\d{12}$/.test(row.data.schoolCode)||!row.data.university?.trim()||!/^\d{4}-\d{2}-\d{2}$/.test(row.data.checkedOn)||prev?.rev===row.rev)
  throw new Error(`Invalid faculty catalog record ${row.id} rev ${row.rev}`);
 if(!prev||row.rev>prev.rev)latest.set(row.id,row);
}
const newest=[...latest.values()];

export async function facultyRecord(id:string,rev?:number){
 const row=rev===undefined?latest.get(id):rows.find(x=>x.id===id&&x.rev===rev);
 return row?{...row,state:latest.get(id)?.rev===row.rev?'active':'superseded',hash:await sha256(canonicalJson(row.data))}:null;
}

export function facultyRevisions(id:string){
 return rows.filter(x=>x.id===id).map(x=>({rev:x.rev,state:latest.get(id)?.rev===x.rev?'active':'superseded',batch:x.batch,updatedAt:x.updatedAt}));
}

// These discovery labels are shared across schools. They never modify the profile or its revision fingerprint.
export const FACULTY_CLUSTERS=['optics-electronics','materials-physics','mechanical-energy','civil-architecture','computing-information','chemistry-environment','other'] as const;
export const FACULTY_EVIDENCE=['named-master-guidance','exact-linked-lab'] as const;
type FacultyCluster=typeof FACULTY_CLUSTERS[number];
type FacultyEvidence=typeof FACULTY_EVIDENCE[number];
const sourceClusters:Record<FacultyCluster,string[]>={
 'optics-electronics':['optical-energy','electrical-energy','electronics-integration','photonics','imaging-sensors','display-engineering','nanodevices','optical-diagnostics'],
 'materials-physics':['condensed-matter','functional-materials','ultrasonic-evaluation','atomic-layer-materials','plasma-materials','metallurgy','computational-materials','thin-film-processing',
  'ceramics','surface-materials','materials-microscopy','composite-materials','microscale-solid-mechanics','molecular-thermophysics','tribology-interfaces'],
 'mechanical-energy':['mechanical-engineering','solid-mechanics','nonlinear-mechanics','multiscale-transport','fluid-physics','energy-reaction-transport',
  'turbulent-transport','thermal-energy','mechanism-design','soft-robotics','structural-optimization'],
 'civil-architecture':['civil-engineering','architecture'],
 'computing-information':['system-control'],
 'chemistry-environment':[],
 other:[],
};
const groupBySource=new Map(FACULTY_CLUSTERS.flatMap(group=>[group,...sourceClusters[group]].map(key=>[key,group] as const)));

function academicDomain(value:string){
 try{
  const url=new URL(value);
  if(!/^https?:$/.test(url.protocol)||url.username||url.password)return null;
  return url.hostname.match(/(?:^|\.)([^.]+\.ac\.jp)$/)?.[1]??null;
 }catch{return null;}
}

export function facultyDiscovery(data:FacultyData){
 const evidence:FacultyEvidence[]=[];
 const domain=academicDomain(data.profileUrl);
 const declaredSchool=facultySchoolSite(data);
 const schoolDomain=(declaredSchool&&academicDomain(declaredSchool))||domain;
 const official=(url:string|undefined)=>!!url&&!!schoolDomain&&academicDomain(url)===schoolDomain&&data.skill.sources.some(s=>s.url===url);
 if(data.masterGuidance?.some(x=>x.program.trim()&&x.roleLabel.trim()&&/^\d{4}-\d{2}-\d{2}$/.test(x.observedOn)&&official(x.sourceUrl)))evidence.push('named-master-guidance');
 if(data.catalogLabId&&/^[\w-]{1,80}$/.test(data.catalogLabId)&&data.labName?.trim()&&official(data.labEvidenceUrl))evidence.push('exact-linked-lab');
 return {cluster:groupBySource.get(data.cluster)??'other',evidence};
}

const normalize=foldAcademicSearch;
const compact=(value:string)=>value.replace(/ /g,'');
const largeKana:Record<string,string>={'ゃ':'や','ゅ':'ゆ','ょ':'よ'};
const kanaAlias=(value:string)=>value.replace(/[ゃゅょ]/g,x=>largeKana[x]);
const latinAlias=(value:string)=>value.replace(/\b[a-z]+\b/g,word=>word.replace(/(?:ou|oo|oh(?=[^aeiou]|$))/g,'o').replace(/uu/g,'u'));
const variants=(value:string)=>[value,kanaAlias(value),latinAlias(value)];

function searchEntry(row:FacultyRow){
 const {name,kana,romaji,title,field,affiliations,cluster,labName,translations,masterGuidance,university,schoolCode}=row.data;
 const latin=normalize(romaji??'');
 const names=[normalize(name),normalize(kana??''),latin,latin.split(' ').reverse().join(' ')].filter(Boolean).flatMap(variants);
 const entry=normalize([title,field,translations?.ja?.field,translations?.en?.field,...affiliations,cluster,labName,university,schoolCode,row.id,
  ...(masterGuidance??[]).map(x=>x.program)].filter(Boolean).join(' '));
 const exactNames=new Set(names.map(compact));
 return {row,discovery:facultyDiscovery(row.data),exactNames,exactId:compact(normalize(row.id)),
  haystack:[entry,...names,...exactNames].join(' ')};
}

const index=newest.map(searchEntry);

function facetCounts(records:typeof index){
 const schools:Record<string,number>={};
 for(const {row:{data:{schoolCode}}} of records)schools[schoolCode]=(schools[schoolCode]??0)+1;
 return {count:records.length,schools};
}

const combinedIndex=(additional:readonly FacultyRow[])=>additional.length?[...index,...additional.filter(row=>!latest.has(row.id)).map(searchEntry)]:index;

export function facultySummary(additional:readonly FacultyRow[]=[]){
 const records=combinedIndex(additional);
 const schools=new Map<string,{code:string;name:string;count:number}>();
 for(const {row:{data}} of records){
  const previous=schools.get(data.schoolCode);
  schools.set(data.schoolCode,{code:data.schoolCode,name:previous?.name??data.university,count:(previous?.count??0)+1});
 }
 return {facultyCount:records.length,facultySchools:[...schools.values()].sort((a,b)=>a.name.localeCompare(b.name,'ja')),
  facultyFacets:{clusters:FACULTY_CLUSTERS.map(id=>({id,...facetCounts(records.filter(x=>x.discovery.cluster===id))})).filter(x=>x.count>0),
   evidence:Object.fromEntries(FACULTY_EVIDENCE.map(id=>[id,facetCounts(records.filter(x=>x.discovery.evidence.includes(id)))]))}};
}

export function facultySearch({q,school,cluster,facultyEvidence,limit,offset}:{q:string;school?:string;cluster?:FacultyCluster;facultyEvidence?:FacultyEvidence;limit:number;offset:number},additional:readonly FacultyRow[]=[]){
 const resolved=resolveUniversityQuery(q),topic=researchTopicQuery(resolved.remainder),query=normalize(topic.remainder);
 const partial=resolved.schoolCodes.length?[]:partialUniversityCodes(q);
 const terms=query.split(' ').filter(Boolean).slice(0,6).map(variants);
 const exact=variants(query).map(compact);
 const rank=(x:(typeof index)[number])=>exact.some(q=>q===x.exactId||x.exactNames.has(q))?0:1;
 const matches=combinedIndex(additional).filter(x=>(!school||school===x.row.data.schoolCode)&&
  (!resolved.schoolCodes.length||resolved.schoolCodes.includes(x.row.data.schoolCode))&&(!cluster||cluster===x.discovery.cluster)&&
  (!facultyEvidence||x.discovery.evidence.includes(facultyEvidence))&&
  (topic.groups.every(group=>group.forms.some(form=>variants(normalize(form)).some(word=>x.haystack.includes(word))))&&terms.every(forms=>forms.some(word=>x.haystack.includes(word)))||partial.includes(x.row.data.schoolCode)))
  .sort((a,b)=>rank(a)-rank(b)||a.row.id.localeCompare(b.row.id));
 return {searchMode:topic.mode,expandedTerms:topic.expandedTerms,kind:'jp_faculty',total:matches.length,offset,limit,items:matches.slice(offset,offset+limit).map(({row:{batch:_batch,...row},discovery})=>({...row,state:'active',discovery}))};
}
