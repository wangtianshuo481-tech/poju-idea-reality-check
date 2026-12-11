import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';import {resolve,dirname} from 'node:path';import {spawnSync} from 'node:child_process';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),sourceURL=new URL('../components/studio-app-test.mjs',import.meta.url),source=readFileSync(sourceURL,'utf8'),boundary=source.indexOf('const h=harness();let world=w(),tree=h.render(world);');
if(boundary<0)throw Error('Root harness boundary changed');
let prefix=source.slice(0,boundary).replaceAll('import.meta.url',JSON.stringify(sourceURL.href)).replace('const context={exports:{}','const context={structuredClone,window:{addEventListener(){},removeEventListener(){}},exports:{}');
const tests=String.raw`
const node=(t,name)=>find(t,n=>n.type?.name===name),field=(t,name)=>find(t,n=>n.props?.['aria-label']===name);
const ws=id=>({id:'ws-'+id,selfId:id,profileId:null,profileVersion:null,profileSnapshot:null,profileContextVersion:1,purpose:'合成方向'+id,situationTags:[],situationText:'只是考虑，不作决定。',situationKind:'considering',publicTopics:[],autoResearch:false,skills:['situation'],customSkills:[],version:1,createdAt:stamp,updatedAt:stamp});
const ready=()=>({...w(),workspaces:[ws('A'),ws('B')],drafts:[{selfId:'A',text:'A尚未发送的原草稿',version:3,updatedAt:stamp},{selfId:'B',text:'B独立原草稿',version:2,updatedAt:stamp}]});
const focus={packageId:'synthetic-package-33',releaseId:'synthetic-fixed-release-33'};
// Existing real entry callbacks open the exact new panel; close restores the
// source route without touching drafts, scope, grants or sending a message.
for(const origin of ['market','purchases','sales','capabilities']){
 const h=harness(),world=ready(),before=JSON.stringify(world.drafts),kind=origin==='capabilities'?'CapabilityLibraryPanel':'MarketWorkspace';if(origin==='sales')node(h.render(world,'A'),'WorkspaceNavigation').props.onModeChange('creator');let start=node(h.render(world,'A',origin),kind);ok(start);ok(typeof start.props.onOpenSkillLibrary==='function');start.props.onOpenSkillLibrary();eq(h.states[4],'skill-library');const tree=h.render(world,'A','skill-library'),library=node(tree,'SkillLibraryWorkspace');ok(library);eq(library.props.actor.id,'A');eq(library.props.world.ownerKey,'owner-A');node(tree,'PanelView').props.onClose();eq(h.states[4],origin,'closing Skill library returns to '+origin);eq(h.states[3],'A');eq(JSON.stringify(world.drafts),before);eq(h.calls.length,0,'entry/return neither saves nor calls model');
}
// Root module selector remains available and does not pass A as B's context.
{
 const h=harness(),world=ready();let tree=h.render(world,'A','skill-library');const a=node(tree,'SkillLibraryWorkspace');const select=field(tree,'切换当前模块的分身');ok(select);eq(select.props.value,'A');select.props.onChange({target:{value:'B'}});eq(h.states[4],'skill-library');eq(h.states[3],'B');tree=h.render(world,'B','skill-library');const b=node(tree,'SkillLibraryWorkspace');eq(b.props.actor.id,'B');ok(String(a.key)!==String(b.key),'self scope remounts the actual Skill library');eq(b.props.world.drafts.find(x=>x.selfId==='B').text,'B独立原草稿');eq(h.calls.length,0);
}
// Explicit use returns to this self's original composer with a fixed package
// and release focus. It does not select an arbitrary method or send a draft.
{
 const h=harness(),world=ready();const library=node(h.render(world,'A','skill-library'),'SkillLibraryWorkspace');library.props.onUse(focus);eq(h.states[4],'situation');eq(h.states[3],'A');const chat=node(h.render(world,'A','situation'),'SituationPanel');eq(chat.props.capIntent.focus.packageId,focus.packageId);eq(chat.props.capIntent.focus.releaseId,focus.releaseId);eq(chat.props.capIntent.selfId,'A');eq(chat.props.capIntent.profileContextVersion,1);ok(!chat.props.capIntent.selection,'return focuses package without choosing its first method');eq(chat.props.world.drafts.find(x=>x.selfId==='A').text,'A尚未发送的原草稿');eq(h.calls.length,0);
}
// Explicit creator action selects the exact imported package; pure view
// switches alone leave the existing Skill library and its context in place.
{
 const h=harness(),world=ready();let tree=h.render(world,'A','skill-library'),nav=node(tree,'WorkspaceNavigation');nav.props.onModeChange('creator');eq(h.states[4],'skill-library');tree=h.render(world,'A','skill-library');nav=node(tree,'WorkspaceNavigation');eq(nav.props.mode,'creator');nav.props.onModeChange('user');eq(h.states[4],'skill-library');tree=h.render(world,'A','skill-library');const library=node(tree,'SkillLibraryWorkspace');library.props.onCreator('exact-imported-draft-33');eq(h.states[4],'creator');tree=h.render(world,'A','creator');eq(node(tree,'CreatorWorkspace').props.initialPackageId,'exact-imported-draft-33');eq(node(tree,'WorkspaceNavigation').props.mode,'creator');eq(h.calls.length,0);
}
// Real unsaved editor markers keep the library and its input when leaving is
// rejected; source entry also obeys the same root navigation guard.
{
 const h=harness(),world=ready();let tree=h.render(world,'A','skill-library'),library=node(tree,'SkillLibraryWorkspace');h.setDirty(true);h.setConfirmation(false);library.props.onUse(focus);eq(h.states[4],'skill-library');library.props.onCreator('must-not-open');eq(h.states[4],'skill-library');eq(node(h.render(world,'A','skill-library'),'WorkspaceNavigation').props.mode,'user');field(tree,'切换当前模块的分身').props.onChange({target:{value:'B'}});eq(h.states[3],'A');const cap=node(h.render(world,'A','capabilities'),'CapabilityLibraryPanel');cap.props.onOpenSkillLibrary();eq(h.states[4],'capabilities');eq(h.calls.length,0);
}
// The original onUse is invalid after real A→B→A navigation, and cannot route
// an old response into another owner's current page.
{
 const h=harness(),world=ready();let tree=h.render(world,'A','skill-library');const old=node(tree,'SkillLibraryWorkspace').props.onUse;field(tree,'切换当前模块的分身').props.onChange({target:{value:'B'}});tree=h.render(world,'B','skill-library');field(tree,'切换当前模块的分身').props.onChange({target:{value:'A'}});h.render(world,'A','skill-library');old(focus);eq(h.states[4],'skill-library','ABA stale callback cannot open chat');h.render({...world,ownerKey:'other-owner'},'B','materials');old(focus);eq(h.states[4],'materials');eq(h.states[3],'B');eq(h.calls.length,0);
}

// Regression for the reproduced pre-fix callback: an old import completion
// must not open creator mode or write a preference for a different owner.
{
 const h=harness(),world=ready();const old=node(h.render(world,'A','skill-library'),'SkillLibraryWorkspace').props.onCreator;h.render({...world,ownerKey:'other-owner'},'B','materials');old('old-owner-package');eq(h.states[4],'materials','stale creator callback preserves current owner page');eq(node(h.render({...world,ownerKey:'other-owner'},'B','materials'),'WorkspaceNavigation').props.mode,'user','stale import cannot switch new owner mode');
}
for(const origin of ['market','capabilities']){
 const h=harness(),world=ready(),kind=origin==='market'?'MarketWorkspace':'CapabilityLibraryPanel';const old=node(h.render(world,'A',origin),kind).props.onOpenSkillLibrary;h.render({...world,ownerKey:'other-owner'},'B','materials');old();eq(h.states[4],'materials','stale '+origin+' entry does not change another owner page');
}
{
 const h=harness(),world=ready();let tree=h.render(world,'A','skill-library');const old=node(tree,'SkillLibraryWorkspace').props.onCreator;field(tree,'切换当前模块的分身').props.onChange({target:{value:'B'}});tree=h.render(world,'B','skill-library');field(tree,'切换当前模块的分身').props.onChange({target:{value:'A'}});h.render(world,'A','skill-library');old('stale-ABA-package');eq(h.states[4],'skill-library','stale A creator callback stays invalid after A to B to A');eq(h.calls.length,0);
}
console.log(JSON.stringify({passed:true,checks,scope:'Actual StudioApp root entry and handoff callbacks through reused controlled React harness, synthetic authorized data only; child import/execution service is verified separately. Not real browser/model/production.',realModelCalls:0,productionWrites:0}));
`;
const path=resolve(root,'outputs/skills33-root-execution.mjs');mkdirSync(dirname(path),{recursive:true});writeFileSync(path,prefix+tests);const run=spawnSync(process.execPath,[path],{cwd:root,encoding:'utf8'});process.stdout.write(run.stdout);process.stderr.write(run.stderr);if(run.status===0){const result=JSON.parse(run.stdout.trim().split('\n').at(-1));writeFileSync(resolve(root,'outputs/skills33-root-validation.json'),JSON.stringify({recordedAtUTC:new Date().toISOString(),...result},null,2)+'\n');}process.exit(run.status??1);
