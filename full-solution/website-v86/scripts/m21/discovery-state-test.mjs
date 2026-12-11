// Session-only discovery controls, exercised through the actual hook. No browser, network or production writes.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
let checks=0;
const plain=value=>JSON.parse(JSON.stringify(value));
const eq=(actual,expected,message)=>{assert.deepEqual(plain(actual),plain(expected),message);checks++;};
const ok=(value,message)=>{assert.ok(value,message);checks++;};
const defaults=()=>({kind:'jp_school',q:'',pref:'',ownership:'',ev:'',offset:0,pageSize:20,scopeSchool:null,cluster:'',facultyEvidence:'',query:'kind=jp_school&limit=20&offset=0'});
const saved=()=>({...defaults(),kind:'lab',q:'未提交的新关键词',offset:20,scopeSchool:{code:'F101110100010',name:'北海道大学',siteUrl:'https://www.hokudai.ac.jp/'},query:'kind=jp_lab&limit=20&offset=20&lkind=lab&school=F101110100010&q=photons'});
function host({storage=new Map(),owner='owner-a',space='real',product=null,storageMode='normal'}={}){
 const state={owner,space,product,language:'zh'},values=[],refs=[],effects=[],callbacks=[];let si=0,ri=0,ei=0,ci=0,view,readCount=0,writeCount=0;
 const key=()=>`poju:catalogue-discovery:${state.owner??'unselected'}:${state.space}:session:${state.product??'all'}`;
 const store={getItem(k){readCount++;if(storageMode==='throw')throw Error('blocked storage');return storage.get(k)??null;},setItem(k,v){writeCount++;if(storageMode==='throw')throw Error('full storage');storage.set(k,v);}};
 const React={useState(initial){const i=si++;if(!(i in values))values[i]=typeof initial==='function'?initial():initial;return[values[i],next=>values[i]=typeof next==='function'?next(values[i]):next];},useRef(initial){return refs[ri++]??={current:initial};},useEffect(fn,deps){const i=ei++;if(!effects[i]||deps.some((d,j)=>!Object.is(d,effects[i].deps[j])))effects[i]={fn,deps,pending:true};},useCallback(fn,deps){const i=ci++;if(!callbacks[i]||deps.some((d,j)=>!Object.is(d,callbacks[i].deps[j])))callbacks[i]={fn,deps};return callbacks[i].fn;}};
 const module={exports:{}},context={URL,URLSearchParams,sessionStorage:store};
 const source=ts.transpileModule(readFileSync(new URL('../../components/unified/u-catalogue-discovery-state.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 vm.runInNewContext('(function(require,module,exports){'+source+'})',context)(name=>name==='react'?React:name.endsWith('u-api')?{currentProduct:()=>state.product,localDraftScope:(kind,id)=>`poju:${kind}:${state.owner??'unselected'}:${state.space}:${id}`,useSpace:()=>state.space}:null,module,module.exports);
 const flush=()=>{for(const effect of effects)if(effect.pending){effect.pending=false;effect.fn();}};
 return{api:module.exports,state,storage,store,key,flush,render({enabled=true,effects=true,initial=defaults(),restoreOnEntry=true}={}){si=ri=ei=ci=0;view=module.exports.useCatalogueDiscoveryState(initial,enabled,restoreOnEntry);if(effects)flush();return view[0];},get value(){return view[0];},get set(){return view[1];},get reads(){return readCount;},get writes(){return writeCount;}};
}
{
 const h=host(),key=h.key(),prior=saved();h.storage.set(key,JSON.stringify({version:1,state:prior}));
 eq(h.render({effects:false}),defaults(),'first client/SSR-compatible render exposes defaults, never session content');eq([h.reads,h.writes],[0,0],'render itself does not access session storage');h.flush();
 eq(h.render(),prior,'mount restores submitted query and unfinished input separately');eq(h.value.q,'未提交的新关键词','unfinished input remains visible');eq(new URLSearchParams(h.value.query).get('q'),'photons','restoring never substitutes unfinished draft text into submitted GET');
 h.state.language='ja';eq(h.render(),prior,'language change does not reset canonical discovery state');
 h.set(previous=>({...previous,q:'another unsubmitted term'}));h.render();
 eq(JSON.parse(h.storage.get(key)).state.q,'another unsubmitted term','draft is remembered after an edit');eq(new URLSearchParams(JSON.parse(h.storage.get(key)).state.query).get('q'),'photons','storing draft does not submit it');
 const remount=host({storage:h.storage});remount.render();eq(remount.render(),h.value,'a different component mount resumes exactly the saved controls');
}
{
 const h=host();h.render();h.render();h.set(saved());h.render();const aKey=h.key(),staleSet=h.set,b=defaults();b.q='owner B draft';b.query+='&q=confirmed-B';
 h.state.owner='owner-b';const bKey=h.key();h.storage.set(bKey,JSON.stringify({version:1,state:b}));
 eq(h.render({effects:false}),defaults(),'identity switch synchronously masks old controls before effects and GET hooks');
 staleSet(previous=>({...previous,q:'DO NOT LEAK A INTO B'}));h.flush();eq(h.render(),b,'new owner restores only their own entry');
 eq(JSON.parse(h.storage.get(bKey)).state,b,'old closure cannot overwrite new owner storage');eq(JSON.parse(h.storage.get(aKey)).state,saved(),'new owner never changes previous owner storage');
 const staleReal=h.set;h.state.space='demo';eq(h.render({effects:false}),defaults(),'real-to-demo switch masks real controls before effects');staleReal(saved());h.flush();eq(h.render(),defaults(),'demo begins with its own defaults');
 h.set({...defaults(),q:'demo-only'});h.render();const demoKey=h.key();h.state.product='teach';eq(h.render({effects:false}),defaults(),'product change masks previous product controls');h.flush();eq(h.render(),defaults(),'different product has a separate discovery session');
 eq(JSON.parse(h.storage.get(demoKey)).state.q,'demo-only','switching products preserves source product entry');h.state.product=null;h.render();eq(h.render().q,'demo-only','returning to product restores its own entry');
 h.state.space='real';h.render();eq(h.render(),b,'returning to real account resumes its original state');
}
{
 const h=host({owner:null});eq(h.api.catalogueDiscoverySessionKey(),null,'unselected owner cannot acquire a persistent session key');h.render();h.render();h.set(saved());h.render();eq([h.reads,h.writes],[0,0],'unselected owner never reads or writes session storage');
 eq(h.api.readCatalogueDiscoveryState('poju:catalogue-discovery:unselected:real:session:all',h.store),null,'reader rejects unselected owner key');ok(!h.api.writeCatalogueDiscoveryState('poju:catalogue-discovery:unselected:real:session:all',saved(),h.store),'writer rejects unselected owner key');
 h.state.owner='signed-in';eq(h.render({effects:false}),defaults(),'sign-in does not inherit unselected controls');h.flush();eq(h.render(),defaults(),'signed-in defaults survive initial restore');
}
{
 const h=host();h.storage.set(h.key(),JSON.stringify({version:1,state:saved()}));h.render({enabled:false});eq(h.render({enabled:false}),defaults(),'non-library Finder does not restore discovery state');h.set({...defaults(),q:'temporary'});h.render({enabled:false});eq([h.reads,h.writes],[0,0],'temporary Finder never uses session persistence');eq(JSON.parse(h.storage.get(h.key())).state,saved(),'temporary input leaves saved discovery unchanged');
}
{
 const h=host({storageMode:'throw'});h.render();eq(h.render(),defaults(),'blocked session storage safely falls back to defaults');h.set(saved());eq(h.render(),saved(),'storage failure does not prevent using the page');ok(!h.api.writeCatalogueDiscoveryState(h.key(),saved(),h.store),'quota/access failure is reported without throwing');eq(h.api.readCatalogueDiscoveryState(h.key(),null),null,'SSR without browser storage is safe');
}
{
 const h=host(),parse=h.api.parseCatalogueDiscoveryState,base=saved();eq(parse(base),base,'bounded valid state parsed without changing source identity');
 for(const [label,change] of [
  ['unknown extra result records',{items:[{secret:'not controls'}]}],['unknown state field',{token:'secret'}],['wrong kind',{kind:'all'}],['too much draft',{q:'q'.repeat(101)}],['control characters',{q:'a\nb'}],['invalid prefecture',{pref:'99'}],['invalid ownership',{ownership:'government'}],['invalid evidence',{ev:'verified'}],['negative offset',{offset:-20}],['large offset',{offset:20001}],['fractional offset',{offset:0.5}],['invalid page size',{pageSize:100}],['unknown cluster',{cluster:'private'}],['unknown faculty evidence',{facultyEvidence:'private'}],['URL instead of query',{query:'https://attacker.example/'}],['path instead of query',{query:'/ref/search?kind=jp_lab'}],['unknown GET field',{query:base.query+'&api_key=secret'}],['repeated GET field',{query:base.query+'&q=second'}],['mismatched GET kind',{query:base.query.replace('kind=jp_lab','kind=jp_faculty')}],['mismatched GET offset',{query:base.query.replace('offset=20','offset=40')}],['mismatched GET page size',{query:base.query.replace('limit=20','limit=50')}],['mismatched school',{query:base.query.replace('F101110100010','F101110100029')}],['invalid lab kind',{query:base.query.replace('lkind=lab','lkind=directory')}],['hidden stale faculty filter',{query:base.query+'&cluster=other'}],['malicious source URL',{scopeSchool:{...base.scopeSchool,siteUrl:'javascript:alert(1)'}}],['embedded credentials',{scopeSchool:{...base.scopeSchool,siteUrl:'https://user:redacted@example.com/'}}],['unknown school property',{scopeSchool:{...base.scopeSchool,headers:{Authorization:'secret'}}}],['empty school label',{scopeSchool:{...base.scopeSchool,name:'  '}}],['invalid school code',{scopeSchool:{...base.scopeSchool,code:'https://example.edu/'}}]
 ])eq(parse({...base,...change}),null,label+' rejected');
 const faculty={...defaults(),kind:'jp_faculty',scopeSchool:base.scopeSchool,cluster:'computing-information',facultyEvidence:'exact-linked-lab',query:'kind=jp_faculty&limit=20&offset=0&school=F101110100010&cluster=computing-information&facultyEvidence=exact-linked-lab'};eq(parse(faculty),faculty,'faculty subset controls accepted');
 const directory={...base,kind:'directory',query:base.query.replace('lkind=lab','lkind=directory')};eq(parse(directory),directory,'same-school directory state accepted');
 const pending={...base,q:'unsubmitted',pref:'13',ownership:'private',ev:'official-detail'};eq(parse(pending),pending,'unsubmitted filter edits need not equal the confirmed query');
 for(const raw of ['not json',JSON.stringify({version:2,state:base}),JSON.stringify({version:1,state:base,headers:{}}),'x'.repeat(7001)]){h.storage.set(h.key(),raw);eq(h.api.readCatalogueDiscoveryState(h.key(),h.store),null,'invalid storage wrapper ignored');}
 ok(!h.api.writeCatalogueDiscoveryState(h.key(),{...base,items:[]},h.store),'writer never persists extra records');
}
{
 const h=host();h.render({effects:false});h.set({...defaults(),q:'typed before mount effects'});h.flush();eq(h.render().q,'typed before mount effects','late mount restore never erases a user edit');
}
{
 const h=host();h.render({effects:false});h.state.owner='changed-before-passive-effects';h.flush();eq([h.reads,h.writes],[0,0],'stale passive effects do not access the old identity storage');
 eq(h.render(),defaults(),'new identity starts without old pending effect state');eq(h.render(),defaults(),'new identity can finish its own restore normally');
}
{
 const h=host(),key=h.key();
 h.storage.set(key,JSON.stringify({version:1,state:saved()}));
 const direct={restoreOnEntry:false,initial:{...defaults(),kind:'jp_faculty',query:'kind=jp_faculty&limit=20&offset=0'}};
 h.render(direct);
 eq(h.render(direct),direct.initial,'an explicit category opens its own complete catalogue despite a prior search');
 eq(h.reads,0,'explicit category cannot restore an unrelated account-session filter');
 h.set({...direct.initial,q:'new faculty query'});h.render(direct);
 const reopened=host({storage:h.storage});reopened.render();eq(reopened.render().q,'new faculty query','ordinary entry resumes later edits');
}
console.log(JSON.stringify({passed:true,checks,realNetworkRequests:0,productionWrites:0,realProviderCalls:0}));
