import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..'),fixture=resolve(root,'components/studio-app-test.mjs');
const source=readFileSync(fixture,'utf8'),cut=source.indexOf('const h=harness();let world=w(),tree=h.render(world);');
if(cut<0)throw Error('Controlled root harness boundary changed');
const prefix=source.slice(0,cut).replaceAll('import.meta.url',JSON.stringify(pathToFileURL(fixture).href));
const tests=String.raw`
const results=[];
const label=n=>n==null||typeof n==='boolean'?'':typeof n==='string'?n:Array.isArray(n)?n.map(label).join(''):label(n.props?.children);
for(const [id,test]of [
 ['F08',async()=>{const h=harness();h.states[5]=true;const wizard=find(h.render(w(),'A'),n=>n.type?.name==='CreateWizard');const tree=h.child(wizard.type,wizard.props);ok(find(tree,n=>n.type==='textarea'&&n.props['aria-label']==='想先聊什么'),'One task input is immediately available without an identity wizard');ok(find(tree,n=>n.type?.name==='Button'&&label(n)==='建立并开始聊'),'One create action is available');}],
 ['F11',async()=>{const h=harness();h.states[5]=true;const created=self('C'),ws={id:'ws-C',selfId:'C',profileContextVersion:1,version:1,skills:[],customSkills:[],purpose:'合成'};const world={...w(),selves:[...w().selves,created],workspaces:[ws]};const wizard=find(h.render(world,'A'),n=>n.type?.name==='CreateWizard');await wizard.props.onDone(created,ws,{recovered:false,materialCount:0});eq(h.states[3],'C');eq(h.states[4],'situation','Creation opens the new self conversation rather than the homepage');}]
]){try{await test();results.push({id,passed:true});}catch(e){results.push({id,passed:false,message:e.message});}}
console.log(JSON.stringify({results,checks,scope:'actual components with controlled hooks; not browser/provider'}));if(results.some(x=>!x.passed))process.exitCode=1;
`;
mkdirSync(resolve(root,'outputs/a3'),{recursive:true});const generated=resolve(root,'outputs/a3/creation.generated.mjs');writeFileSync(generated,prefix+'\n'+tests);await import(pathToFileURL(generated).href);
