import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..'),fixture=resolve(root,'components/studio-app-test.mjs'),source=readFileSync(fixture,'utf8'),cut=source.indexOf('const h=harness();let world=w(),tree=h.render(world);');
const prefix=source.slice(0,cut).replaceAll('import.meta.url',JSON.stringify(pathToFileURL(fixture).href)).replace('const context={exports:{}','const context={window:{addEventListener(){},removeEventListener(){}},exports:{}');
const tests=String.raw`
const host=await createIslandHost({owner:'long-report-home'});try{
 const actor=(await host.call('POST','/selves',{generation:1,operationId:crypto.randomUUID(),name:'合成分身',idea:'合成设定'})).self,world=await host.call('GET','/world?topics=1'),h=harness();
 h.setResponder(async(path,body)=>{const r=await host.http(body?'POST':'GET',path.replace(/^\/api/,''),body);return {__status:r.status,__body:await r.json()};});
 const home=find(h.render(world,actor.id),x=>x.type?.name==='SimpleHome');eq(await home.props.onStart('写一份较长的五节报告。','long_report',actor.id),true);eq(h.states[4],'temporary');
 const tasks=(await host.call('GET','/temporary-tasks')).tasks;eq(tasks.length,1);eq(tasks[0].assignment.selfId,actor.id,'Chosen avatar is associated atomically without another creation');eq((await host.call('GET','/world?topics=1')).selves.length,1);
 const panel=find(h.render(world,actor.id,'temporary'),x=>x.type?.name==='TemporaryTaskWorkspace');eq(panel.props.initialIntent.action,'long_report');const request=async(path,body,method)=>{const r=await host.http(body?(method??'POST'):'GET',path.replace(/^\/api/,''),body),v=await r.json();if(!r.ok)throw Error(v.error.message);return v;},props={...panel.props,request,onIntentConsumed(){},onUpdate(){}};
 h.child(panel.type,props);h.effects().find(fn=>fn.toString().includes('hydrated.current = false'))();await until(()=>h.states[0]?.id===tasks[0].id);h.rerenderChild(panel.type,props);h.effects().find(fn=>fn.toString().includes('handled.current === initialIntent.nonce'))();const tree=h.rerenderChild(panel.type,props);ok(find(tree,x=>x.type?.name==='LongReportWorkspace'),'Home report entry opens the report controls');eq((await host.call('GET','/temporary-tasks/'+tasks[0].id)).task.messages.length,0,'Opening does not send a normal chat or model request');
 console.log(JSON.stringify({passed:true,checks,realProviderCalls:0,productionWrites:0,scope:'Actual home callbacks and task handlers: selected avatar and explicit report entry without auto chat'}));
}finally{host.cleanup();}
`;
mkdirSync(resolve(root,'outputs/b04_long'),{recursive:true});const output=resolve(root,'outputs/b04_long/home-entry.generated.mjs');writeFileSync(output,"import {createIslandHost} from '"+pathToFileURL(resolve(root,'scripts/island-test-host.mjs')).href+"';\n"+prefix+'\n'+tests);await import(pathToFileURL(output).href);
