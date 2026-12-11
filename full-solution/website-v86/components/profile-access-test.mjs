import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import React from 'react';
import * as JSX from 'react/jsx-runtime';
import {renderToStaticMarkup} from 'react-dom/server';
let checks=0;
const same=(actual,expected,message)=>{assert.deepEqual(JSON.parse(JSON.stringify(actual)),JSON.parse(JSON.stringify(expected)),message);checks++;};
const ok=(value,message)=>{assert.ok(value,message);checks++;};
const find=(node,predicate)=>{if(!node)return null;if(Array.isArray(node)){for(const child of node){const result=find(child,predicate);if(result)return result;}return null;}if(typeof node!=='object')return null;return predicate(node)?node:find(node.props?.children,predicate);};
const all=(node,predicate,result=[])=>{if(!node)return result;if(Array.isArray(node)){for(const child of node)all(child,predicate,result);return result;}if(typeof node!=='object')return result;if(predicate(node))result.push(node);all(node.props?.children,predicate,result);return result;};
const button=(tree,text)=>{const node=find(tree,node=>node.type?.name==='ButtonLike'&&String(node.props.children).includes(text));assert.ok(node,'button: '+text);return node;};
const flush=()=>new Promise(resolve=>setTimeout(resolve,0));
const stamp='2026-11-01T12:00:00.000Z';
const profile=(id,label,version)=>({id,label,roles:['上班族'],stage:'只在考虑',region:'合成地区',interests:['学习'],strengths:['已有工作'],constraints:['不辞职；不是已经作了决定'],about:'完整限定原文：只是考虑，不决定。<script>不执行</script>',communication:'natural',documents:[{id:'doc-'+id,name:'完整原文.txt',text:'完整文件限定：没有决定，更不是本人已发生的经历。',hash:'a'.repeat(64),characters:27,origin:'owner_confirmed_text',createdAt:stamp}],version,createdAt:stamp,updatedAt:stamp});
const old=profile('p-A','身份甲',2),latest=profile('p-A','身份甲',3),other=profile('p-B','身份乙',4);
const actor=(id,marker)=>({id,name:'合成分身'+id,idea:'合成构想',boundaries:['旧条件甲；不辞职','旧条件乙；不报名'],...(marker?{boundaryContractVersion:1,legacyBoundaries:['更早的已停用条件']}:{}),place:'atelier',color:'#558DA1',outfit:'everyday',position:'door',activity:'rest',sceneNote:'',lastLine:'',version:5,paused:false,createdAt:stamp,updatedAt:stamp});
const workspace=(selfId='A')=>({id:'ws-'+selfId,selfId,profileId:old.id,profileVersion:old.version,profileSnapshot:old,purpose:'先了解，不决定',situationTags:[],situationText:'',situationKind:'considering',publicTopics:[],autoResearch:false,skills:[],customSkills:[],version:7,createdAt:stamp,updatedAt:stamp});
const world=(marker=false)=>({ownerKey:'owner-A',generation:1,revision:1,selves:[actor('A',marker),actor('B',true)],profiles:[latest,other],workspaces:[workspace(),workspace('B')],materials:[],memories:[],events:[],runs:[],drafts:[],ai:{configured:true,model:'synthetic',dailyLimit:50,usedToday:0},sourceCatalog:[]});
function harness(){
 const states=[],refs=[],slots=[];let si=0,ri=0,ei=0,scheduled=[],currentKey;
 const react={...React,useState(initial){const i=si++;if(!(i in states))states[i]=typeof initial==='function'?initial():initial;return[states[i],value=>states[i]=typeof value==='function'?value(states[i]):value];},useRef(initial){const i=ri++;if(!(i in refs))refs[i]={current:initial};return refs[i];},useEffect(fn,deps){const i=ei++,old=slots[i];if(!old||!deps||deps.some((value,index)=>!Object.is(value,old.deps[index])))scheduled.push({i,fn,deps});}};
 const context={exports:{},Error,require(name){if(name==='react')return react;if(name==='react/jsx-runtime')return JSX;throw Error('Unexpected '+name);}};
 vm.runInNewContext(ts.transpileModule(readFileSync(new URL('./profile-access.tsx',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText,context);
 const exports=context.exports;
 return{states,refs,render(props){const child=exports.ProfileAccess(props);if(currentKey!==child.key){for(const slot of slots)slot?.cleanup?.();slots.length=0;states.length=0;refs.length=0;currentKey=child.key;}si=0;ri=0;ei=0;scheduled=[];return child.type(child.props);},commit(){for(const {i,fn,deps}of scheduled){slots[i]?.cleanup?.();slots[i]={deps,cleanup:fn()};}scheduled=[];},cleanup(){for(const slot of slots)slot?.cleanup?.();slots.length=0;}};
}
function setup(marker=false){const h=harness(),w=world(marker),writes=[],notices=[];let implementation=async()=>({});const reads=[];let refreshImplementation=async()=>w;const props={world:w,workspace:w.workspaces[0],refresh:async()=>{reads.push('GET world');return refreshImplementation();},save:async(changes,baseline)=>{writes.push({changes,baseline});return implementation(changes,baseline);},notify:message=>notices.push(message)};h.render(props);h.commit();return{h,w,props,writes,notices,reads,setRefresh:fn=>refreshImplementation=fn,setSave:fn=>implementation=fn,render:()=>h.render(props)};}
{
 const x=setup();const tree=x.render(),html=renderToStaticMarkup(tree);ok(html.includes('给“合成分身A”的个人资料'));ok(html.includes('身份甲'));ok(html.includes('第2版'));ok(html.includes('第3版'));ok(html.includes(old.about.replace('<script>','&lt;script&gt;').replace('</script>','&lt;/script&gt;')),'source text is escaped');ok(html.includes('完整文件限定：没有决定，更不是本人已发生的经历。'),'snapshot keeps full document text');ok(html.includes('来源未记录'));same(x.writes.length,0,'reading a snapshot never saves or calls model');
 button(tree,'选择“身份乙”').props.onClick();const review=x.render();same(x.h.states[1],[],'unknown historical conditions default to no retained items');same(x.writes.length,0,'selecting a target only opens review');ok(renderToStaticMarkup(review).includes('原来：'));ok(renderToStaticMarkup(review).includes('确认后：'));same(all(review,node=>node.type==='input'&&node.props.type==='checkbox').length,2,'each historical condition is an explicit separate choice');
 const first=all(review,node=>node.type==='input'&&node.props.type==='checkbox')[0];first.props.onChange({target:{checked:true}});const checked=x.render();button(checked,'确认本次选择').props.onClick();await flush();same(x.writes.length,1);same(x.writes[0].changes,{profileId:other.id,profileVersion:other.version,boundaryReview:{baseBoundaries:x.w.selves[0].boundaries,keep:[x.w.selves[0].boundaries[0]]}},'full original conditions and explicit retained subset are separate');same(x.writes[0].baseline,{workspaceVersion:7,selfVersion:5});same(x.notices.length,1);same(x.h.states[0],null,'only acknowledged save closes review');same(x.w.selves[1].boundaries,['旧条件甲；不辞职','旧条件乙；不报名'],'UI does not rewrite another self');
}
{
 const x=setup(true),tree=x.render();button(tree,'解除这份资料').props.onClick();let review=x.render();ok(renderToStaticMarkup(review).includes('本人单独保留的条件不变'));same(all(review,node=>node.type==='input'&&node.props.type==='checkbox').length,0,'new explicit independent conditions are not silently recategorized');button(review,'确认解除').props.onClick();await flush();same(x.writes[0].changes,{profileId:null,profileVersion:null},'unlink never sends an arbitrary replacement boundaries array');same(x.writes[0].baseline,{workspaceVersion:7,selfVersion:5});ok(x.notices[0].includes('已解除'));ok(renderToStaticMarkup(tree).includes('更早的已停用条件'),'archived conditions remain visible for history only');
}
{
 const x=setup();button(x.render(),'核对历史条件').props.onClick();let review=x.render();same(button(review,'核对历史条件').props.disabled,true,'opening a second review cannot silently erase choices');button(review,'取消，保持原样').props.onClick();same(x.h.states[0],null);same(x.writes.length,0,'cancel does not save');
}
{
 const x=setup();let attempts=0;x.setSave(async()=>{if(!attempts++)throw Object.assign(new Error('合成400：待选择修正'),{status:400,code:'studio_input'});return {};});button(x.render(),'选择“身份乙”').props.onClick();let review=x.render();all(review,node=>node.type==='input'&&node.props.type==='checkbox')[1].props.onChange({target:{checked:true}});review=x.render();button(review,'确认本次选择').props.onClick();await flush();review=x.render();same(x.notices.length,0);ok(find(review,node=>node.props?.role==='alert'&&String(node.props.children).includes('400')),'binding errors visible without opening a profile editor');same(x.h.states[1],[x.w.selves[0].boundaries[1]],'failure retains explicit choices');ok(x.h.states[0],'failure retains original and target versions');button(review,'重新提交本次选择').props.onClick();await flush();same(x.writes.length,2);same(x.writes[0],x.writes[1],'manual retry repeats the frozen exact scope and version contract');same(x.notices.length,1);same(x.h.states[0],null);
}
{
 const x=setup();let release;x.setSave(async()=>await new Promise(resolve=>release=resolve));button(x.render(),'选择“身份乙”').props.onClick();const review=x.render(),confirm=button(review,'确认本次选择'),cancel=button(review,'取消，保持原样');confirm.props.onClick();confirm.props.onClick();cancel.props.onClick();same(x.writes.length,1,'synchronous lease prevents double saves');ok(x.h.states[0],'old cancel handler cannot abandon an in-flight mutation');same(x.h.states[2],true);release({});await flush();same(x.h.states[2],false);same(x.notices.length,1);
}
for(const change of ['self-version','workspace-version','target-version']){
 const x=setup();button(x.render(),'选择“身份乙”').props.onClick();if(change==='self-version')x.props.world={...x.w,selves:[{...x.w.selves[0],version:6},x.w.selves[1]]};if(change==='workspace-version')x.props.workspace={...x.props.workspace,version:8};if(change==='target-version')x.props.world={...x.w,profiles:[latest,{...other,version:5}]};const stale=x.render();same(button(stale,'确认本次选择').props.disabled,true,change+' disables an expired review');button(stale,'确认本次选择').props.onClick();await flush();same(x.writes.length,0);ok(x.h.states[0],'expired review retains original selections for inspection');
}
for(const change of ['A-B-A','owner','generation','unmount']){
 const x=setup();let release;x.setSave(async()=>await new Promise(resolve=>release=resolve));button(x.render(),'选择“身份乙”').props.onClick();button(x.render(),'确认本次选择').props.onClick();
 if(change==='A-B-A'){x.h.render({...x.props,workspace:x.w.workspaces[1]});x.h.commit();x.h.render(x.props);x.h.commit();}
 if(change==='owner'){x.h.render({...x.props,world:{...x.w,ownerKey:'owner-B'}});x.h.commit();}
 if(change==='generation'){x.h.render({...x.props,world:{...x.w,generation:2}});x.h.commit();}
 if(change==='unmount')x.h.cleanup();release({});await flush();same(x.notices.length,0,'late '+change+' result cannot notify current scope');same(x.writes.length,1,'scope changes never auto-submit another binding');
}
{
 const h=harness(),w=world(),writes=[];const tree=h.render({world:w,workspace:null,save:async()=>writes.push('no'),notify(){}});h.commit();ok(renderToStaticMarkup(tree).includes('不会因此自动交给任何分身'));same(writes.length,0);same(all(tree,node=>node.type?.name==='ButtonLike').length,0,'missing workspace cannot offer a misleading authorization write');
}
function currentAfterSelection(w, kept, {epoch=2, profileValue=other, conditions=kept}={}){
 const fresh=structuredClone(w);fresh.workspaces[0]={...fresh.workspaces[0],profileId:profileValue.id,profileVersion:profileValue.version,profileSnapshot:profileValue,profileContextVersion:epoch,version:8};fresh.selves[0]={...fresh.selves[0],boundaryContractVersion:1,boundaries:conditions,legacyBoundaries:[...w.selves[0].boundaries],version:6};return fresh;
}
{
 const x=setup();x.setSave(async()=>{throw Object.assign(new Error('合成503：服务器可能已提交'),{status:503});});button(x.render(),'选择“身份乙”').props.onClick();let review=x.render();const before=all(review,node=>node.type==='input'&&node.props.type==='checkbox');before[0].props.onChange({target:{checked:true}});review=x.render();const oldConfirm=button(review,'确认本次选择'),oldCancel=button(review,'取消，保持原样');oldConfirm.props.onClick();await flush();review=x.render();ok(renderToStaticMarkup(review).includes('可能已经保存'));ok(!find(review,node=>node.type?.name==='ButtonLike'&&String(node.props.children).includes('保持原样')),'unknown result never offers a false rollback');same(x.h.states[4],true);same(all(review,node=>node.type==='input'&&node.props.type==='checkbox').every(node=>node.props.disabled),true,'unknown result freezes condition choices');
 oldConfirm.props.onClick();oldCancel.props.onClick();before[1].props.onChange({target:{checked:true}});await flush();same(x.writes.length,1,'old handlers cannot resubmit a frozen unknown mutation');ok(x.h.states[0],'old cancel cannot discard an unknown request');same(x.h.states[1],[x.w.selves[0].boundaries[0]],'old input handlers cannot alter frozen intent');
 button(review,'收起，稍后核对').props.onClick();review=x.render();same(all(review,node=>node.type==='input'&&node.props.type==='checkbox').length,0,'fold keeps the original review instead of claiming undo');ok(x.h.states[0]);button(review,'展开本次待核对选择').props.onClick();review=x.render();same(all(review,node=>node.type==='input'&&node.props.type==='checkbox')[0].props.checked,true);
 x.setRefresh(async()=>currentAfterSelection(x.w,[x.w.selves[0].boundaries[0]]));button(review,'核对当前授权').props.onClick();await flush();same(x.reads.length,1,'recovery is one explicit readonly world request');same(x.writes.length,1,'recovery cannot call save again');same(x.h.states[0],null,'matching current state closes the preserved review');same(x.notices.length,1);ok(x.notices[0].includes('当前授权'));ok(x.notices[0].includes('没有重新提交'),'state match is not claimed as another save');
}
for(const mismatch of ['unchanged','epoch','snapshot','conditions']){
 const x=setup();x.setSave(async()=>{throw new Error('合成网络中断，确认未知');});button(x.render(),'选择“身份乙”').props.onClick();button(x.render(),'确认本次选择').props.onClick();await flush();
 x.setRefresh(async()=>mismatch==='unchanged'?x.w:currentAfterSelection(x.w,[],mismatch==='epoch'?{epoch:3}:mismatch==='snapshot'?{profileValue:{...other,about:'同版本却不同正文'}}:{conditions:['另一个已更新条件']}));button(x.render(),'核对当前授权').props.onClick();await flush();const view=x.render();same(x.notices.length,0,mismatch+' cannot claim a matching saved state');ok(x.h.states[0]);same(x.h.states[4],true,'nonmatching current state does not prove a request was never committed');ok(renderToStaticMarkup(view).includes('仍未知'));same(x.writes.length,1);same(x.reads.length,1);
}
{
 const x=setup();x.setSave(async()=>{throw Object.assign(new Error('合成409：其他窗口已经改变'),{status:409,code:'workspace_version'});});button(x.render(),'选择“身份乙”').props.onClick();button(x.render(),'确认本次选择').props.onClick();await flush();const review=x.render();same(x.h.states[4],false,'definite version conflict is not an unknown acknowledgement');ok(!find(review,node=>node.type?.name==='ButtonLike'&&String(node.props.children).includes('确认本次选择')),'409 requires a fresh review rather than retrying an expired proposal');same(button(review,'核对当前授权').props.disabled,false);button(review,'取消，保持原样').props.onClick();same(x.writes.length,1);same(x.h.states[0],null,'definite rejection can be cancelled without pretending to undo a commit');
}
{
 const x=setup();let attempts=0;x.setSave(async()=>{if(!attempts++)throw Object.assign(new Error('合成400'),{status:400});return {};});button(x.render(),'选择“身份乙”').props.onClick();button(x.render(),'确认本次选择').props.onClick();await flush();let review=x.render();all(review,node=>node.type==='input'&&node.props.type==='checkbox')[1].props.onChange({target:{checked:true}});review=x.render();button(review,'重新提交本次选择').props.onClick();await flush();same(x.writes.length,2);same(x.writes[1].changes.boundaryReview.keep,[x.w.selves[0].boundaries[1]],'definite zero-write validation error can be corrected before a new submission');
}
{
 const x=setup();x.setSave(async()=>{throw new Error('合成网络中断');});let release;x.setRefresh(async()=>await new Promise(resolve=>release=resolve));button(x.render(),'选择“身份乙”').props.onClick();button(x.render(),'确认本次选择').props.onClick();await flush();button(x.render(),'核对当前授权').props.onClick();x.h.render({...x.props,workspace:x.w.workspaces[1]});x.h.commit();x.h.render(x.props);x.h.commit();release(currentAfterSelection(x.w,[]));await flush();same(x.notices.length,0,'late read after A-B-A cannot notify a new scope');same(x.writes.length,1);same(x.reads.length,1);
}
{
 const x=setup();x.w.selves[0].boundaries=[];const tree=x.render();ok(!renderToStaticMarkup(tree).includes('有一组历史生活条件'),'empty untracked conditions do not force a review');ok(!find(tree,node=>node.type?.name==='ButtonLike'&&String(node.props.children).includes('核对历史条件')));button(tree,'选择“身份乙”').props.onClick();button(x.render(),'确认本次选择').props.onClick();await flush();same(x.writes[0].changes,{profileId:other.id,profileVersion:other.version},'empty legacy list needs no artificial boundary approval');
}
console.log(JSON.stringify({passed:true,checks,scope:'Actual ProfileAccess React handlers and SSR; controlled effects and synthetic scopes; zero API/model/production calls'}));
