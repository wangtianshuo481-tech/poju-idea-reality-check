import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as jsx from 'react/jsx-runtime';
import { serviceRecoveryFixture } from './service-recovery-fixture.mjs';
import * as operations from '../../lib/unified/operations.ts';
import * as recovery from '../../lib/unified/service-recovery.ts';

const {host, accounts, request, task} = await serviceRecoveryFixture();
const endpoint = '/operations/service-issues';
const networkError = () => Object.assign(new Error('Synthetic connection closed'),{code:'NETWORK',status:0});
const children = root => Array.isArray(root) ? root.flatMap(children) : root && typeof root==='object' ? [root,...children(root.props?.children)] : [];
const text = node => Array.isArray(node)?node.map(text).join(''):node && typeof node==='object'?text(node.props?.children):String(node??'');
const flush = () => new Promise(resolve=>setImmediate(resolve));
async function until(test) {const start=Date.now();while(!test()){assert.ok(Date.now()-start<4000,'component operation timed out');await flush();}}
function storage() {const values=new Map();return {getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,String(v)),removeItem:k=>values.delete(k),key:i=>[...values.keys()][i]??null,get length(){return values.size;}};}

// Run the production component, writer and local operation journal. The small hook
// fixture exposes their real event callbacks and deliberately drops one HTTP result.
function component(owner, dispatch, localStorage, onRecorded) {
  let cursor=0, state=[], effects=[], tree;
  const hooks={
    useState(initial){const i=cursor++;if(!(i in state))state[i]=typeof initial==='function'?initial():initial;return[state[i],next=>{state[i]=typeof next==='function'?next(state[i]):next;}];},
    useRef(initial){const i=cursor++;return state[i]??={current:initial};},
    useEffect(fn,deps){const i=cursor++;const prior=state[i];if(!prior||!deps.every((v,n)=>Object.is(prior[n],v))){state[i]=deps;effects.push(fn);}},
    useId(){return 'control-'+cursor++;},
  };
  const api={localDraftScope:(kind,id)=>['poju',kind,owner,'real',id].join(':'),newKey:()=>crypto.randomUUID(),u:dispatch};
  const moduleMap={react:hooks,'react/jsx-runtime':jsx,'./u-api':api,'./u-kit':{ErrorBox(){},Loading(){},When(){}},'../poju/poju-i18n':{t:x=>x,tx:x=>x},'../../lib/unified/operations':operations,'../../lib/unified/service-recovery':recovery,'./u-service-recovery.css':{}};
  for(const fname of ['u-operation-journal.ts','u-shelf-write.ts','u-service-recovery.tsx']){
    const src=readFileSync(new URL('../../components/unified/'+fname,import.meta.url),'utf8');
    const js=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
    const out={};
    const run=vm.runInNewContext('(function(require,exports){'+js+'})',{localStorage,crypto,TextEncoder,URLSearchParams,Date,console});
    run(name=>{assert.ok(name in moduleMap,'unexpected component dependency '+name);return moduleMap[name];},out);
    moduleMap['./'+fname.replace(/\.tsx?$/,'')]=out;
  }
  const render=()=>{cursor=0;effects=[];tree=moduleMap['./u-service-recovery'].ServiceIssueForm({reason:'usage_unconfirmed',thread:task.thread,onRecorded});for(const effect of effects)effect();return tree;};
  const element=type=>children(tree).find(n=>n.type===type);
  const button=label=>children(tree).find(n=>n.type==='button'&&text(n)===label);
  render();render();
  return{render,element,button,text:()=>text(tree),submit(){element('form').props.onSubmit({preventDefault(){}});}};
}

try {
  for(const lost of ['before-dispatch','after-commit']){
    const owner=accounts.unknown;
    const initialIds=(await request(owner,'GET',endpoint)).items.map(row=>row.id);
    const note='合成用量记录核对 '+lost;
    const saved=[],requests=[],store=storage();let done=0;
    const dispatch=async(method,path,body,options={})=>{
      requests.push({method,path,body:structuredClone(body),key:options.idem});
      try{
        const firstPost=method==='POST'&&requests.filter(r=>r.method==='POST').length===1;
        if(firstPost&&lost==='before-dispatch')throw networkError();
        const result=await request(owner,method,path,body,options);
        if(firstPost)throw networkError();
        return result;
      }finally{done++;}
    };
    const form=component(owner,dispatch,store,id=>saved.push(id));
    form.button('记录服务问题').props.onClick();form.render();
    form.element('textarea').props.onChange({target:{value:note}});form.render();
    form.submit();await until(()=>done===1);await flush();form.render();
    assert.deepEqual(saved,[],'a disconnected submission cannot show a confirmation ID');
    assert.match(form.text(),/上次记录结果尚未确认/);
    assert.equal(requests.filter(x=>x.method==='POST').length,1);
    const resumed=component(owner,dispatch,store,id=>saved.push(id));
    assert.ok(resumed.button('核对原回执'),'the same browser can resume after reloading');
    assert.equal(requests.length,1,'reopening does not send a second POST');
    resumed.button('核对原回执').props.onClick();await until(()=>done===2);await flush();resumed.render();
    const key=new URL('https://fixture.test'+requests[1].path).searchParams.get('key');
    assert.equal(requests[1].method,'GET');assert.equal(key,requests[0].key);
    assert.equal(requests.filter(r=>r.method==='POST').length,1,'receipt lookup is read-only');
    const freshIssues=async()=>(await request(owner,'GET',endpoint)).items.filter(row=>!initialIds.includes(row.id));
    let items=await freshIssues();
    if(lost==='before-dispatch'){
      assert.deepEqual(saved,[]);assert.deepEqual(items,[]);assert.match(resumed.text(),/暂未查到原回执/);
      assert.equal(requests.length,2,'not found never automatically resubmits');
      assert.equal(resumed.button('用原请求再次记录'),undefined,'unknown results never offer another submission');
      resumed.button('再次核对原回执').props.onClick();await until(()=>done===3);await flush();resumed.render();
      assert.equal(requests[2].method,'GET','a repeated confirmation only reads the original receipt');
      assert.equal(new URL('https://fixture.test'+requests[2].path).searchParams.get('key'),requests[0].key,'the lookup retains the original operation key');
      items=await freshIssues();
      assert.equal(items.length,0);assert.deepEqual(saved,[]);assert.equal(requests.filter(r=>r.method==='POST').length,1);
    }else{
      assert.deepEqual(saved,[items[0].id]);assert.equal(items.length,1);
      assert.equal(items[0].note,note);
    }
  }
  console.log(JSON.stringify({cases:['before-dispatch','after-commit'],actualReactHandlers:true,realOperationJournal:true,realProviderCalls:0}));
}finally{host.cleanup();}
