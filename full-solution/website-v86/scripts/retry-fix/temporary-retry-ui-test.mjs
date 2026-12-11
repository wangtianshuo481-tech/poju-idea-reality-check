import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..'),fixture=resolve(root,'components/studio-app-test.mjs');
const source=readFileSync(fixture,'utf8'),cut=source.indexOf('const h=harness();let world=w(),tree=h.render(world);');if(cut<0)throw Error('Harness boundary missing');
const prefix=source.slice(0,cut).replaceAll('import.meta.url',JSON.stringify(pathToFileURL(fixture).href)).replace('const context={exports:{}','const context={window:{addEventListener(){},removeEventListener(){}},exports:{}');
const tests=String.raw`
let calls=0,postCount=0;const original='【虚构测试】我正在考虑申请，还没有决定。请给一份可修改的邮件草稿。';
const host=await createIslandHost({owner:'retry-recovery-test',caller:async()=>{calls++;const fail=calls===1||calls===3;return {status:'completed',usage:{input_tokens:20,output_tokens:30,total_tokens:50},output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({blocks:[{kind:'paragraph',text:fail?'错误引用示例：仍在考虑，还没有决定。':'这里是一份可修改草稿：仍在考虑，还没有决定。',sourceIds:[],segmentIds:[],grounding:fail?{kind:'owner_statement',quotes:[{sourceId:null,text:'这个原句并不存在'}]}:{kind:'inference',quotes:[]}}],nextActions:[]})}]}]};}});
const op=x=>({generation:1,operationId:crypto.randomUUID(),...x});
try{
 let task=(await host.call('POST','/temporary-tasks',op({text:original}))).task;
 task=(await host.call('POST','/temporary-tasks/'+task.id+'/send',op({baseVersion:task.version,text:original}))).task;
 eq(task.run.status,'failed');eq(task.run.error.code,'quote_not_exact');eq(calls,1);
 const world=await host.call('GET','/world?topics=1'),h=harness(),Component=h.load('./temporary-task-workspace.tsx').TemporaryTaskWorkspace;
 const request=async(path,body,method)=>{if(body)postCount++;const response=await host.http(body?(method??'POST'):'GET',path.replace(/^\/api/,''),body),value=await response.json();if(!response.ok)throw Error(value.error.message);return value;};
 const props={world,taskId:task.id,request,onIntentConsumed(){},onUpdate(){},DocumentInput:()=>null};
 let tree=h.child(Component,props);const mount=h.effects().find(fn=>fn.toString().includes('hydrated.current = false'));ok(mount);mount();await until(()=>h.states[0]?.id===task.id,'failed task loaded');tree=h.rerenderChild(Component,props);
 let restore=find(tree,n=>n.type==='button'&&n.props.children==='恢复原问题');ok(restore,'Failed task offers a recovery action');
 ok(find(tree,n=>n.type==='p'&&Array.isArray(n.props.children)&&n.props.children.includes('这次回复中的引用未通过核对。')),'Source mismatch is explained in ordinary language');ok(find(tree,n=>n.type==='p'&&n.props.className==='temporary-info'&&String(n.props.children).includes('可以直接重新发送')),'Quote failure shows a concrete next step');
 const field=()=>find(h.rerenderChild(Component,props),n=>n.type==='textarea'&&n.props.id==='temporary-input');
 field().props.onChange({target:{value:'我正在输入的新内容'}});tree=h.rerenderChild(Component,props);restore=find(tree,n=>n.type==='button'&&n.props.children==='恢复原问题');restore.props.onClick();
 eq(field().props.value,'我正在输入的新内容','Existing new draft is not overwritten');eq(postCount,0,'Recovery never sends or writes to server');eq(calls,1,'Recovery does not invoke the provider');
 field().props.onChange({target:{value:''}});tree=h.rerenderChild(Component,props);restore=find(tree,n=>n.type==='button'&&n.props.children==='恢复原问题');restore.props.onClick();
 eq(field().props.value,original,'Original failed request is restored to composer');eq(postCount,0);eq(calls,1,'Restoration is not an automatic retry');
 tree=h.rerenderChild(Component,props);find(tree,n=>n.type==='form'&&n.props.className==='temporary-composer').props.onSubmit({preventDefault(){}});
 await until(()=>calls===2,'explicit manual send invokes the provider');await until(()=>h.states[0]?.run?.status==='completed','manual retry completes');
 const latest=(await host.call('GET','/temporary-tasks/'+task.id)).task;eq(latest.run.status,'completed');eq(latest.pastRuns[0].error.code,'quote_not_exact','failed attempt and usage remain in history');eq(latest.pastRuns[0].usage.totalTokens,50);eq(latest.messages.filter(m=>m.role==='assistant').length,1);
 const artifact=(await host.call('POST','/temporary-tasks/'+task.id+'/artifacts',op({messageId:latest.messages.find(m=>m.role==='assistant').id}))).artifact;
 const withMarker=original+'\n\n请继续处理这份任务成果（成果 '+artifact.id+'，版本 '+artifact.currentRevisionId+'）。';
 const failedWithArtifact=(await host.call('POST','/temporary-tasks/'+task.id+'/send',op({baseVersion:latest.version,text:withMarker}))).task;eq(failedWithArtifact.run.status,'failed');eq(failedWithArtifact.run.error.code,'quote_not_exact');
 const h2=harness(),Component2=h2.load('./temporary-task-workspace.tsx').TemporaryTaskWorkspace,props2={...props};let tree2=h2.child(Component2,props2);h2.effects().find(fn=>fn.toString().includes('hydrated.current = false'))();await until(()=>h2.states[0]?.run?.id===failedWithArtifact.run.id,'artifact-bound failure loaded');tree2=h2.rerenderChild(Component2,props2);
 find(tree2,n=>n.type==='button'&&n.props.children==='恢复原问题').props.onClick();tree2=h2.rerenderChild(Component2,props2);
 eq(find(tree2,n=>n.type==='textarea'&&n.props.id==='temporary-input').props.value,original,'Recovery omits internal artifact marker and restores user text');ok(!find(tree2,n=>n.props?.className==='temporary-selected-artifact'),'Old artifact is not silently reselected');eq(calls,3,'Restoring artifact-bound text still does not dispatch');
 console.log(JSON.stringify({passed:true,checks,scope:'Failed quote -> recovery in the actual task composer -> explicit send, isolated HTTP/SQLite and synthetic provider',realProviderCalls:0,productionWrites:0}));
}finally{host.cleanup();}
`;
mkdirSync(resolve(root,'outputs/retry-fix'),{recursive:true});const output=resolve(root,'outputs/retry-fix/temporary-retry-ui.generated.mjs');writeFileSync(output,"import {createIslandHost} from '"+pathToFileURL(resolve(root,'scripts/island-test-host.mjs')).href+"';\n"+prefix+'\n'+tests);await import(pathToFileURL(output).href);
