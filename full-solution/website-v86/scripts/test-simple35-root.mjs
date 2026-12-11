import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';import{fileURLToPath}from'node:url';import{dirname,resolve}from'node:path';import{spawnSync}from'node:child_process';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),url=new URL('../components/studio-app-test.mjs',import.meta.url),source=readFileSync(url,'utf8'),boundary=source.indexOf('const h=harness();let world=w(),tree=h.render(world);');if(boundary<0)throw Error('Root harness boundary changed');
const prefix=source.slice(0,boundary).replaceAll('import.meta.url',JSON.stringify(url.href)).replace('const context={exports:{}','const context={structuredClone,window:{addEventListener(){},removeEventListener(){}},exports:{}');
const tests=String.raw`
const node=(t,name)=>find(t,n=>n.type?.name===name),aria=(t,name)=>find(t,n=>n.props?.['aria-label']===name);
const ws=id=>({id:'workspace-'+id,selfId:id,profileId:null,profileVersion:null,profileSnapshot:null,profileContextVersion:1,purpose:'合成用途'+id,situationTags:[],situationText:'只在考虑，不是本人经历。',situationKind:'imagined',publicTopics:[],autoResearch:false,skills:['situation'],customSkills:[],version:1,createdAt:stamp,updatedAt:stamp});
const ready=()=>({...w(),workspaces:[ws('A'),ws('B')],drafts:[{selfId:'A',text:'A未发送原稿，完整保留',version:3,updatedAt:stamp},{selfId:'B',text:'B独立未发送原稿',version:2,updatedAt:stamp}],materials:[{id:'only-B',selfId:'B',title:'B自己的材料',text:'原件和构想不同。',origin:'owner_note',attitude:'different',notes:'不照搬',attached:true,version:1,createdAt:stamp}]});
const home=(h,world=ready(),selected='A')=>node(h.render(world,selected),'SimpleHome');
// The real pure homepage presents authorized self identities and uses their
// existing scope. It does not create replacements, call AI, or alter drafts.
{
 const h=harness(),world=ready(),before=JSON.stringify(world),page=home(h,world);ok(page);eq(page.props.selves.map(s=>s.id),['A','B']);eq(page.props.selectedId,'A');eq(page.props.selves.find(s=>s.id==='B').purpose,'合成用途B');const markup=renderToStaticMarkup(page);ok(markup.includes('我的分身'));ok(markup.includes('今天想完成什么？'));ok(!markup.includes('shell-architecture'));page.props.onChoose('B');eq(h.states[3],'B');eq(h.states[4],'situation');const chat=node(h.render(world,'B','situation'),'SituationPanel');eq(chat.props.actor.id,'B');eq(chat.props.world.drafts.find(d=>d.selfId==='B').text,'B独立未发送原稿');eq(JSON.stringify(world),before);eq(h.calls.length,0);
}
for(const destination of ['materials','skills','background','appearance']){
 const h=harness(),world=ready(),page=home(h,world);page.props.onWorkspace('B',destination);eq({selected:h.states[3],panel:h.states[4]},{selected:'B',panel:destination},'homepage opens exact B '+destination);const tree=h.render(world,'B',destination),component=node(tree,{materials:'MaterialsPanel',skills:'SkillsPanel',background:'WorkspaceBackground',appearance:'AppearancePanel'}[destination]);ok(component);eq(component.props.actor?.id??component.props.workspace?.selfId,'B');eq(h.calls.length,0);
}
{
 const h=harness(),world=ready();home(h,world).props.onManage('B');eq({selected:h.states[3],panel:h.states[4]},{selected:'B',panel:'appearance'});eq(node(h.render(world,'B','appearance'),'AppearancePanel').props.actor.id,'B');eq(h.calls.length,0);
 const t=harness();home(t,world).props.onManage('B','trash');eq(t.states[4],'lifecycle');const control=node(t.render(world,t.states[3],'lifecycle'),'SelfLifecyclePanel');ok(control);eq(control.props.target.id,'B');eq(control.props.action,'trash');eq(t.calls.length,0,'homepage trash only opens confirmation, never deletes');
}
{
 const h=harness(),world=ready(),page=home(h,world);page.props.onProfile();eq(h.states[4],'profiles');eq(h.states[3],'A');eq(h.calls.length,0);
 const c=harness();home(c,world).props.onCreate();eq(c.states[5],true);eq(c.states[3],'A');eq(c.calls.length,0,'creation opens wizard without creating a self');
}
// Each stale homepage callback must remain inert after owner change or the
// existing A→B→A navigation epoch, including recoverable-delete confirmation.
const actions=[['choose',p=>p.onChoose('B')],['manage',p=>p.onManage('B')],['trash',p=>p.onManage('B','trash')],['workspace',p=>p.onWorkspace('B','materials')],['create',p=>p.onCreate()],['profile',p=>p.onProfile()]];
for(const scope of ['owner','ABA'])for(const[label,invoke]of actions){
 const h=harness(),world=ready(),old=home(h,world).props;
 if(scope==='owner')h.render({...world,ownerKey:'other-owner'},'A','history');
 else{old.onChoose('B');let tree=h.render(world,'B','situation');node(tree,'WorkspaceNavigation').props.onChooseSelf('A');h.render(world,'A','history');}
 const before={selected:h.states[3],panel:h.states[4],wizard:h.states[5],calls:h.calls.length};invoke(old);eq({selected:h.states[3],panel:h.states[4],wizard:h.states[5],calls:h.calls.length},before,scope+' stale homepage '+label+' does not navigate/create/delete');
}
// A dirty background is still protected when a current homepage action is
// activated; rejecting navigation never touches the original draft or scope.
{
 const h=harness(),world=ready(),page=home(h,world).props;h.render(world,'A','background');h.setDirty(true);h.setConfirmation(false);for(const[label,invoke]of actions){invoke(page);eq({selected:h.states[3],panel:h.states[4],wizard:h.states[5],calls:h.calls.length},{selected:'A',panel:'background',wizard:false,calls:0},'dirty rejection keeps '+label+' inert');}eq(world.drafts[0].text,'A未发送原稿，完整保留');
}
console.log(JSON.stringify({passed:true,checks,scope:'Actual current StudioApp handlers and pure SimpleHome render through controlled React/network; synthetic identity/data only. Not browser, real provider, or production.',realModelCalls:0,productionWrites:0}));
`;
const out=resolve(root,'outputs/simple35-root-execution.mjs');mkdirSync(dirname(out),{recursive:true});writeFileSync(out,prefix+tests);const run=spawnSync(process.execPath,[out],{cwd:root,encoding:'utf8'});process.stdout.write(run.stdout);process.stderr.write(run.stderr);if(run.status===0){const result=JSON.parse(run.stdout.trim().split('\n').at(-1));writeFileSync(resolve(root,'outputs/simple35-root-validation.json'),JSON.stringify({recordedAtUTC:new Date().toISOString(),...result},null,2)+'\n');}process.exit(run.status??1);
