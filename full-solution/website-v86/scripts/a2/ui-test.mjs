import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const fixture=resolve(root,'components/studio-app-test.mjs');
const source=readFileSync(fixture,'utf8'),cut=source.indexOf('const h=harness();let world=w(),tree=h.render(world);');
if(cut<0)throw Error('Controlled component harness boundary changed');
const prefix=source.slice(0,cut).replaceAll('import.meta.url',JSON.stringify(pathToFileURL(fixture).href));
const tests=String.raw`
const result=[];
const label=n=>n==null||typeof n==='boolean'?'':typeof n==='string'?n:Array.isArray(n)?n.map(label).join(''):label(n.props?.children);
const named=(t,name)=>find(t,n=>n.type?.name===name);
const world=w();world.ai.configured=true;world.workspaces=[{id:'ws-A',selfId:'A',profileId:null,profileVersion:null,profileSnapshot:null,profileContextVersion:1,purpose:'合成用途',situationTags:[],situationText:'仍在考虑',situationKind:'considering',publicTopics:[],autoResearch:false,skills:['situation','writing'],customSkills:[],version:1,createdAt:stamp,updatedAt:stamp}];
for(const [id,test]of [
 ['F03',()=>{const h=harness();const tree=h.render(world,'A','backup');const home=find(tree,n=>n.props?.className==='shell-workspace');eq(home.props.inert,true,'Covered homepage must be inert while workspace remains keyboard reachable');const nav=named(tree,'WorkspaceNavigation');ok(nav&&!nav.props.inert,'Navigation remains active');const p=named(tree,'PanelView');const view=h.child(p.type,p.props);ok(find(view,n=>n.props?.role==='region'&&n.props['aria-label']===p.props.title),'Workspace is a named nonmodal region');}],
 ['F07',()=>{const h=harness();let tree=h.render(world,'A','situation');const p=named(tree,'SituationPanel');tree=h.child(p.type,p.props);const trigger=find(tree,n=>n.type==='button'&&n.props['aria-label']==='这次怎么帮你');ok(trigger,'One method chooser exists next to composer');trigger.props.onClick();tree=h.rerenderChild(p.type,p.props);const picker=named(tree,'CapabilityPicker');ok(picker.props.onBuiltin,'Unified chooser includes enabled built-in methods');eq(picker.props.workspace.id,'ws-A');}],
 ['F24',()=>{const h=harness();let tree=h.render(world,'A','situation');const p=named(tree,'SituationPanel');tree=h.child(p.type,p.props);ok(named(tree,'ChatActivity'),'Stable scoped response-status component is mounted independently of draft-save status');}]
]){try{test();result.push({id,passed:true});}catch(e){result.push({id,passed:false,message:e.message});}}
console.log(JSON.stringify({result,checks,scope:'actual components through controlled React; not browser or screen reader'}));
if(result.some(x=>!x.passed))process.exitCode=1;
`;
mkdirSync(resolve(root,'outputs/a2'),{recursive:true});
const generated=resolve(root,'outputs/a2/ui.generated.mjs');writeFileSync(generated,prefix+'\n'+tests);
await import(pathToFileURL(generated).href);
