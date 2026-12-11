import * as opsContracts from '../../lib/unified/operations.ts';
// Actual React event handlers with isolated hook/storage fixtures. No browser, network or production records.
import '../b34/ts-hooks.mjs';import assert from 'node:assert/strict';import ts from 'typescript';import vm from 'node:vm';import {readFileSync} from 'node:fs';
const recoveryLogic=await import('../../lib/unified/service-recovery.ts');
const contracts=await import('../../lib/unified/student-admissions.ts'),agentContracts=await import('../../lib/unified/student-agent.ts');
let checks=0;const plain=x=>JSON.parse(JSON.stringify(x)),eq=(a,b,m)=>{assert.deepEqual(plain(a),plain(b),m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;},flush=async()=>{for(let i=0;i<12;i++)await new Promise(setImmediate);};
const nodes=(n,p)=>n==null||typeof n!=='object'?[]:Array.isArray(n)?n.flatMap(x=>nodes(x,p)):[...(p(n)?[n]:[]),...nodes(n.props?.children,p)],text=n=>n==null||typeof n==='boolean'?'':Array.isArray(n)?n.map(text).join(''):typeof n==='object'?text(n.props?.children):String(n);
function host({storage=new Map(),scope='owner-a:real',caller=async()=>({}),responses={}}={}){let si=0,ri=0,ei=0,states=[],refs=[],effects=[],tree,currentProps;const calls=[],timers=new Map(),reloads=[],closed=[],components={},cache=new Map();const React={useId:()=> 'fixture-id-'+ri++,useState(v){const i=si++;if(!(i in states))states[i]=typeof v==='function'?v():v;return[states[i],x=>states[i]=typeof x==='function'?x(states[i]):x];},useRef(v){return refs[ri++]??={current:v};},useEffect(fn,deps){const i=ei++;if(!effects[i]||deps.some((d,j)=>!Object.is(d,effects[i].deps[j])))effects[i]={fn,deps,pending:true};}};const icon=()=>null,jsx=(type,props)=>({type,props}),localStorage={get length(){return storage.size;},key:i=>[...storage.keys()][i]??null,getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},window=new EventTarget();
 const historyEvents=[];window.addEventListener('poju:task-history-changed',e=>historyEvents.push(e.type));
 const load=f=>{if(cache.has(f))return cache.get(f);const module={exports:{}},src=readFileSync(new URL('../../'+f,import.meta.url),'utf8'),code=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText+(f==='components/unified/u-task-methods.tsx'?'\nexports.MethodPreview=MethodPreview;':'');vm.runInNewContext('(function(require,module,exports){'+code+'})',{window,Event,localStorage,Date,JSON,Error,confirm:()=>true,setInterval:fn=>{const id=timers.size+1;timers.set(id,fn);return id;},clearInterval:id=>timers.delete(id)})(name=>{
  if(name==='react')return React;if(name==='react/jsx-runtime')return{jsx,jsxs:jsx};if(name==='lucide-react')return new Proxy({},{get:()=>icon});if(name.endsWith('poju-i18n'))return{t:k=>k,tx:k=>k};if(name.endsWith('unified/student-admissions'))return contracts;if(name.endsWith('unified/student-agent'))return agentContracts;
  if(name.endsWith('u-api'))return{localDraftScope:(kind,id)=>scope+':'+kind+':'+id,newKey:()=> 'original-operation-0001',u:async(method,path,body,opts)=>{const call={method,path,body:plain(body??null),opts};calls.push(call);return caller(call);},useU:path=>({data:responses[path]??responses[path?.split('?')[0]]??(path==='/materials'?{materials:[]}:null),error:null,loading:false,reload:async()=>reloads.push(path)})};
  if(name.endsWith('workspace-delivery'))return {isWorkspaceStatusQuestion:()=>false};if(name.endsWith('u-artifact-delivery'))return{ArtifactProposals:()=>null,DeliveryPreview:()=>null,DeliveryReview:()=>null,WorkspaceFileDownload:()=>null};if(name.endsWith('u-artifact-store'))return load('components/unified/u-artifact-store.ts');if(name.endsWith('u-operation-journal'))return load('components/unified/u-operation-journal.ts');if(name.endsWith('unified/operations'))return opsContracts;if(name.endsWith('u-shelf-write'))return load('components/unified/u-shelf-write.ts');if(name.endsWith('u-navigation-guard'))return{registerNavigationGuard:()=>()=>{},canNavigateWithinWorkspace:()=>true};if(name.endsWith('u-add-reference'))return{workspaceSelectionKey:()=>scope+':workspace:selected-plan'};if(name.endsWith('unified/service-recovery'))return recoveryLogic;if(name.endsWith('u-service-recovery')){const page=load('components/unified/u-service-recovery.tsx');components.ServiceRecovery=page.ServiceRecovery;return page;}if(name.endsWith('u-kit'))return{ErrorBox:icon,Loading:icon,When:icon};if(name.endsWith('.css'))return{};
  for(const [suffix,n]of [['u-task-materials','TaskMaterials'],['u-task-methods','TaskMethods'],['u-workspace-context','WorkspaceContextPanel'],['u-professional-evidence','ProfessionalEvidence'],['u-agent-setup','BudgetQuickSetup'],['u-student-profile','StudentProfileForm'],['u-student-chat','StudentChat'],['u-guide','GuidePlan'],['u-shell','SettingsPage']])if(name.endsWith(suffix)){components[n]??=function Placeholder(){};return{[n]:components[n]};}throw Error(name);
 },module,module.exports);cache.set(f,module.exports);return module.exports;};let component;
 return{calls,storage,reloads,historyEvents,timers,components,closed,render(file,name,props){component=load(file)[name];currentProps=props;return this.rerender();},rerender(){si=ri=ei=0;tree=component(currentProps);for(const e of effects)if(e.pending){e.pending=false;e.fn();}return tree;},all:p=>nodes(tree,p),find:p=>nodes(tree,p)[0],button(label){return nodes(tree,n=>n.type==='button'&&text(n)===label)[0];},get text(){return text(tree);}};
}
const profileFile='components/unified/u-student-profile.tsx',chatFile='components/unified/u-student-chat.tsx',homeFile='components/products/workspace-admissions-home.tsx';
const saved={version:0,profile:contracts.emptyStudentProfile()};
{
 const h=host();let done=0;h.render(profileFile,'StudentProfileForm',{saved,onDone:async()=>done++,onFiles(){}});eq(h.calls,[],'opening does not save, call AI or fetch websites');ok(h.text.includes('不需要先决定学校'),'school is explicitly optional');eq(h.all(n=>n.type==='select').map(n=>n.props.value),['','',''],'no default goal, degree or field');ok(!h.find(n=>n.props?.required),'no compulsory profile fields');h.button('稍后完善，先进入工作台').props.onClick();await flush();eq(h.calls[0].body.profile.completed,true,'skip exits onboarding');eq(h.calls[0].body.profile.allowAI,false,'skip never grants profile access');eq(h.calls[0].body.profile.consideredSchool,'','skip does not invent a school');eq(done,1,'enters workspace after confirmed save');
}
{
 const h=host();h.render(profileFile,'StudentProfileForm',{saved,onDone:async()=>{},onFiles(){}});h.all(n=>n.type==='select')[0].props.onChange({target:{value:'master'}});h.rerender();h.button('继续填写').props.onClick();h.rerender();ok(h.text.includes('目前在读或已完成的教育阶段'),'current level is clearly labelled');h.all(n=>n.type==='select')[0].props.onChange({target:{value:'bachelor-student'}});h.rerender();h.button('继续填写').props.onClick();h.rerender();h.button('添加一项考试').props.onClick();h.rerender();eq(h.all(n=>n.type==='select').map(n=>n.props.value),['JLPT','not-taken',''],'adding a test does not assert a score');h.all(n=>n.type==='select')[1].props.onChange({target:{value:'scored'}});h.rerender();h.all(n=>n.type==='select')[2].props.onChange({target:{value:'N2'}});h.rerender();h.all(n=>n.type==='textarea')[1].props.onChange({target:{value:'有日语n2成绩和有留学经验'}});h.rerender();h.find(n=>n.type==='form').props.onSubmit({preventDefault(){}});await flush();eq(h.calls[0].body.profile.education,'bachelor-student','education never overwrites target');eq(h.calls[0].body.profile.target,'master','target retained across sections');eq(h.calls[0].body.profile.exams[0].score,'N2','level is selected, not forced long prose');eq(h.calls[0].body.profile.experience,'有日语n2成绩和有留学经验','short own experience preserved exactly');
}
{
 const storage=new Map(),props={saved,onDone:async()=>{},onFiles(){}};let h=host({storage,caller:async()=>{throw Object.assign(Error('lost'),{code:'NETWORK'});}});h.render(profileFile,'StudentProfileForm',props);h.button('稍后完善，先进入工作台').props.onClick();await flush();const original=h.calls[0];h=host({storage});h.render(profileFile,'StudentProfileForm',{...props,saved:{...saved,version:8}});ok(h.text.includes('上次保存结果尚未确认'),'pending save survives refresh');h.find(n=>n.type==='form').props.onSubmit({preventDefault(){}});await flush();eq(h.calls[0],original,'profile recovery retains original version, body and key');const other=host({storage,scope:'other-owner:real'});other.render(profileFile,'StudentProfileForm',props);ok(!other.text.includes('上次保存结果尚未确认'),'pending state cannot leak between accounts');
}
{
 let files=0;const h=host({caller:async()=>{throw Object.assign(Error('refused'),{code:'VALIDATION_FAILED'});}});h.render(profileFile,'StudentProfileForm',{saved,onDone:async()=>{},onFiles:()=>files++});h.button('保存并添加成绩单、履历或其他文件').props.onClick();await flush();eq(files,0,'failed save does not navigate away');
}
const chatProps={thread:'general',title:'Study planning',profileVersion:4,health:{configured:true,priced:true,budgeted:true},onBudget(){},onFiles(){}};
{
 const h=host({responses:{'/workspace/conversations/general':{messages:[]}}});h.render(chatFile,'StudentChat',chatProps);eq(h.calls,[],'opening conversation never sends a prompt');const area=h.find(n=>n.type==='textarea');ok(!area.props.minLength,'no arbitrary minimum text length');area.props.onChange({target:{value:'N2'}});h.rerender();ok(!h.button('发送').props.disabled,'short request is sendable');h.find(n=>n.type==='form').props.onSubmit({preventDefault(){}});await flush();eq(h.calls[0].body,{text:'N2',profileVersion:4},'only user question and displayed profile version sent');eq(h.calls[0].path,'/workspace/conversations/general','correct general thread');eq(h.reloads.filter(p=>p==='/workspace/conversations/general').length,1,'confirmed send refreshes persisted conversation');eq(h.historyEvents,['poju:task-history-changed'],'one acknowledged send notifies the history sidebar exactly once');ok(h.reloads.includes('/workspace/conversations/general/artifacts'),'opening also refreshes durable artifacts');
}
{
 const storage=new Map();let h=host({storage,caller:async()=>{throw Object.assign(Error('lost'),{code:'NETWORK'});}});h.render(chatFile,'StudentChat',chatProps);h.find(n=>n.type==='textarea').props.onChange({target:{value:'请根据我的成绩给我下一步'}});h.rerender();h.find(n=>n.type==='form').props.onSubmit({preventDefault(){}});await flush();const original=h.calls[0];h=host({storage});h.render(chatFile,'StudentChat',{...chatProps,profileVersion:20});ok(h.button('确认上次发送结果'),'unknown send can be confirmed');h.find(n=>n.type==='form').props.onSubmit({preventDefault(){}});await flush();eq(h.calls[0],original,'retry never creates a new paid request or rewrites its body');const fresh=host({storage});fresh.render(chatFile,'StudentChat',{...chatProps,thread:'different-school'});eq(fresh.find(n=>n.type==='textarea').props.value,'','another project cannot inherit a question');
}
{
 const path='/workspace/conversations/general',h=host({responses:{[path]:{messages:[{id:'queued-id',question:'N2',state:'queued'}]}}});h.render(chatFile,'StudentChat',chatProps);eq(h.timers.size,1,'queued conversation polls state');await [...h.timers.values()][0]();eq(h.calls,[],'polling does not submit another question');eq(h.reloads.filter(p=>p===path),[path],'poll reloads only this conversation');ok(h.reloads.every(p=>p===path||p===path+'/artifacts'),'only this thread and its durable results are refreshed');ok(h.button('停止'),'queued request can be stopped');h.button('停止').props.onClick();await flush();ok(h.calls[0].path.endsWith('/queued-id/cancel'),'stop uses actual cancellation route');
}
{
 const responses={'/workspace/profile':{version:2,profile:{...saved.profile,completed:true}},'/workspace':{tasks:[{id:'school-1',referenceTitle:'University A',state:'active'}]},'/health':{model:chatProps.health}};const h=host({responses});h.render(homeFile,'WorkspaceHome',{go(){}});ok(h.find(n=>n.type===h.components.StudentChat),'continuous conversation is the primary view');ok(!h.find(n=>n.type===h.components.GuidePlan),'legacy form is not forced into conversation');eq(h.find(n=>n.type===h.components.StudentChat).props.thread,'general','no school is required to start');h.button('University A申请与准备').props.onClick();h.rerender();eq(h.find(n=>n.type===h.components.StudentChat).props.thread,'school-1','choosing a target switches chat context');h.button('申请准备').props.onClick();h.rerender();eq(h.find(n=>n.type===h.components.GuidePlan).props.id,'school-1','existing real guidance remains available in the same workspace');h.button('对话').props.onClick();h.rerender();eq(h.find(n=>n.type===h.components.StudentChat).props.thread,'school-1','returning keeps selected school');
}
{
 const path='/workspace/conversations/general',h=host({responses:{[path]:{messages:[{id:'a',question:'合成任务',state:'ready',agent:{phase:'done',receipts:[{tool:'read_official_page',status:'completed'}]},deliverables:[{kind:'email',title:'合成草稿',body:'合成正文'}],answer:{explanation:'已整理',citations:[]}}]}}});
 h.render(chatFile,'StudentChat',chatProps);ok(h.text.includes('升学 Agent'),'agent is named explicitly');ok(h.text.includes('查看执行过程'),'actual activity can be inspected');ok(h.text.includes('查阅官方原文'),'activity identifies the executed tool');ok(h.text.includes('工具已完成'),'activity follows the persisted result');ok(h.text.includes('合成正文'),'persisted deliverable is actually displayed');ok(h.text.includes('草稿尚未发送或提交。'),'draft is not presented as external completion');eq(h.calls,[],'viewing activity never reexecutes a tool');
}
{
 for(const canManageAI of [false,true]){
  let usageVisits=0;
  const h=host();
  h.render(chatFile,'StudentChat',{...chatProps,health:{configured:true,priced:true,budgeted:false,canManageAI},setup:'OPERATOR-SETUP-CONTROL',onBudget:()=>{usageVisits++;}});
  ok(h.button('发送').props.disabled,'unconfigured spending is still blocked');
  eq(h.text.includes('OPERATOR-SETUP-CONTROL'),canManageAI,'only the administrator receives the configuration controls');
  const recovery=h.find(n=>n.type===h.components.ServiceRecovery);
  h.render('components/unified/u-service-recovery.tsx','ServiceRecovery',recovery.props);
  ok(h.text.includes('服务尚未配置模型价格或费用上限。'),'cost setup is distinguished from a missing key');
  h.button('查看原因与可用额度').props.onClick();eq(usageVisits,1,'both roles can check usage and allowance');
  eq(h.calls,[],'opening usage does not send a task or change cost settings');
 }

}
// A recommendation and its preview are reads. An explicit choice is the only write.
{
 const file='components/unified/u-task-methods.tsx',path='/workspace/conversations/project/methods';
 const suggested={kind:'guide',id:'check',revision:'17:zh:123',versionLabel:'v17',title:'Compare sources',description:'Compare two sources',matched:true,reason:'Compare two sources'};
 const own={kind:'owned',id:'private',revision:'1.1.0:456',versionLabel:'1.1.0',title:'My fixed method',description:'My authored description',matched:false,reason:''};
 const other={...own,id:'unrelated',title:'School admission'};
 const methods={version:3,selected:null,options:[suggested,own,other]},responses={[path]:methods},storage=new Map();
 const pending=[],changes=[],locks=[];
 const caller=async c=>{
  pending.push(c);
  if(pending.length===1)throw Object.assign(Error('lost acknowledgement'),{code:'NETWORK',status:0});
  return {version:++methods.version};
 };
 const controls={thread:'project',visible:true,contextRevision:0,onClose(){},onChanged:()=>changes.push('confirmed'),onBlockedChange:value=>locks.push(value)};
 const h=host({responses,caller,storage});
 h.render(file,'TaskMethods',controls);
 ok(h.text.includes('推荐 · Compare sources'),'criterion match is marked as a recommendation');
 eq(h.text.split(suggested.reason).length-1,1,'matching description is shown once');
 ok(h.text.includes('与任务目标相关的方法说明'),'the surviving passage still explains why the method matches');
 ok(!h.text.includes(own.title)&&!h.text.includes(other.title),'unrelated methods are not listed by default');
 h.button('查看全部方法').props.onClick();h.rerender();
 ok(h.text.includes(own.title)&&h.text.includes(other.title),'the full list is accessible on demand');
 eq(h.calls,[],'opening the task method view cannot adopt a method');
 h.find(n=>n.type==='select').props.onChange({currentTarget:{value:JSON.stringify([own.kind,own.id,own.revision])}});
 h.rerender();ok(h.text.includes(own.description));ok(!h.text.includes(suggested.reason));
 h.button('收起').props.onClick();h.rerender();
 ok(h.text.includes(own.title)&&!h.text.includes(other.title),'collapsing preserves the manually chosen method only');
 const preview=h.find(n=>n.type?.name==='MethodPreview');
 eq(preview.props.method.id,own.id);eq(h.calls,[],'choosing a preview in the selector is read only');
 const previewPath=path+'/owned/private?revision='+encodeURIComponent(own.revision);
 const version={...own,steps:['Step from the permitted revision'],criteria:['Check the revision'],cautions:['Only this scope']};
 const detail=host({responses:{[previewPath]:{method:version}}});
 detail.render(file,'MethodPreview',preview.props);ok(!detail.text.includes(version.steps[0]));
 detail.button('查看方法步骤').props.onClick();detail.rerender();
 for(const value of [...version.steps,...version.criteria,...version.cautions])ok(detail.text.includes(value));
 eq(detail.calls,[],'a preview does not grant method use');
 h.button('确认采用此方法').props.onClick();await flush();h.rerender();
 eq(h.calls[0].body,{action:'select',version:3,method:{kind:'owned',id:'private',revision:own.revision}});
 ok(h.button('确认上次保存结果'));ok(h.button('确认采用此方法').props.disabled);
 eq(changes,[],'an unknown outcome is not shown as adopted');
 const reopened=host({responses,caller,storage});reopened.render(file,'TaskMethods',controls);
 eq(reopened.calls,[],'reopening does not retry a method grant');
 reopened.button('确认上次保存结果').props.onClick();await flush();reopened.rerender();
 eq(pending[0],pending[1],'explicit recovery carries the original operation and exact revision');
 eq(changes,['confirmed']);
 methods.selected={...own,available:true};
 reopened.rerender();ok(reopened.button('从任务中移除'));
 ok(!reopened.all(n=>n.type==='option').some(n=>text(n).includes(own.title)),'current grant is excluded from alternatives');
 methods.selected={...own,title:'',available:false};
 reopened.rerender();ok(reopened.text.includes('该版本已不可用。'));ok(!reopened.text.includes(own.title));
 reopened.button('从任务中移除').props.onClick();await flush();reopened.rerender();
 eq(reopened.calls.at(-1).body,{action:'remove',version:4});
 const noMatch=host({responses:{[path]:{version:1,selected:null,options:[own,other]}}});
 noMatch.render(file,'TaskMethods',controls);
 ok(noMatch.text.includes(own.title)&&noMatch.text.includes(other.title));
 ok(!noMatch.button('查看全部方法')&&!noMatch.text.includes('推荐 · '),'no matches shows all methods without recommendation claims');
 const matchedCurrent=host({responses:{[path]:{version:2,selected:{...suggested,available:true},options:methods.options}}});
 matchedCurrent.render(file,'TaskMethods',controls);
 ok(matchedCurrent.text.includes(suggested.title)&&!matchedCurrent.text.includes(other.title));
 ok(matchedCurrent.button('查看全部方法'),'the sole matching method can be the one already adopted');
}
console.log('student workspace UI:',checks,'checks passed');
