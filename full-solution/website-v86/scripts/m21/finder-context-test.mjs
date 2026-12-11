// Actual Finder and JapanStart event handlers; no browser, network, model or production writes.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
const method={id:'weekly',title:'研究周报',purpose:'research',purposeLabel:'研究',steps:['记录结果'],criteria:['说明依据'],deliverable:['周报']};
let checks=0;
const eq=(a,b,m)=>{assert.deepEqual(JSON.parse(JSON.stringify(a)),JSON.parse(JSON.stringify(b)),m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
const flush=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};
const txt=n=>n==null||typeof n==='boolean'?'':Array.isArray(n)?n.map(txt).join(''):typeof n==='object'?txt(n.props?.children):String(n);
const nodes=(n,p)=>n==null||typeof n!=='object'?[]:Array.isArray(n)?n.flatMap(x=>nodes(x,p)):[...(p(n)?[n]:[]),...nodes(n.props?.children,p)];
const A={code:'F000000000000',name:'Zero Faculty University',siteUrl:'https://zero.example.edu/'},B={code:'F111111111111',name:'Listed University'};
const school={kind:'jp_school',id:A.code,rev:7,state:'active',labCount:0,facultyCount:0,data:{name:A.name,code:A.code,prefecture:'北海道',ownership:'national',site:{url:A.siteUrl}}};
const compiled=ts.transpileModule(readFileSync(new URL('../../components/unified/u-japan.tsx',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText;
function host({presetItem=school,discoveryState=null}={}){
 let states=[],refs=[],effects=[],si=0,ri=0,ei=0,tree,paths=[],calls=[],timers=new Map(),timerId=0,reloads=0,route=null;
 let response={data:{items:[school],offset:0,limit:20,total:1,schoolContext:null},error:null,loading:false};
 const stats={facultySchools:[{...B,count:4}],facultyFacets:{clusters:[],evidence:{}}};
 const React={useState(v){const i=si++;if(!(i in states))states[i]=typeof v==='function'?v():v;return[states[i],x=>states[i]=typeof x==='function'?x(states[i]):x];},useRef(v){return refs[ri++]??={current:v};},useId:()=> 'test',useEffect(fn,deps=[]){const i=ei++;if(!effects[i]||deps.some((d,j)=>!Object.is(d,effects[i].deps[j]))){effects[i]?.cleanup?.();effects[i]={fn,deps,pending:true};}}};
 const jsx=(type,props)=>({type,props}),i18n={t:(k,v={})=>k.replace(/\{(\w+)\}/g,(_,n)=>String(v[n]??'{'+n+'}')),tx:x=>x,keep:x=>x,currentLang:()=> 'zh'};
 const module={exports:{}};
 const u=async(method,path,body,options)=>{calls.push({method,path,body,options});if(path.startsWith('/ref/items/'))return{item:presetItem};if(path==='/japan/preview')return{title:'Synthetic preview',steps:[],missing:[],cards:[],methods:[],ai:{available:false}};if(path==='/guidance/with-method')return{plan:{id:'own-test'}};if(path==='/japan/start')return{plan:{id:'synthetic-started'}};throw Error('Unexpected request '+path);};
 vm.runInNewContext('(function(require,module,exports){'+compiled+';module.exports.JapanStartTest=JapanStart;module.exports.ResultItemTest=ResultItem;})',{URLSearchParams,URL,console,setTimeout:fn=>{const id=++timerId;timers.set(id,fn);return id;},clearTimeout:id=>timers.delete(id)})(name=>{
  if(name==='react')return React;if(name==='react/jsx-runtime')return{jsx,jsxs:jsx};if(name.endsWith('poju-i18n'))return i18n;
  if(name.endsWith('u-catalogue-discovery-state'))return{useCatalogueDiscoveryState:defaults=>React.useState(discoveryState?{...defaults,...discoveryState}:defaults)};
  if(name.endsWith('u-catalogue-query'))return{useCatalogueQuery:path=>{paths.push(path);return path==='/ref/stats'?{data:stats,error:null,loading:false,reload(){}}:{...response,dataPath:path,reload:async()=>{reloads++;}};}};
  if(name.endsWith('u-api'))return{u,ownMaterials:x=>x,useU:path=>({data:path==='/guide-methods'?{methods:[method]}:{plans:[]},error:null,reload(){}}),newKey:()=> 'synthetic-original-operation',useSpace:()=> 'real'};
  if(name.endsWith('u-faculty-shortlist'))return{useFacultyShortlist:()=>({items:[],enable(){}})};
  return new Proxy({},{get:()=>()=>null});
 },module,module.exports);
 const render=(name='Finder',props={library:true,allowFaculty:true,onChoose(){}})=>{si=ri=ei=0;tree=module.exports[name](props);for(const e of effects)if(e.pending){e.pending=false;e.cleanup=e.fn();}return tree;};
 return{render,setData:data=>response={...response,data},setRead:v=>response={...response,...v},find:p=>nodes(tree,p)[0],all:p=>nodes(tree,p),button:label=>nodes(tree,n=>n.type==='button'&&txt(n)===label)[0],select:label=>nodes(tree,n=>n.type==='select'&&n.props['aria-label']===label)[0],get text(){return txt(tree);},get query(){return new URLSearchParams(paths.filter(x=>x.startsWith('/ref/search?')).at(-1).split('?')[1]);},get reloads(){return reloads;},get calls(){return calls;},get route(){return route;},go:h=>route=h,runTimers:async()=>{const work=[...timers.values()];timers.clear();for(const fn of work)fn();await flush();}};
}
{
 const h=host();h.render();h.find(n=>n.type==='input'&&n.props.maxLength===100).props.onChange({target:{value:'东京信息大学 材料'}});h.render();h.find(n=>n.type==='form').props.onSubmit({preventDefault(){}});h.render();
 h.button('研究室').props.onClick();h.render();eq([h.query.get('q'),h.query.get('lkind'),h.query.get('offset')],['东京信息大学 材料','lab','0'],'changing result type keeps the keyword and resets only page');
 const before=h.query.toString();h.button('研究室').props.onClick();h.render();eq(h.query.toString(),before,'clicking the selected type leaves the query unchanged');eq(h.reloads,0,'selected tab does not trigger a hidden fresh search');
 h.setData({items:[],offset:0,limit:20,total:0,schoolContext:{...A,origin:'query'}});h.render();ok(h.text.includes('关键词匹配的大学：'+A.name),'uniquely resolved query context is visible');ok(!h.button('清除大学限制'),'a query match never turns into a hidden explicit filter');eq(h.query.get('school'),null,'query context adds no school parameter');
 ok(h.all(n=>typeof n.type==='function'&&n.type.name==='Ext'&&n.props.href===A.siteUrl).length===1,'zero result has the real school homepage only');
 h.button('查看同校研究目录').props.onClick();h.render();eq([h.query.get('school'),h.query.get('lkind'),h.query.get('q')],[A.code,'directory',null],'explicit same-school directory action preserves school and clears the failed keyword');
 h.button('扩大到全国').props.onClick();h.render();eq([h.query.get('school'),h.query.get('q')],[null,null],'national action removes both explicit and keyword school restrictions');eq(h.calls.length,0,'search actions never write a user task');
}
{
 const h=host();h.render();h.find(n=>typeof n.type==='function'&&n.type.name==='ResultItem').props.onFindFaculty(A);h.render();
 const selected=h.select('所属大学');eq(selected.props.value,A.code,'zero-faculty school remains the selected school');ok(nodes(selected,n=>n.type==='option'&&n.props.value===A.code).length===1,'zero-faculty school has a real matching select option');ok(h.text.includes('当前大学：'+A.name),'explicit zero school is visible above the search');eq(h.query.get('school'),A.code,'dropdown and request agree');
 selected.props.onChange({target:{value:B.code}});h.render();h.button('研究室').props.onClick();h.render();eq(h.query.get('school'),B.code,'switching to labs uses the newly selected faculty school');h.button('研究目录').props.onClick();h.render();eq(h.query.get('school'),B.code,'directories use the same explicit school');h.button('学校').props.onClick();h.render();eq(h.query.get('school'),B.code,'school results use the same explicit scope');
 h.setData({items:[],total:0,offset:0,limit:20,schoolContext:{...B,siteUrl:'https://listed.example.edu/',origin:'filter'}});h.render();ok(h.all(n=>typeof n.type==='function'&&n.type.name==='Ext'&&n.props.href==='https://listed.example.edu/').length===1,'a dropdown-selected university can use the matching server-provided official homepage');
 h.button('清除大学限制').props.onClick();h.render();eq(h.query.get('school'),null,'clear is effective across every result type');ok(!h.text.includes('当前大学：'),'clear removes the explicit school context');h.button('导师').props.onClick();h.render();eq(h.select('所属大学').props.value,'','a cleared old school never returns in the faculty dropdown');eq(h.calls.length,0,'scope changes create no tasks or model requests');
}
{
 const h=host();h.render();h.select('地区').props.onChange({target:{value:'01'}});h.select('办学类型').props.onChange({target:{value:'national'}});h.render();h.find(n=>n.type==='form').props.onSubmit({preventDefault(){}});h.render();
 eq([h.query.get('pref'),h.query.get('own')],['01','national'],'fixture begins with an explicitly submitted school-list filter');
 h.find(n=>typeof n.type==='function'&&n.type.name==='ResultItem').props.onFindFaculty(A);h.render();h.button('学校').props.onClick();h.render();eq([h.select('地区').props.value,h.select('办学类型').props.value],['',''],'a school-card drill clears unrelated hidden region and ownership controls');
 h.select('地区').props.onChange({target:{value:'01'}});h.select('办学类型').props.onChange({target:{value:'national'}});h.render();h.button('导师').props.onClick();h.render();h.button('学校').props.onClick();h.render();eq([h.query.get('pref'),h.query.get('own')],['01','national'],'ordinary same-school type switches preserve the person’s selected school-list filters');
 h.button('导师').props.onClick();h.render();h.select('所属大学').props.onChange({target:{value:B.code}});h.render();h.button('学校').props.onClick();h.render();eq([h.query.get('school'),h.query.get('pref'),h.query.get('own')],[B.code,null,null],'choosing another university cannot secretly reapply the previous school’s region and ownership');
}
{
 const forged='https://untrusted-cache.example/not-an-official-site',cached={...A,siteUrl:forged};
 const h=host({discoveryState:{kind:'jp_faculty',scopeSchool:cached,query:new URLSearchParams({kind:'jp_faculty',limit:'20',offset:'0',school:A.code}).toString()}});
 h.setData({items:[],total:0,offset:0,limit:20,schoolContext:null});h.render();
 ok(!h.all(n=>typeof n.type==='function'&&n.type.name==='Ext').length,'cached official-looking URL is never a source when the server has no active school context');
 h.setData({items:[],total:0,offset:0,limit:20,schoolContext:{...A,origin:'filter'}});h.render();
 eq(h.all(n=>typeof n.type==='function'&&n.type.name==='Ext').map(n=>n.props.href),[A.siteUrl],'the current matching server URL replaces a forged or outdated cached university URL');
 h.setData({items:[],total:0,offset:0,limit:20,schoolContext:{...B,siteUrl:'https://another-school.example.edu/',origin:'filter'}});h.render();
 eq(h.all(n=>typeof n.type==='function'&&n.type.name==='Ext').length,0,'a different university’s server URL cannot be labeled as the selected university’s official site');
 eq(h.calls.length,0,'loading cached discovery controls never performs an external navigation or task write');
}
{
 const h=host();h.render('ResultItemTest',{x:school,onChoose(){},onSuccessor(){},onFindLabs(){},onFindFaculty(){},allowDirectoryChoice:true,library:true});
 const origin=h.find(n=>typeof n.type==='function'&&n.type.name==='OfficialSource');
 const link=origin.type(origin.props);eq([link.props.href,txt(link)],[A.siteUrl,'学校官网 · zero.example.edu'],'the school card shows the real university homepage with its domain');
 ok(h.text.includes('大学资料卡')&&h.text.includes('校方来源'),'school is presented as a reference card with a distinct source');
}
for(const kind of ['jp_school','jp_lab']){
 const item=kind==='jp_school'?school:{kind,id:'old-lab',rev:7,state:'active',data:{name:'Pinned laboratory',university:A.name,schoolCode:A.code,cardKind:'lab'}};
 const h=host({presetItem:item}),props={go:h.go,preset:{kind,id:item.id,rev:7},outreach:false,initialKind:'jp_school'};
 h.render('JapanStartTest',props);await flush();h.render('JapanStartTest',props);
 const tasks=h.all(n=>n.type==='input'&&n.props.name==='uj-task');eq(tasks.length,3,'actual start form is available after fixed-version selection');tasks[1].props.onChange();h.render('JapanStartTest',props);await h.runTimers();h.render('JapanStartTest',props);
 const preview=h.calls.find(x=>x.path==='/japan/preview');eq(preview.body.refs,[{kind,id:item.id,rev:7}],'actual preview keeps fixed '+kind+' revision');
 h.button('建立写作任务').props.onClick();await flush();const started=h.calls.find(x=>x.path==='/japan/start');eq(started.body.refs,[{kind,id:item.id,rev:7}],'actual start request keeps fixed '+kind+' revision');eq(h.route,'#/japan/plan/synthetic-started','successful synthetic start still opens its actual task');
}
{
 const oldQuery=new URLSearchParams({kind:'jp_school',limit:'20',offset:'0',q:'saved keyword',has:'skill'}).toString();
 const h=host({discoveryState:{query:oldQuery,q:'saved keyword'}});
 const props={library:true,objectDirectory:true,allowFaculty:true,onChoose(){}};
 h.render('Finder',props);
 eq([h.query.get('has'),h.query.get('q')],[null,'saved keyword'],'saved Skill-only search can now show plain object records and still keeps the submitted keyword');
 h.button('研究室').props.onClick();h.render('Finder',props);
 eq([h.query.get('has'),h.query.get('lkind')],[null,'lab'],'object lab search continues to include unbundled records');
}
{
 const h=host(),action='用这份 Skill 创作',chosen=[];
 const props={library:true,pickSkill:true,allowDirectoryChoice:false,label:action,onChoose:r=>chosen.push(r),onSuccessor(){},onFindLabs(){},onFindFaculty(){}};
 h.render('Finder',{...props,allowFaculty:true});eq(h.query.get('has'),'skill','creator search still requires a real attached Skill');
 h.render('ResultItemTest',{...props,x:school});ok(!h.button(action),'a bare object cannot be used as a Skill to create a method');
 h.render('ResultItemTest',{...props,x:{...school,data:{...school.data,skill:{id:'attached-method',version:'1'}}}});
 h.button(action).props.onClick();eq([chosen[0].kind,chosen[0].id,chosen[0].rev],['jp_school',A.code,7],'creator explicitly chooses the attached Skill at the recorded revision');
 const inspect='查看资料与准备入口';h.render('ResultItemTest',{...props,pickSkill:false,objectDirectory:true,label:inspect,x:school});
 h.button(inspect).props.onClick();eq(chosen.length,2,'the same plain school can be inspected and selected as an application target');
}
for(const initialMethodId of [undefined,'unlisted',method.id]){
 const h=host(),props={go:h.go,initialMethodId},render=()=>h.render('OwnStartPage',props);
 render();
 const selected=h.find(n=>n.type==='input'&&n.props.name==='uj-method');eq(selected.props.checked,initialMethodId===method.id,'only a real method is preselected');
 h.find(n=>n.type==='input'&&n.props.maxLength===160).props.onChange({target:{value:'本人填写的周报'}});
 render();
 const start=h.button('开始');eq(start.props.disabled,initialMethodId!==method.id,'starting requires an actual selected catalogue method');
 eq(h.calls.length,0,'opening the method or adding a title cannot create a plan');
 start.props.onClick();await flush();
 if(initialMethodId===method.id){
  const request=h.calls[0];eq([request.method,request.path,request.body.methodId,request.body.title,h.route],['POST','/guidance/with-method',method.id,'本人填写的周报','#/act/own-test'],'explicit start uses the verified method and user’s title');
 }else eq(h.calls.length,0,'even invoking the start handler cannot create a plan with an absent or unknown method');
}
console.log(JSON.stringify({passed:true,checks,realNetworkRequests:0,realProviderCalls:0,productionWrites:0}));
