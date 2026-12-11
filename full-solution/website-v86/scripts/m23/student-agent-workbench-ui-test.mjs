import * as opsContracts from '../../lib/unified/operations.ts';
// Actual React event handlers with isolated hook/storage fixtures. No browser, network or production records.
import '../b34/ts-hooks.mjs';import assert from 'node:assert/strict';import ts from 'typescript';import vm from 'node:vm';import {readFileSync} from 'node:fs';
const contracts=await import('../../lib/unified/student-admissions.ts'),agentContracts=await import('../../lib/unified/student-agent.ts'),deliveryContracts=await import('../../lib/unified/workspace-delivery.ts');
let checks=0;const plain=x=>JSON.parse(JSON.stringify(x)),eq=(a,b,m)=>{assert.deepEqual(plain(a),plain(b),m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;},flush=async()=>{for(let i=0;i<12;i++)await new Promise(setImmediate);};
const nodes=(n,p)=>n==null||typeof n!=='object'?[]:Array.isArray(n)?n.flatMap(x=>nodes(x,p)):[...(p(n)?[n]:[]),...nodes(n.props?.children,p)],text=n=>n==null||typeof n==='boolean'?'':Array.isArray(n)?n.map(text).join(''):typeof n==='object'?text(n.props?.children):String(n);
function host({storage=new Map(),scope='owner-a:real',caller=async()=>({}),responses={},storageFailure=false}={}){let si=0,ri=0,ei=0,states=[],refs=[],effects=[],tree,currentProps;const copies=[],downloads=[],urls=new Map();const calls=[],timers=new Map(),reloads=[],closed=[],components={},cache=new Map();const React={useState(v){const i=si++;if(!(i in states))states[i]=typeof v==='function'?v():v;return[states[i],x=>states[i]=typeof x==='function'?x(states[i]):x];},useRef(v){return refs[ri++]??={current:v};},useEffect(fn,deps){const i=ei++;if(!effects[i]||deps.some((d,j)=>!Object.is(d,effects[i].deps[j])))effects[i]={fn,deps,pending:true};}};const icon=()=>null,jsx=(type,props)=>({type,props}),localStorage={get length(){return storage.size;},key:i=>[...storage.keys()][i]??null,getItem:k=>storage.get(k)??null,setItem:(k,v)=>{if(storageFailure)throw Error('storage full');storage.set(k,v);},removeItem:k=>storage.delete(k)},window={addEventListener(){},removeEventListener(){}};
 const navigator={clipboard:{writeText:async text=>copies.push(text)}},document={createElement:()=>({click(){downloads.push({name:this.download,blob:urls.get(this.href)});}}),getElementById:()=>({focus(){}})},FakeURL=class extends URL{static createObjectURL(blob){const id='blob:fixture-'+urls.size;urls.set(id,blob);return id;}static revokeObjectURL(id){urls.delete(id);}};
 const load=f=>{if(cache.has(f))return cache.get(f);const module={exports:{}},src=readFileSync(new URL('../../'+f,import.meta.url),'utf8'),code=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText;vm.runInNewContext('(function(require,module,exports){'+code+'})',{window,localStorage,Date,JSON,Error,navigator,document,Blob,URL:FakeURL,setTimeout,confirm:()=>true,setInterval:fn=>{const id=timers.size+1;timers.set(id,fn);return id;},clearInterval:id=>timers.delete(id)})(name=>{
  if(name==='react')return React;if(name==='react/jsx-runtime')return{jsx,jsxs:jsx};if(name==='lucide-react')return new Proxy({},{get:()=>icon});if(name.endsWith('poju-i18n'))return{t:k=>k,tx:k=>k};if(name.endsWith('unified/student-admissions'))return contracts;if(name.endsWith('unified/student-agent'))return agentContracts;
  if(name.endsWith('u-api'))return{localDraftScope:(kind,id)=>scope+':'+kind+':'+id,newKey:()=> 'original-operation-0001',u:async(method,path,body,opts)=>{const call={method,path,body:plain(body??null),opts};calls.push(call);return caller(call);},useU:path=>({data:responses[path]??responses[path?.split('?')[0]]??(path==='/materials'?{materials:[]}:null),error:null,loading:false,reload:async()=>reloads.push(path)})};
  if(name.endsWith('workspace-delivery'))return deliveryContracts;if(name.endsWith('u-artifact-delivery'))return{ArtifactProposals:()=>null,DeliveryPreview:()=>null,DeliveryReview:()=>null,WorkspaceFileDownload:()=>null};if(name.endsWith('u-artifact-store'))return load('components/unified/u-artifact-store.ts');if(name.endsWith('u-operation-journal'))return load('components/unified/u-operation-journal.ts');if(name.endsWith('unified/operations'))return opsContracts;if(name.endsWith('u-shelf-write'))return load('components/unified/u-shelf-write.ts');
  if(name.endsWith('u-navigation-guard'))return{registerNavigationGuard:()=>()=>{},canNavigateWithinWorkspace:()=>true};if(name.endsWith('u-add-reference'))return{workspaceSelectionKey:()=>scope+':workspace:selected-plan'};if(name.endsWith('u-service-recovery'))return{ServiceRecovery:()=>null};if(name.endsWith('u-kit'))return{ErrorBox:icon,Loading:icon,When:icon};if(name.endsWith('.css'))return{};
  for(const [suffix,n]of [['u-agent-setup','BudgetQuickSetup'],['u-student-profile','StudentProfileForm'],['u-student-chat','StudentChat'],['u-guide','GuidePlan'],['u-shell','SettingsPage']])if(name.endsWith(suffix)){components[n]??=function Placeholder(){};return{[n]:components[n]};}throw Error(name);
 },module,module.exports);cache.set(f,module.exports);return module.exports;};let component;
 return{calls,copies,downloads,storage,reloads,timers,components,closed,render(file,name,props){component=load(file)[name];currentProps=props;return this.rerender();},rerender(){si=ri=ei=0;tree=component(currentProps);for(const e of effects)if(e.pending){e.pending=false;e.fn();}return tree;},all:p=>nodes(tree,p),find:p=>nodes(tree,p)[0],button(label){return nodes(tree,n=>n.type==='button'&&text(n)===label)[0];},get text(){return text(tree);}};
}

const file='components/unified/u-student-chat.tsx',path='/workspace/conversations/general';
const props={thread:'general',title:'Study planning',profileVersion:1,health:{configured:true,priced:true,budgeted:true},onBudget(){},onFiles(){}};
const draft={kind:'email',title:'导师/邮件',body:'先生へ\nOriginal draft <script>text</script>'};
const turn={id:'message-a',state:'ready',question:'Prepare an email',askedAt:'2026-11-19',deliverables:[draft],agent:{phase:'done',receipts:[{tool:'read_reference',status:'completed',detail:'University A · v1',at:'2026-11-19'}]},sources:[{id:'s1',title:'Official source',url:'https://example.edu/graduate',fetchedAt:'2026-11-19',partial:true}],answer:{explanation:'Prepared from the source.',citations:[]}};
{
 const storage=new Map(),responses={[path]:{messages:[turn]}},h=host({storage,responses});h.render(file,'StudentChat',props);
 eq(h.calls,[],'opening the workbench does not execute a model or tool');
 ok(h.text.includes('成果工作区'),'results have a dedicated workspace');
 eq(h.find(n=>n.props?.id==='sa-result-body').props.value,draft.body,'full actual generated body appears in the editor');
 h.find(n=>n.props?.id==='sa-result-body').props.onChange({target:{value:'先生へ\nReviewed by the student.'}});h.rerender();
 ok(h.text.includes('修改已保存在此浏览器'),'local edit has an explicit local save state');
 eq(h.calls,[],'manual editing does not submit work or call the model');
 h.button('复制正文').props.onClick();await flush();eq(h.copies,['先生へ\nReviewed by the student.'],'copy uses the current reviewed text');
 h.button('下载草稿').props.onClick();await flush();eq(h.downloads[0].name,'导师_邮件.txt','download sanitizes the filename and gives email a text extension');
 eq(await h.downloads[0].blob.text(),'先生へ\nReviewed by the student.','download contains the reviewed body');
 h.find(n=>n.props?.id==='sa-question').props.onChange({target:{value:'My unsent requirements'}});h.rerender();h.button('继续修改').props.onClick();h.rerender();ok(h.find(n=>n.props?.id==='sa-question').props.value.startsWith('My unsent requirements'),'continuing a result preserves unsent input');eq(h.find(n=>n.props?.id==='sa-question').props.value,'My unsent requirements','unsaved text is not silently submitted as an AI revision baseline');eq(h.calls,[],'continue editing prepares a request without submitting it');
 const refreshed=host({storage,responses});refreshed.render(file,'StudentChat',props);eq(refreshed.find(n=>n.props?.id==='sa-result-body').props.value,'先生へ\nReviewed by the student.','local edits survive a page refresh');
 refreshed.button('恢复原始草稿').props.onClick();refreshed.rerender();eq(refreshed.find(n=>n.props?.id==='sa-result-body').props.value,draft.body,'restore uses the actual immutable generated draft');
 const other=host({storage,scope:'other-owner:real',responses});other.render(file,'StudentChat',props);eq(other.find(n=>n.props?.id==='sa-result-body').props.value,draft.body,'local edits cannot cross account scopes');
 h.all(n=>n.props?.role==='tab').find(n=>text(n)==='执行').props.onClick();h.rerender();ok(h.text.includes('读取候选资料')&&h.text.includes('University A · v1'),'activity uses the persisted real tool and detail');
 h.all(n=>n.props?.role==='tab').find(n=>text(n)==='来源').props.onClick();h.rerender();ok(h.text.includes('已读取部分原文'),'partial source reads stay explicit');ok(h.find(n=>n.type==='a'&&n.props.href==='https://example.edu/graduate'),'source links use actual recorded URLs');
 responses[path]={messages:[]};h.rerender();responses[path]={messages:[turn]};h.rerender();h.all(n=>n.props?.role==='tab').find(n=>text(n)==='成果').props.onClick();h.rerender();eq(h.find(n=>n.props?.id==='sa-result-body').props.value,'先生へ\nReviewed by the student.','an artifact leaving the recent-message window does not erase its manual edit');h.all(n=>n.props?.role==='tab').find(n=>text(n)==='来源').props.onClick();h.rerender();responses[path]={messages:[{...turn,answer:null,agent:null,deliverables:[],sources:[]}]};h.rerender();ok(!h.find(n=>n.props?.id==='sa-result-body'),'withdrawn source-derived artifacts are removed from the editor');
 h.all(n=>n.props?.role==='tab').find(n=>text(n)==='成果').props.onClick();h.rerender();ok(!h.text.includes('Reviewed by the student.'),'local edits do not expose artifacts hidden by the server');
}
{
 const h=host({responses:{[path]:{messages:[]}}});h.render(file,'StudentChat',{...props,health:{configured:true,priced:true,budgeted:false,canManageAI:true},setup:'INLINE_BUDGET_SETUP'});ok(h.text.includes('INLINE_BUDGET_SETUP'),'owner can choose a budget inside the active task');
 h.find(n=>n.props?.id==='sa-question').props.onChange({target:{value:'Keep my unsent task'}});h.rerender();h.find(n=>n.type==='form').props.onSubmit({preventDefault(){}});await flush();eq(h.calls,[],'unconfigured spending is blocked in the submit handler as well as the button');eq(h.find(n=>n.props?.id==='sa-question').props.value,'Keep my unsent task','blocked setup preserves the written task');
 const student=host();student.render(file,'StudentChat',{...props,health:{configured:true,priced:true,budgeted:false,canManageAI:false},setup:'PRIVATE_ADMIN_SETUP'});ok(!student.text.includes('PRIVATE_ADMIN_SETUP'),'ordinary students cannot see billing controls');
}
{
 const h=host({storageFailure:true,responses:{[path]:{messages:[turn]}}});h.render(file,'StudentChat',props);h.find(n=>n.props?.id==='sa-result-body').props.onChange({target:{value:'Unsaved text'}});h.rerender();ok(h.text.includes('有修改未保存'),'storage failure is never reported as saved');
 eq(h.find(n=>n.props?.id==='sa-result-body').props.value,'Unsaved text','storage failure keeps the edit available to copy or download');
}
{
 const h=host({responses:{[path]:{messages:[{...turn,sources:[{id:'unsafe',title:'Unsafe',url:'javascript:alert(1)'}]}]}}});h.render(file,'StudentChat',props);h.all(n=>n.props?.role==='tab').find(n=>text(n)==='来源').props.onClick();h.rerender();ok(!h.find(n=>n.type==='a'&&n.props.href?.startsWith('javascript:')),'the new source panel refuses non-HTTPS links');
}

// Durable account saves: actual component and mutation hook, independent client responses.
const accountArtifact={key:'message-a:0',id:'wa-message-a-0',messageId:'message-a',index:0,originHash:'a'.repeat(64),version:1,kind:'email',title:draft.title,body:'Account version one',originalTitle:draft.title,originalBody:draft.body,savedAt:'2026-11-19T10:00:00Z'};
{
 let server={...accountArtifact},release;const responses={[path]:{messages:[turn]},[path+'/artifacts']:{items:[server],nextOffset:null}},historyPath=path+'/message-a/artifacts/0/revisions';responses[historyPath]={items:[{revision:1,body:server.body,reason:'manual',savedAt:server.savedAt},{revision:0,body:draft.body,reason:'agent'}],nextOffset:null};
 const caller=async c=>{if(c.method==='POST'){await new Promise(r=>release=r);server={...server,body:c.body.body,version:2};return{messageId:'message-a',index:0,version:2};}return server;};
 const storage=new Map(),h=host({storage,responses,caller});h.render(file,'StudentChat',props);eq(h.find(n=>n.props?.id==='sa-result-body').props.value,'Account version one','server current body is preferred to original generation');
 h.find(n=>n.props?.id==='sa-result-body').props.onChange({target:{value:'Saved snapshot'}});h.rerender();h.button('保存到账户').props.onClick();h.rerender();
 h.find(n=>n.props?.id==='sa-result-body').props.onChange({target:{value:'New typing during save'}});h.rerender();release();await flush();h.rerender();
 eq(h.find(n=>n.props?.id==='sa-result-body').props.value,'New typing during save','acknowledgement cannot erase text typed during save');ok(h.text.includes('仍有新修改待保存'),'newer local typing is not reported as fully saved');eq(server.body,'Saved snapshot','server receives frozen submitted snapshot');
 const other=host({responses:{[path]:{messages:[turn]},[path+'/artifacts']:{items:[server],nextOffset:null}}});other.render(file,'StudentChat',props);eq(other.find(n=>n.props?.id==='sa-result-body').props.value,'Saved snapshot','another client reads account-saved version with empty browser storage');
 other.button('版本历史').props.onClick();other.rerender();
 eq(other.find(n=>n.props?.id==='sa-result-body').props.value,'Saved snapshot','opening history does not change current work');
}
{
 const storage=new Map(),responses={[path]:{messages:[turn]},[path+'/artifacts']:{items:[{...accountArtifact}],nextOffset:null}};
 const h=host({storage,responses,caller:async()=>{responses[path+'/artifacts']={items:[{...accountArtifact,version:3,body:'Other device newer text'}],nextOffset:null};throw Object.assign(Error('conflict'),{code:'VERSION_CONFLICT',status:409});}});
 h.render(file,'StudentChat',props);h.find(n=>n.props?.id==='sa-result-body').props.onChange({target:{value:'My local work'}});h.rerender();h.button('保存到账户').props.onClick();await flush();h.rerender();
 eq(h.find(n=>n.props?.id==='sa-result-body').props.value,'My local work','conflicting save keeps local work');ok(h.text.includes('账户中已有新版本'),'newer server version is shown as a conflict');ok(h.button('保存到账户').props.disabled,'conflicting local work cannot silently overwrite');
 h.button('以最新版本为基础保留我的正文').props.onClick();h.rerender();ok(!h.button('保存到账户').props.disabled,'explicit review rebases local work before next save');eq(h.find(n=>n.props?.id==='sa-result-body').props.value,'My local work','rebasing preserves student wording');
}
{
 let server={...accountArtifact},first=true;const storage=new Map(),responses={[path]:{messages:[turn]},[path+'/artifacts']:{items:[server],nextOffset:null}},posted=[];
 const caller=async c=>{if(c.method==='GET')return server;posted.push(c);if(first){first=false;server={...server,version:2,body:c.body.body};throw Object.assign(Error('lost ack'),{code:'NETWORK',status:0});}return{messageId:'message-a',index:0,version:2};};
 const h=host({storage,responses,caller});h.render(file,'StudentChat',props);h.find(n=>n.props?.id==='sa-result-body').props.onChange({target:{value:'Original uncertain save'}});h.rerender();h.button('保存到账户').props.onClick();await flush();h.rerender();ok(h.button('确认上次保存结果'),'uncertain save offers explicit original-operation recovery');eq(posted.length,1,'unknown request is not auto-retried');
 const reopened=host({storage,responses,caller});reopened.render(file,'StudentChat',props);eq(reopened.calls.length,0,'reopening an uncertain save does not replay it automatically');reopened.button('确认上次保存结果').props.onClick();await flush();reopened.rerender();eq(posted[1].body,posted[0].body,'recovery preserves exact body and base version');eq(posted[1].opts.idem,posted[0].opts.idem,'recovery preserves original operation key');ok(reopened.text.includes('已保存到账户'),'only confirmed save is shown as account-saved');
}

{
 const responses={[path]:{messages:[turn]},[path+'/artifacts']:{items:[{...accountArtifact,version:0,body:draft.body}],nextOffset:null}},h=host({responses});h.render(file,'StudentChat',props);ok(!h.button('保存到账户').props.disabled,'unmodified generated original can be preserved as an account revision');
 const older=host({responses:{[path]:{messages:[]},[path+'/artifacts']:{items:[],nextOffset:20}}});older.render(file,'StudentChat',props);ok(older.button('加载更早成果'),'an empty current page never strands accessible earlier results');
}
// An acknowledgement identifies our committed revision, even when another device wins the subsequent GET.
{
 const responses={[path]:{messages:[turn]},[path+'/artifacts']:{items:[{...accountArtifact}],nextOffset:null}};
 const h=host({responses,caller:async c=>c.method==='POST'?{messageId:'message-a',index:0,version:2}:c.path.endsWith('/revisions/2')?{body:'My committed snapshot',revision:2}:{...accountArtifact,version:3,body:'Other device after my save'}});
 h.render(file,'StudentChat',props);h.find(n=>n.props?.id==='sa-result-body').props.onChange({target:{value:'My committed snapshot'}});h.rerender();h.button('保存到账户').props.onClick();await flush();h.rerender();
 eq(h.find(n=>n.props?.id==='sa-result-body').props.value,'My committed snapshot','later GET does not replace local committed snapshot');ok(h.text.includes('账户中已有新版本'),'save acknowledgement cannot silently rebase over a later device edit');ok(h.button('保存到账户').props.disabled,'later device text requires explicit conflict review');
}
for(const typing of [false,true]){
 let server={...accountArtifact},first=true;const storage=new Map([['owner-a:real:student-chat:general:edits',JSON.stringify({at:Date.now(),edits:{'message-a:0':{original:draft.body,body:accountArtifact.body,baseVersion:1}}})]]);
 const hp=path+'/message-a/artifacts/0/revisions',responses={[path]:{messages:[turn]},[path+'/artifacts']:{items:[server],nextOffset:null},[hp]:{items:[{revision:0,body:draft.body,reason:'agent'}],nextOffset:null}};
 const caller=async c=>{if(c.method==='GET')return server;if(first){first=false;server={...server,version:2,body:draft.body};throw Object.assign(Error('lost restore acknowledgement'),{code:'NETWORK',status:0});}return{messageId:'message-a',index:0,version:2};};
 const h=host({storage,responses,caller});h.render(file,'StudentChat',props);h.button('版本历史').props.onClick();h.rerender();h.all(n=>n.type==='button'&&text(n).includes('初始生成'))[0].props.onClick();h.rerender();h.button('恢复为新版本').props.onClick();await flush();h.rerender();ok(h.button('确认上次保存结果'),'uncertain restore offers frozen operation recovery');
 if(typing){h.find(n=>n.props?.id==='sa-result-body').props.onChange({target:{value:'New typing after uncertain restore'}});h.rerender();}
 const reopened=host({storage,responses,caller});reopened.render(file,'StudentChat',props);reopened.button('确认上次保存结果').props.onClick();await flush();reopened.rerender();
 eq(reopened.find(n=>n.props?.id==='sa-result-body').props.value,typing?'New typing after uncertain restore':draft.body,typing?'restore confirmation preserves newer local typing':'restore confirmation shows the restored revision after page reopening');
 ok(typing?reopened.text.includes('仍有新修改待保存'):!reopened.text.includes('修改已保存在此浏览器'),'restore confirmation reports the actual current editing state');
}

console.log('agent workbench UI:',checks,'checks passed');
