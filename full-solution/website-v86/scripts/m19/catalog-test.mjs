// Full official Hokkaido programme choices and their real application/research handoff.
// The API host and accounts are synthetic; no external fetch or paid model call is made.
import assert from 'node:assert/strict';
import {createUnifiedHost} from '../b34/unified-host.mjs';
const h=await createUnifiedHost({owner:'catalog-student'});
const {applicationProgramOptions,applicationProgramOption}=await import('../../lib/unified/japan-application-guide.ts');
const {HOKKAIDO_APPLICATION_CATALOG:C,applicationDegreeRoute,hokkaidoProgramOption}=await import('../../lib/unified/hokkaido-application-programs.ts');
const {get,commit}=await import('../../lib/server/unified/db.ts');
const {KIND}=await import('../../lib/unified/domain.ts');
const {prepareApplicationResearch,APPLICATION_RESEARCH_KIND}=await import('../../lib/server/unified/japan-application-research.ts');
const ctx={db:h.db,owner:'catalog-student',account:'catalog-student',demo:false,lang:'zh',env:h.state.env,requestId:'catalog-test'};
let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
const code='F101110100010';
const expected=['humanities','education','media-tourism','law','law-school','economics','accounting','public-policy','science','engineering','information','agriculture','veterinary','fisheries','global-food','environmental','life-science','chemistry','biomedical','medicine','dental','health-sciences','infectious-diseases'];
eq(C.programs.map(p=>p.id),expected,'all 23 real academic/professional routes are independently listed');
eq(new Set(C.programs.map(p=>p.groupId)).size,21,'23 routes correspond to all 21 official university groups');
eq([C.pathCount,C.officialGroupCount],[23,21],'catalogue provenance counts are explicit');
eq(C.checkedOn,'2026-11-18','source review date supplied');
eq(C.admissionsSource,'https://futuregrad.oia.hokudai.ac.jp/admissions/admissions-info/','official university admissions index retained');
for(const lang of ['zh','ja','en']){
 const options=applicationProgramOptions(code,lang);
 eq(options.length,24,lang+' offers every real route plus undecided');
 eq(new Set(options.map(o=>o.id)).size,24,lang+' option IDs unique');
 eq(options.at(-1).id,'unsure',lang+' keeps the undecided choice');
 ok(!options.some(o=>o.id==='other'),lang+' does not hide departments behind generic Other');
 for(const p of C.programs){const option=options.find(o=>o.id===p.id);eq(option.label,p.labels[lang],p.id+' '+lang+' label');ok(option.description?.length>10,p.id+' '+lang+' explains course scope');eq(option.sourceUrl,p.sourceUrl,p.id+' '+lang+' has official provenance');eq(option.courseScope,p.degreeScope,p.id+' '+lang+' preserves verified school-level degree scope');ok(new URL(option.url).hostname.endsWith('.hokudai.ac.jp'),p.id+' '+lang+' points to this university');}
}
eq(applicationProgramOptions('another-school','zh').map(o=>o.id),['school'],'other universities retain their existing behavior');
for(const [id,url]of [['science','https://www2.sci.hokudai.ac.jp/gs/admission-guideline'],['engineering','https://www.eng.hokudai.ac.jp/graduate/examinfo/'],['chemistry','https://www.cse.hokudai.ac.jp/admission/']])eq(applicationProgramOption(code,id,'zh').url,url,id+' keeps its previous stable ID and URL');
for(const id of ['law-school','accounting','public-policy']){eq(hokkaidoProgramOption(id,'en').courseScope,['professional'],id+' professional course is not mislabeled regular master');ok(hokkaidoProgramOption(id,'zh').description.includes('专业学位'),id+' professional scope is visible');}
for(const id of ['dental','veterinary','infectious-diseases']){eq(hokkaidoProgramOption(id,'en').courseScope,['doctor'],id+' doctoral-only scope verified');ok(hokkaidoProgramOption(id,'zh').description.includes('博士课程'),id+' remains visible with its doctoral scope');}
ok(hokkaidoProgramOption('medicine','zh').description.includes('医学专攻为博士'),'medicine division limitation is explicit');
ok(hokkaidoProgramOption('life-science','zh').description.includes('临床药学专攻为博士'),'clinical pharmacy limitation is explicit');
for(const value of ['硕士','碩士','修士',"Master's"])eq(applicationDegreeRoute(value),'master',value+' canonical choice resolves to master');
eq(applicationProgramOptions(code,'zh','博士').find(o=>o.id==='health-sciences').url,'https://www.hs.hokudai.ac.jp/admission/doctoral-application-guideline','visible doctoral option uses the same real URL as research');
eq(applicationDegreeRoute('博士前期課程'),'master','doctoral-front term means master');
eq(applicationDegreeRoute('博士後期課程'),'doctor','doctoral-latter term means doctorate');
eq(applicationDegreeRoute('法務博士（専門職）'),'professional','professional law degree is not a research doctorate');
eq(applicationDegreeRoute('会計修士（専門職）'),'professional','professional accounting degree is not a regular master');
eq(applicationProgramOption(code,'health-sciences','zh','博士').url,'https://www.hs.hokudai.ac.jp/admission/doctoral-application-guideline','doctorate selects the actual health-sciences doctoral route');
eq(applicationProgramOption(code,'health-sciences','zh','修士').url,'https://www.hs.hokudai.ac.jp/admission/master-application-guideline','master retains the health-sciences master route');
eq(applicationProgramOption(code,'other','zh').url,C.admissionsSource,'saved legacy Other resolves to its original official directory');
eq(applicationProgramOption(code,'invented','en'),null,'invented programmes are rejected');
const batch=(await h.ok('POST','/ref/imports',{label:'Catalog fixture'})).batch;
await h.ok('POST',`/ref/imports/${batch.id}/schools`,{schools:[{id:code,name:'北海道大学',prefectureCode:'01',prefecture:'北海道',ownership:'national'}],sites:{[code]:{url:'https://www.hokudai.ac.jp/',sourceUrl:null}},legacy:{}});
await h.ok('POST',`/ref/imports/${batch.id}/finish`,{});
let n=0;async function start(degree='修士'){n++;return h.ok('POST','/japan/start',{refs:[{kind:'jp_school',id:code}],intent:'application',own:{targetYear:'2030年7月',degree,direction:'历史与社会',category:'留学生特别选拔'}},{idem:'catalog-start-'+n.toString().padStart(4,'0')});}
const begun=await start(),id=begun.plan.id,endpoint=`/guidance/${id}/japan/application-guide`;
let view=await h.ok('GET',endpoint);
eq(view.question.options.length,24,'actual guide API supplies all routes');
view=await h.ok('POST',endpoint+'/answers',{baseVersion:view.version,questionKey:'program',optionId:'humanities'},{idem:'catalog-humanities-001'});
eq(view.research.url,'https://www.let.hokudai.ac.jp/admission/application-graduate','humanities answer queues the actual humanities admissions URL');
eq(view.sourceDetails.sources[0].url,view.research.url,'the selected humanities source appears first instead of an unrelated IST link');
eq(view.sourceDetails.sources[0].programId,'humanities','source details identify the chosen programme');
ok(view.sourceDetails.sources[0].selectedProgram,'selected source provenance is explicit');
ok(view.checklist.every(row=>row.status==='pending'),'catalogue completion does not invent 2030 requirements');
const health=await start('博士');let hv=await h.ok('GET',`/guidance/${health.plan.id}/japan/application-guide`);eq(hv.question.options.find(o=>o.id==='health-sciences').url,'https://www.hs.hokudai.ac.jp/admission/doctoral-application-guideline','actual doctorate question links the doctorate admissions page');hv=await h.ok('POST',`/guidance/${health.plan.id}/japan/application-guide/answers`,{baseVersion:hv.version,questionKey:'program',optionId:'health-sciences'},{idem:'catalog-health-001'});
eq(hv.research.url,'https://www.hs.hokudai.ac.jp/admission/doctoral-application-guideline','actual research API follows the selected doctoral route');
// A previously selected Other is clarified through the new choices, without erasing the learner profile or history.
const legacy=await start();let lp=await get(ctx,KIND.plan,legacy.plan.id);const stamp=new Date().toISOString();const oldState={release:1,programId:'other',goalId:'labs',answers:{program:{optionId:'other',at:stamp}},actions:{'ag-profile-current-study':{outcome:'done',value:'bachelor-graduate',at:stamp}},history:[{kind:'answer',key:'program',value:'other',at:stamp}],startedAt:stamp,updatedAt:stamp};
await commit(ctx,{change:[{rec:lp,data:{...lp.data,japan:{...lp.data.japan,applicationGuide:oldState}}}]});lp=await get(ctx,KIND.plan,lp.id);
const oldResearch=await prepareApplicationResearch(ctx,lp,'other');await commit(ctx,{create:oldResearch.create,change:oldResearch.change,extra:oldResearch.extra});
let lv=await h.ok('GET',`/guidance/${lp.id}/japan/application-guide`);
eq(lv.question.key,'program','legacy broad choice asks for an explicit real programme without a silent reset');
eq(lv.learnerProfile.program.id,'other','legacy programme identity remains available while clarification is pending');
lv=await h.ok('POST',`/guidance/${lp.id}/japan/application-guide/answers`,{baseVersion:lv.version,questionKey:'program',optionId:'humanities'},{idem:'catalog-legacy-upgrade-001'});
eq(lv.learnerProfile.program.id,'humanities','explicit choice updates the programme');
eq(lv.learnerProfile.goal.id,'labs','existing goal preserved');
eq(lv.currentAction.key,'research-direction','humanities continues into its real direction action');
ok(!lv.currentAction.options.some(o=>['materials','physics','chemistry'].includes(o.id)),'humanities is not forced into STEM-only options');
ok(lv.currentAction.options.find(o=>o.id==='existing-direction')?.label.includes('历史与社会'),'previous actual research area is carried without asking the user to retype it');
for(const selected of ['law','economics']){
 const task=await start();let p=await get(ctx,KIND.plan,task.plan.id);const state={...oldState,programId:selected,history:[{kind:'answer',key:'program',value:selected,at:stamp}]};await commit(ctx,{change:[{rec:p,data:{...p.data,japan:{...p.data.japan,applicationGuide:state}}}]});
 const following=await h.ok('GET',`/guidance/${p.id}/japan/application-guide`);
 eq(following.currentAction.key,'research-direction',selected+' continues to a relevant direction step');
 ok(!following.currentAction.options.some(o=>['materials','physics','chemistry'].includes(o.id)),selected+' has no STEM-only forced options');
 eq(following.currentAction.options.map(o=>o.id),['existing-direction','compare-related','explore-program','unsure'],selected+' can carry, compare or explore real research direction');
}

ok(lv.learnerProfile.personalAnswers.some(a=>a.optionId==='bachelor-graduate'),'existing current-education profile preserved');
const current=await get(ctx,KIND.plan,lp.id);ok(current.data.japan.applicationGuide.history.some(x=>x.value==='other'),'old answer remains in history');
const existingState=current.data.japan.applicationGuide;await commit(ctx,{change:[{rec:current,data:{...current.data,japan:{...current.data.japan,applicationGuide:{...existingState,actions:{...existingState.actions,'ag-profile-research-direction':{outcome:'done',value:'physics',at:stamp}}}}}}]});
const legacyDirection=await h.ok('GET',`/guidance/${current.id}/japan/application-guide`);
eq(legacyDirection.learnerProfile.personalAnswers.find(a=>a.key==='research-direction').valueLabel,'物理学','stored legacy direction is retained with a readable label');

ok(await get(ctx,APPLICATION_RESEARCH_KIND,oldResearch.recordId),'old official-directory research record retained');
eq(current.data.japan.degree,'修士','professional/doctoral visibility never rewrites intended degree');
console.log(JSON.stringify({passed:true,checks,realNetworkRequests:0,realModelCalls:0,productionWrites:0}));
