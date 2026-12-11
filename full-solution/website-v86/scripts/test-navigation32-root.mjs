import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve,dirname} from 'node:path';
import {spawnSync} from 'node:child_process';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),sourceURL=new URL('../components/studio-app-test.mjs',import.meta.url),source=readFileSync(sourceURL,'utf8'),boundary=source.indexOf('const h=harness();let world=w(),tree=h.render(world);');
if(boundary<0)throw Error('Root harness boundary changed');
const prefix=source.slice(0,boundary).replaceAll('import.meta.url',JSON.stringify(sourceURL.href)).replace('const context={exports:{}','const context={structuredClone,window:{addEventListener(){},removeEventListener(){}},exports:{}');
const tests=String.raw`
const flush=()=>new Promise(setImmediate), settle=()=>new Promise(r=>setTimeout(r,15));
const text=n=>n==null||typeof n==='boolean'?'':typeof n==='string'||typeof n==='number'?String(n):Array.isArray(n)?n.map(text).join(''):text(n.props?.children);
const byName=(t,name)=>find(t,n=>n.type?.name===name),aria=(t,name)=>find(t,n=>n.props?.['aria-label']===name),button=(t,label)=>find(t,n=>n.type==='button'&&text(n)===label);
const ws=id=>({id:'workspace-'+id,selfId:id,profileId:null,profileVersion:null,profileSnapshot:null,profileContextVersion:1,purpose:'合成'+id+'方向',situationTags:[],situationText:'只在考虑，不是决定',situationKind:'considering',publicTopics:[],autoResearch:false,skills:['situation'],customSkills:[],version:1,createdAt:stamp,updatedAt:stamp});
const ready=()=>({...w(),workspaces:[ws('A'),ws('B')],drafts:[{selfId:'A',text:'A原有未发送草稿，不能覆盖',version:3,updatedAt:stamp},{selfId:'B',text:'B自己的未发送草稿',version:2,updatedAt:stamp}]});
const row=(kind='result',id='result-A',sid='A')=>({kind,id,selfId:sid,selfName:sid,title:'合成'+id,snippet:'考虑不等于决定',createdAt:stamp,version:1,eventType:kind==='result'?'speech':'user',runId:'run-'+sid,historical:false,canContinue:kind==='result',readOnly:false,restriction:''});
const evt=(sid='A',id='result-A')=>({id,selfId:sid,type:'speech',text:'合成成果：仍在考虑，不接受周末。',createdAt:stamp,profileContextVersion:1,runId:'run-'+sid});
const detail=(sid='A',id='result-A')=>({ownerKey:'owner-A',generation:1,selfId:sid,event:evt(sid,id),record:row('result',id,sid)});

// The real extracted navigation supplies root handlers; this is not a fake
// menu projection. Its independent suite covers disclosure/focus interactions.
{
 const h=harness(),world=ready();let tree=h.render(world,'A'),nav=byName(tree,'WorkspaceNavigation');ok(nav);eq(nav.props.ownerKey,'owner-A');eq(nav.props.selectedId,'A');eq(nav.props.mode,'user');eq(nav.props.trashCount,0);ok(aria(tree,'搜索我的内容'));ok(aria(tree,'与分身聊天'));ok(aria(tree,'聊天成果'));ok(!aria(tree,'创作者销售管理'));
 nav.props.onModeChange('creator');eq(h.states[4],null,'pure mode does not open a panel');tree=h.render(world,'A');nav=byName(tree,'WorkspaceNavigation');eq(nav.props.mode,'creator');aria(tree,'展开创作者工作区').props.onClick();ok(aria(tree,'创作者销售管理'),'creator disclosure exposes its real sales entry');eq(h.calls.length,0);
 nav.props.onNavigate('creator');eq(h.states[4],'creator');tree=h.render(world,'A','creator');nav=byName(tree,'WorkspaceNavigation');h.setDirty(true);h.setConfirmation(false);nav.props.onModeChange('user');eq(h.states[4],'creator');eq(byName(h.render(world,'A','creator'),'WorkspaceNavigation').props.mode,'creator','rejected dirty exit keeps mode');h.setConfirmation(true);nav=byName(h.render(world,'A','creator'),'WorkspaceNavigation');nav.props.onModeChange('user');eq(h.states[4],null);eq(byName(h.render(world,'A'),'WorkspaceNavigation').props.mode,'user');eq(h.calls.length,0);
}
{
 const h=harness(),world=ready();let tree=h.render(world,'A','materials'),nav=byName(tree,'WorkspaceNavigation');h.setDirty(true);h.setConfirmation(false);nav.props.onSearch();eq(h.states[4],'materials','search respects unsaved editor');h.setDirty(false);nav.props.onSearch();eq(h.states[4],'search');const node=byName(h.render(world,'A','search'),'WorkspaceSearch');ok(node);eq(node.props.actor.id,'A');eq(h.calls.length,0,'opening search never calls AI or the service until the child submits');
}
// Global shortcut routes through the same root dirty guard and is removable.
{
 const h=harness(),world=ready();h.render(world,'A','materials');const effect=h.effects().find(f=>f.name==='navigationShortcut');ok(effect,'named shortcut effect exists');const cleanup=effect();const handlers=[...(h.listeners.get('keydown')??[])];eq(handlers.length,1);let prevented=0;const press=(extra={})=>handlers[0]({key:'k',ctrlKey:true,metaKey:false,altKey:false,shiftKey:false,isComposing:false,repeat:false,defaultPrevented:false,preventDefault(){prevented++;},...extra});h.setDirty(true);h.setConfirmation(false);press();eq(h.states[4],'materials');h.setDirty(false);press();eq(h.states[4],'search');ok(prevented>=1);cleanup?.();eq(h.listeners.get('keydown')?.size??0,0);eq(h.calls.length,0);
}
// Exact saved result targets, not the current world's latest 18 messages.
{
 const h=harness(),world=ready();let tree=h.render(world,'A','search'),search=byName(tree,'WorkspaceSearch');search.props.onOpen(row('message','old-B','B'));eq(h.states[3],'B');eq(h.states[4],'record');tree=h.render(world,'B','record');const record=byName(tree,'WorkspaceRecord');ok(record);eq(record.props.actor.id,'B');eq(record.props.eventId,'old-B');eq(h.calls.length,0);
 const old=search.props.onOpen;h.render({...world,ownerKey:'other-owner'},'B','materials');old(row('result','wrong-A','A'));eq(h.states[4],'materials','stale search callback cannot cross owner');eq(h.states[3],'B');eq(h.calls.length,0);
}
// Material and self matches keep using their original route and scope.
{
 const h=harness(),world=ready();let search=byName(h.render(world,'A','search'),'WorkspaceSearch');search.props.onOpen(row('material','material-B','B'));eq(h.states[3],'B');eq(h.states[4],'materials');let panel=byName(h.render(world,'B','materials'),'MaterialsPanel');eq(panel.props.actor.id,'B');eq(panel.props.initialFocusId,'material-B');
 search=byName(h.render(world,'B','search'),'WorkspaceSearch');search.props.onOpen(row('self','A','A'));eq(h.states[3],'A');eq(h.states[4],'situation');eq(h.calls.length,0);
}
// Real background view uses the original optimistic baseline and preserves a
// newer saved workspace rather than overwriting it from an old root callback.
{
 const h=harness(),world=ready();const bg=byName(h.render(world,'A','background'),'WorkspaceBackground');ok(bg);eq(bg.props.workspace.id,'workspace-A');eq(bg.props.actor.id,'A');const newer=structuredClone(world);newer.workspaces[0].version=2;newer.selves[0].version=2;h.render(newer,'A','background');await assert.rejects(()=>bg.props.save({situationText:'过期合成内容'},{workspaceVersion:1,selfVersion:1}),/新版本/);checks++;eq(h.calls.length,0);
 const empty=ready();empty.workspaces=[];ok(byName(h.render(empty,'A','background'),'EmptyWorkspace'),'no workspace gives an explicit existing-self setup path');eq(h.calls.length,0);
}

// Result continuation reuses the real parent intent, then the real composer.
// Preview and fresh permission checks do not alter or submit a user's draft.
function continuation({draft='A原有未发送草稿，不能覆盖',record=detail()}={}){
 const h=harness(),world=ready();world.drafts[0].text=draft;world.materials=[{id:'m-A',selfId:'A',title:'合成待选材料',text:'只在考虑；不接受周末。',origin:'owner_note',attitude:'different',notes:'不照搬',attached:true,version:1,createdAt:stamp}];
 let currentRecord=record,override=null,consumed=0,sends=[];
 h.setResponder(async(path,body)=>{if(path.includes('/records/'))return override?await override(path):currentRecord;if(path==='/api/world')return world;if(path==='/api/capabilities')return {packages:[],bindings:[],grants:[],reviews:[],creator:null};if(path.includes('/history'))return{events:[],nextCursor:null};return{};});
 let list=byName(h.render(world,'A','results'),'SelfResults');ok(list);list.props.onOpen(row());let rec=byName(h.render(world,'A','record'),'WorkspaceRecord');ok(rec);rec.props.onContinue(evt());eq(h.states[4],'situation');let composer=byName(h.render(world,'A','situation'),'SituationPanel');ok(composer.props.resultIntent);eq(composer.props.resultIntent.event.id,'result-A');
 const props={...composer.props,onResultIntentConsumed:()=>consumed++,beginChat:async(...args)=>{sends.push(args);return false;}};let tree=h.child(composer.type,props);
 return{h,world,composer,props,sends,get consumed(){return consumed;},render(next={}){Object.assign(props,next);tree=h.rerenderChild(composer.type,props);return tree;},async mount(){for(const effect of h.effects())effect();await settle();return this.render();},setRecord(value){currentRecord=value;},setRead(fn){override=fn;}};
}
{
 const c=continuation();let t=await c.mount();ok(aria(t,'从原成果继续'));eq(c.h.states[0],c.world.drafts[0].text);eq(c.sends.length,0);eq(c.consumed,1);eq(c.h.calls.filter(x=>x.path.includes('/records/')).length,1);ok(!c.h.calls.some(x=>x.body),'preview makes only authorized readonly checks');
 const material=find(t,n=>n.type==='label'&&text(n).includes('合成待选材料'));find(material,n=>n.type==='input'&&n.props.type==='checkbox').props.onChange({target:{checked:true}});await settle();t=c.render();aria(t,'这轮希望分身怎样帮你').props.onChange({target:{value:'situation'}});await settle();t=c.render();
 await button(t,'加入输入框，继续修改').props.onClick();t=c.render();ok(c.h.states[0].startsWith(c.world.drafts[0].text+'\n\n'));ok(c.h.states[0].includes('原记录 result-A'));ok(c.h.states[0].includes(evt().text));eq(Array.from(c.h.states[3]),['m-A'],'explicit append keeps attachments');eq(c.h.states[9],'situation','explicit append keeps current method');eq(c.sends.length,0);ok(!c.h.calls.some(x=>x.path==='/api/runs'));eq(c.h.calls.filter(x=>x.path.includes('/records/')).length,2,'append rechecks fresh permissions');ok(!aria(t,'从原成果继续'),'consumed preview does not duplicate itself');
}
{
 const c=continuation();let t=await c.mount();button(t,'取消').props.onClick();t=c.render();ok(!aria(t,'从原成果继续'));eq(c.h.states[0],c.world.drafts[0].text);eq(c.sends.length,0);ok(!c.h.calls.some(x=>x.body));
}
for(const stage of ['beforePreview','beforeAppend']){
 const withdrawn=detail();withdrawn.record={...withdrawn.record,historical:true,readOnly:true,canContinue:false,restriction:'合成来源已撤回，仅回看'};
 const c=continuation({record:stage==='beforePreview'?withdrawn:detail()});let t=await c.mount();if(stage==='beforeAppend'){c.setRecord(withdrawn);await button(t,'加入输入框，继续修改').props.onClick();t=c.render();}
 ok(text(t).includes('合成来源已撤回'));eq(c.h.states[0],c.world.drafts[0].text);eq(c.sends.length,0);ok(!c.h.calls.some(x=>x.body));
}
{
 const c=continuation({draft:'合'.repeat(3990)});let t=await c.mount();await button(t,'加入输入框，继续修改').props.onClick();t=c.render();eq(c.h.states[0],'合'.repeat(3990));ok(text(t).includes('超过4000字'));eq(c.sends.length,0);ok(!c.h.calls.some(x=>x.body));
}
// The append holds its own lease, reads the latest typed draft after the
// permission response, and cannot apply a stale A response into B.
{
 const c=continuation();let t=await c.mount(),release;c.setRead(async()=>await new Promise(r=>release=r));const add=button(t,'加入输入框，继续修改');const first=add.props.onClick(),duplicate=add.props.onClick();eq(c.h.calls.filter(x=>x.path.includes('/records/')).length,2,'duplicate click does not start a third read');aria(t,'给A的消息').props.onChange({target:{value:'核对期间继续输入的新原稿'}});t=c.render();release(detail());await Promise.all([first,duplicate]);t=c.render();ok(c.h.states[0].startsWith('核对期间继续输入的新原稿\n\n'));eq(c.sends.length,0);eq(c.h.calls.filter(x=>x.path.includes('/records/')).length,2);
}
{
 const c=continuation();let t=await c.mount(),release;c.setRead(async()=>await new Promise(r=>release=r));const pending=button(t,'加入输入框，继续修改').props.onClick();const other={...c.props,actor:c.world.selves[1],workspace:c.world.workspaces[1],resultIntent:null};t=c.render(other);for(const effect of c.h.effects())effect();await settle();release(detail());await pending;t=c.render(other);eq(c.h.states[0],c.world.drafts[1].text,'late A detail cannot append into B');ok(!aria(t,'从原成果继续'));eq(c.sends.length,0);ok(!c.h.calls.some(x=>x.body));
}

// Workspace pages must not behave like modal overlays: the left navigation
// remains reachable. The original creation dialog still traps focus.
function panelFocus(workspacePage,hasSearch=false){
 const h=harness(),world=ready(),rootPanel=byName(h.render(world,'A','materials'),'PanelView');let closed=0,navigation=0;
 const props={title:'受控焦点检查',onClose:()=>closed++,workspacePage,onNavigation:()=>navigation++,children:React.createElement(React.Fragment,null,hasSearch?React.createElement('input',{type:'search','aria-label':'受控已有内容搜索'}):null,React.createElement('p',null,'受控内容'))};
 const tree=h.child(rootPanel.type,props),section=find(tree,n=>n.type==='section'&&n.props.role==='dialog'),doc=h.document;
 const node=()=>Object.assign(new h.NodeType(),{hidden:false,isConnected:true,parentElement:null,tagName:'BUTTON',closest(){return null;},getAttribute(){return null;},getClientRects(){return[{}];},focus(){doc.activeElement=this;}});
 const outside=node(),first=node(),last=node(),search=node(),dialog=node(),queries=[];search.tagName='INPUT';let top=workspacePage?[]:[dialog];dialog.tagName='SECTION';dialog.querySelector=selector=>{queries.push(selector);return hasSearch&&selector==='input[type="search"]'?search:null;};dialog.querySelectorAll=()=>[first,...hasSearch?[search]:[],last];dialog.contains=value=>value===dialog||value===first||value===last||hasSearch&&value===search;first.parentElement=dialog;last.parentElement=dialog;search.parentElement=dialog;doc.activeElement=outside;doc.querySelectorAll=()=>top;section.props.ref.current=dialog;
 const cleanup=h.effects()[0](),key=()=>[...(h.listeners.get('keydown')??[])][0],focus=()=>[...(h.listeners.get('focusin')??[])][0];let prevented=0,stopped=0;
 return{h,tree,doc,first,last,search,queries,outside,dialog,section,props,get closed(){return closed;},get navigation(){return navigation;},get prevented(){return prevented;},get stopped(){return stopped;},press(name,extra={}){key()({key:name,shiftKey:false,preventDefault(){prevented++;},stopPropagation(){stopped++;},...extra});},focusOutside(){doc.activeElement=outside;focus()({target:outside});},setTop(value){top=value;},cleanup};
}
{
 const modal=panelFocus(false);eq(modal.section.props['aria-modal'],true);eq(modal.doc.activeElement,modal.first);ok(!aria(modal.tree,'打开工作区导航'));modal.doc.activeElement=modal.last;modal.press('Tab');eq(modal.doc.activeElement,modal.first);eq(modal.prevented,1);modal.doc.activeElement=modal.first;modal.press('Tab',{shiftKey:true});eq(modal.doc.activeElement,modal.last);modal.focusOutside();eq(modal.doc.activeElement,modal.first,'real modal redirects outside focus');modal.press('Escape');eq(modal.closed,1);eq(modal.stopped,1);modal.cleanup?.();eq(modal.h.listeners.get('keydown')?.size??0,0);eq(modal.h.listeners.get('focusin')?.size??0,0);eq(modal.doc.activeElement,modal.outside,'modal cleanup restores original focus');
}
{
 const page=panelFocus(true);eq(page.section.props['aria-modal'],false);eq(page.doc.activeElement,page.first,'workspace without search retains first-control fallback');ok(page.tree.props.className.includes('workspace-page'));const toggle=aria(page.tree,'打开工作区导航');ok(toggle);toggle.props.onClick();eq(page.navigation,1);page.doc.activeElement=page.last;page.press('Tab');eq(page.doc.activeElement,page.last,'workspace page leaves Tab to the browser');eq(page.prevented,0);page.focusOutside();eq(page.doc.activeElement,page.outside,'workspace page does not pull focus away from sidebar');page.press('Escape');eq(page.closed,0,'Esc in sidebar/drawer cannot also close workspace page');eq(page.prevented,0);page.doc.activeElement=page.first;page.press('Escape');eq(page.closed,1);eq(page.stopped,1);page.setTop([page.outside]);page.press('Escape');eq(page.closed,1,'an actual modal above workspace retains Escape priority');page.cleanup?.();eq(page.h.listeners.get('keydown')?.size??0,0);eq(page.h.listeners.get('focusin')?.size??0,0);
}
{
 const page=panelFocus(true,true);ok(find(page.tree,n=>n.type==='input'&&n.props.type==='search'),'declared workspace contains an actual search input');eq(page.doc.activeElement,page.search,'workspace prioritizes its search input');ok(page.doc.activeElement!==page.first);eq(page.queries[0],'input[type="search"]');page.cleanup?.();
 const modal=panelFocus(false,true);eq(modal.doc.activeElement,modal.first,'modal retains first-control focus even if it contains search');eq(modal.queries.length,0,'default modal does not enable workspace-only search preference');modal.cleanup?.();
}
{
 const h=harness(),world=ready();let page=byName(h.render(world,'A','materials'),'PanelView');eq(page.props.workspacePage,true);ok(typeof page.props.onNavigation==='function');page.props.onNavigation();let nav=byName(h.render(world,'A','materials'),'WorkspaceNavigation');eq(nav.props.mobileOpen,true,'workspace header opens the existing navigation drawer');nav.props.onCloseMobile();nav=byName(h.render(world,'A','materials'),'WorkspaceNavigation');eq(nav.props.mobileOpen,false);eq(h.states[4],'materials','closing navigation keeps current page');h.states[5]=true;const wizard=find(h.render(world,'A'),n=>n.type?.name==='PanelView'&&n.props.title==='从你开始，建立一个分身');ok(wizard);ok(!wizard.props.workspacePage,'creation remains an actual modal');eq(h.calls.length,0);
}
console.log(JSON.stringify({passed:true,checks,scope:'Actual StudioApp handlers and actual extracted navigation initial tree with isolated child hooks; synthetic request transport. Not production/browser/model.',realModelCalls:0,productionWrites:0}));
`;
const out=resolve(root,'outputs/navigation32-root-test.mjs');mkdirSync(dirname(out),{recursive:true});writeFileSync(out,prefix+tests);
const run=spawnSync(process.execPath,[out],{cwd:root,encoding:'utf8'});process.stdout.write(run.stdout);process.stderr.write(run.stderr);if(run.status===0){const result=JSON.parse(run.stdout.trim().split('\n').at(-1));writeFileSync(resolve(root,'outputs/navigation32-root-validation.json'),JSON.stringify({recordedAtUTC:new Date().toISOString(),...result},null,2)+'\n');}process.exit(run.status??1);
