import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..'),fixture=resolve(root,'scripts/b03_followup/temporary-artifact-ui-test.mjs');
const source=readFileSync(fixture,'utf8'),cut=source.indexOf('const taskId=uid(),msgId=uid()');if(cut<0)throw Error('Harness boundary missing');
const prefix=source.slice(0,cut).replaceAll('import.meta.url',JSON.stringify(pathToFileURL(fixture).href));
const tests=String.raw`
let calls=0,entered,release;const started=new Promise(r=>entered=r),gate=new Promise(r=>release=r);
const output=(text,withUsage=false)=>({status:'completed',...(withUsage?{usage:{input_tokens:8,output_tokens:4,total_tokens:12}}:{}),output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({blocks:[{kind:'paragraph',text,sourceIds:[],segmentIds:[]}],nextActions:[]})}]}]});
const host=await createIslandHost({owner:'b04-artifact-stop',caller:async()=>{calls++;if(calls===1)return output('原始回复，尚未决定。');if(calls===2){entered();await gate;return output('不应写入的新文本',true);}return output('重新选择后的建议');}});
try{
 const op=value=>({generation:1,operationId:uid(),...value});let task=(await host.call('POST','/temporary-tasks',op({text:'请整理方案。'}))).task;task=(await host.call('POST','/temporary-tasks/'+task.id+'/send',op({baseVersion:task.version,text:task.draft}))).task;
 const sourceMessage=task.messages.find(x=>x.role==='assistant'),artifact=(await host.call('POST','/temporary-tasks/'+task.id+'/artifacts',op({messageId:sourceMessage.id}))).artifact,actualWorld=await host.call('GET','/world?topics=1');
 const h=harness('TemporaryArtifactWorkspace',{world:actualWorld,task,intent:{nonce:'open',messageId:sourceMessage.id},onIntentConsumed(){},onInsert(){}});
 h.setResponder(async(path,body,method)=>{const r=await host.http(body?(method??'POST'):'GET',path.replace(/^\/api/,''),body),v=await r.json();if(!r.ok)throw Object.assign(Error(v.error.message),{status:r.status,code:v.error.code});return v;});
 h.render();h.runEffects();await until(()=>{h.rendered();h.runEffects();return !!field(h.tree,'任务成果正文');},'open artifact');
 let tree=h.rendered();field(tree,'任务成果正文').props.onSelect({currentTarget:{selectionStart:0,selectionEnd:4}});field(tree,'任务成果修改要求').props.onChange({target:{value:'简洁修改'}});tree=h.rendered();button(tree,'生成修改建议').props.onClick();await started;
 await until(()=>{h.rendered();h.runEffects();const b=button(h.tree,'停止生成');return b&&!b.props.disabled;},'planning suggestion becomes stoppable without waiting for the model');
 tree=h.rendered();button(tree,'停止生成').props.onClick();await until(()=>{h.rendered();h.runEffects();return text(h.tree).includes('已停止')&&!button(h.tree,'核对原操作');},'stop confirmed');
 tree=h.rendered();const again=button(tree,'生成修改建议');ok(again&&!again.props.disabled,'A confirmed stop permits a new request while the old provider is still running');again.props.onClick();await until(()=>calls===3,'a new request actually starts');await until(()=>{h.rendered();h.runEffects();return text(h.tree).includes('重新选择后的建议');},'new suggestion is shown');
 release();await until(async()=>true,'release');await new Promise(r=>setTimeout(r,30));const fresh=(await host.call('GET','/temporary-tasks/'+task.id+'/artifacts/'+artifact.id)).artifact;
 eq(fresh.suggestions[0].status,'cancelled');eq(fresh.suggestions[0].usage,{inputTokens:8,outputTokens:4,totalTokens:12},'Known late usage belongs to the stopped suggestion');eq(fresh.revisions.length,1,'The stopped output never modifies the draft');
 console.log(JSON.stringify({passed:true,checks,scope:'Controlled artifact UI and isolated HTTP/SQLite: stop while waiting, late usage and preserved draft',realProviderCalls:0,productionWrites:0}));
}finally{release();host.cleanup();}
`;
mkdirSync(resolve(root,'outputs/b04'),{recursive:true});const output=resolve(root,'outputs/b04/artifact-stop-ui.generated.mjs');writeFileSync(output,"import {createIslandHost} from '"+pathToFileURL(resolve(root,'scripts/island-test-host.mjs')).href+"';\n"+prefix+'\n'+tests);await import(pathToFileURL(output).href);
