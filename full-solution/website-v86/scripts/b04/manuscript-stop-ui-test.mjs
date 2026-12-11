import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..'),fixture=resolve(root,'scripts/b03/manuscript-edit-ui-test.mjs');
const source=readFileSync(fixture,'utf8'),cut=source.indexOf("const seed=harness('ManuscriptEditor'");if(cut<0)throw Error('Harness boundary missing');
const prefix=source.slice(0,cut).replaceAll('import.meta.url',JSON.stringify(pathToFileURL(fixture).href)).replace('Blob,TextEncoder,crypto:webcrypto','Blob,TextEncoder,setInterval,clearInterval,crypto:webcrypto');
const tests=String.raw`
let calls=0,entered,release;const started=new Promise(r=>entered=r),gate=new Promise(r=>release=r);
const output=(text,withUsage=false)=>({status:'completed',...(withUsage?{usage:{input_tokens:10,output_tokens:5,total_tokens:15}}:{}),output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({blocks:[{kind:'paragraph',text,sourceIds:[],segmentIds:[]}],nextActions:[]})}]}]});
const host=await createIslandHost({owner:'b04-manuscript-stop',caller:async()=>{calls++;if(calls===1)return output('原始稿件：尚未决定。');if(calls===2){entered();await gate;return output('不应采用的旧建议',true);}return output('更新方向后的新建议');}});
try{
 const op=value=>({generation:1,operationId:crypto.randomUUID(),...value});let actor=(await host.call('POST','/selves',op({name:'合成分身',idea:'合成方向'}))).self;
 const run=(await host.call('POST','/runs',op({selfId:actor.id,baseVersion:actor.version,kind:'talk',text:'请整理我的想法。',materialIds:[],capabilityPolicy:'none'}))).run;await host.call('POST','/runs/'+run.id+'/advance',op({expectedIndex:0}));
 const actualWorld=await host.call('GET','/world?topics=1');actor=actualWorld.selves.find(x=>x.id===actor.id);const speech=actualWorld.events.find(x=>x.type==='speech'&&x.runId===run.id),m=(await host.call('POST','/selves/'+actor.id+'/manuscripts',op({eventId:speech.id,title:'我的稿件',designation:'kept'}))).manuscript,detail=await host.call('GET','/selves/'+actor.id+'/manuscripts/'+m.id);
 const h=harness('ManuscriptRewrite',{world:actualWorld,actor,detail,onReload:async()=>{}});h.setResponder(async(path,body,method)=>{const r=await host.http(body?(method??'POST'):'GET',path.replace(/^\/api/,''),body),v=await r.json();if(!r.ok)throw Object.assign(Error(v.error.message),{status:r.status,code:v.error.code});return v;});
 h.render();h.runEffects();await until(()=>{h.rendered();h.runEffects();return !!field(h.tree,'选择要修改的文字');},'rewrite opened');let tree=h.rendered();field(tree,'选择要修改的文字').props.onSelect({currentTarget:{selectionStart:0,selectionEnd:4}});field(tree,'选段修改要求').props.onChange({target:{value:'先调整这段'}});tree=h.rendered();button(tree,'生成修改建议').props.onClick();await started;
 await until(()=>{h.rendered();h.runEffects();return !!button(h.tree,'停止生成');},'stop becomes available while provider is still running');tree=h.rendered();button(tree,'停止生成').props.onClick();await until(()=>{h.rendered();h.runEffects();return text(h.tree).includes('已停止')&&!button(h.tree,'核对原请求');},'stop confirmed');
 tree=h.rendered();const again=button(tree,'生成修改建议');ok(again&&!again.props.disabled,'New direction is available immediately after confirmed stop');again.props.onClick();await until(()=>calls===3,'new request dispatched while old is still pending');
 await until(()=>{h.rendered();h.runEffects();return text(h.tree).includes('更新方向后的新建议');},'new suggestion available');release();await new Promise(r=>setTimeout(r,40));
 const list=(await host.call('GET','/selves/'+actor.id+'/manuscripts/'+m.id+'/suggestions')).suggestions,old=list.find(x=>x.status==='cancelled');eq(old.usage,{inputTokens:10,outputTokens:5,totalTokens:15});ok(!old.result,'Stopped suggestion cannot revive');eq(list.filter(x=>x.status==='completed').length,1);
 console.log(JSON.stringify({passed:true,checks,scope:'Controlled manuscript UI and isolated HTTP/SQLite: stop, immediate new suggestion, late usage and preserved version',realProviderCalls:0,productionWrites:0}));
}finally{release();host.cleanup();}
`;
mkdirSync(resolve(root,'outputs/b04'),{recursive:true});const output=resolve(root,'outputs/b04/manuscript-stop-ui.generated.mjs');writeFileSync(output,"import {createIslandHost} from '"+pathToFileURL(resolve(root,'scripts/island-test-host.mjs')).href+"';\n"+prefix+'\n'+tests);await import(pathToFileURL(output).href);
