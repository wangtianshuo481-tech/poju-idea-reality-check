// Controlled React/DOM checks against the actual StudioApp functions.
// No browser, application API, provider call, production data or source rewrite.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';
import {webcrypto} from 'node:crypto';
import * as JSX from 'react/jsx-runtime';

let checks=0;
const eq=(actual,expected,message)=>{assert.deepEqual(actual,expected,message);checks++;};
const ok=(condition,message)=>{assert.ok(condition,message);checks++;};
const find=(n,p)=>{if(!n)return null;if(Array.isArray(n)){for(const child of n){const found=find(child,p);if(found)return found;}return null;}if(typeof n!=='object')return null;return p(n)?n:find(n.props?.children,p);};
const flush=()=>new Promise(resolve=>setTimeout(resolve,0));
const raw=readFileSync(new URL('./studio-app.tsx',import.meta.url),'utf8');
const ast=ts.createSourceFile('studio-app.tsx',raw,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
const actualFunctions=['Button','Field','PanelView','textDocument','DocumentInput'];
const functionSource=actualFunctions.map(name=>{const node=ast.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text===name);assert.ok(node,'actual '+name+' exists');return node.getText(ast);}).join('\n');
const compiled=ts.transpileModule(functionSource+'\nexport {PanelView};',{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText;

const nodeRequire=createRequire(import.meta.url);
const materialModule={exports:{}};vm.runInNewContext(ts.transpileModule(readFileSync(new URL('../lib/material-provenance.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{module:materialModule,exports:materialModule.exports,require:nodeRequire,crypto:webcrypto,TextEncoder,Uint8Array});
const fileModule={exports:{}};vm.runInNewContext(ts.transpileModule(readFileSync(new URL('../lib/file-text.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{module:fileModule,exports:fileModule.exports,require:name=>name==='./material-provenance'?materialModule.exports:nodeRequire(name),crypto:webcrypto,TextEncoder,Uint8Array});
function harness(){
 const states=[],refs=[],effectSlots=[],digestCalls=[],extractCalls=[],pendingDigests=[],pendingExtracts=[],blobCreated=[],blobRevoked=[];
 let si=0,ri=0,ei=0,pendingEffects=[],digestMode='defer';
 class Node {
  constructor(name){this.name=name;this.tagName='BUTTON';this.parentElement=null;this.hidden=false;this.attributes=new Map();this.children=[];this.rects=[{}];this.isConnected=true;this.focusCount=0;}
  append(node){this.children.push(node);node.parentElement=this;return node;}
  contains(node){return this===node||this.children.some(child=>child.contains(node));}
  closest(selector){if(selector.includes('[inert]')&&(this.hidden||this.attributes.has('inert')))return this;return this.parentElement?.closest(selector)??null;}
  hasAttribute(name){return this.attributes.has(name);}
  getAttribute(name){return this.attributes.get(name)??null;}
  getClientRects(){return this.rects;}
  querySelector(selector){return selector==='summary'?this.children.find(n=>n.tagName==='SUMMARY')??null:null;}
  querySelectorAll(){return this.focusableNodes??[];}
  focus(){document.activeElement=this;this.focusCount++;}
 }
 const handlers=new Map();
 const document={activeElement:null,body:new Node('body'),dialogs:[],navigationNodes:[],querySelectorAll(selector){return selector?.includes('#workspace-navigation')?this.navigationNodes:this.dialogs;},addEventListener(type,fn){if(!handlers.has(type))handlers.set(type,new Set());handlers.get(type).add(fn);},removeEventListener(type,fn){handlers.get(type)?.delete(fn);}};
 const context={exports:{},TextEncoder,Date,Uint8Array,Promise,Node,document,console,URL:{createObjectURL(file){const url='blob:synthetic-'+file.name;blobCreated.push(url);return url;},revokeObjectURL(url){blobRevoked.push(url);}},
  uid:()=>webcrypto.randomUUID(),
  crypto:{subtle:{digest:async(algorithm,input)=>{digestCalls.push({algorithm,text:new TextDecoder().decode(input)});if(digestMode==='immediate')return webcrypto.subtle.digest(algorithm,input);return await new Promise((resolve,reject)=>pendingDigests.push({resolve:()=>webcrypto.subtle.digest(algorithm,input).then(resolve,reject),reject}));}}},
  useState(initial){const i=si++;if(!(i in states))states[i]=typeof initial==='function'?initial():initial;return[states[i],value=>states[i]=typeof value==='function'?value(states[i]):value];},
  useRef(initial){const i=ri++;if(!(i in refs))refs[i]={current:initial};return refs[i];},
  useEffect(fn,deps){const i=ei++,old=effectSlots[i];if(!old||!deps||!old.deps||deps.length!==old.deps.length||deps.some((x,n)=>!Object.is(x,old.deps[n])))pendingEffects.push({i,fn,deps});},
  FileText:'FileText',X:'X',Upload:'Upload',
  require(name){if(name==='react/jsx-runtime')return JSX;if(name==='../lib/file-text')return {selectPdfSegments:fileModule.exports.selectPdfSegments,extractFileDocument:async file=>{extractCalls.push(file);if(file.deferred)return {format:'text',text:await new Promise((resolve,reject)=>pendingExtracts.push({resolve,reject}))};return file.mockPdf?{format:'pdf',pdf:file.mockPdf,text:file.mockPdf.pages.map(page=>page.text).join('\n\n')}:{format:'text',text:file.mockText};}};if(name==='../lib/material-provenance')return materialModule.exports;throw new Error('Unexpected dependency '+name);}
 };
 vm.runInNewContext(compiled,context,{filename:'actual-studio-app-functions.js'});
 return{states,refs,digestCalls,extractCalls,blobCreated,blobRevoked,document,Node,handlers,exports:context.exports,
  setDigestMode:mode=>digestMode=mode,
  render(name,props){si=0;ri=0;ei=0;pendingEffects=[];return context.exports[name](props);},
  commit(){const effects=pendingEffects;pendingEffects=[];for(const {i,fn,deps}of effects){effectSlots[i]?.cleanup?.();effectSlots[i]={deps,cleanup:fn()};}},
  cleanup(){for(const effect of effectSlots)effect?.cleanup?.();effectSlots.length=0;},
  async finishDigest(){assert.ok(pendingDigests.length,'a real function digest is pending');await pendingDigests.shift().resolve();await flush();},
  async rejectDigest(){assert.ok(pendingDigests.length);pendingDigests.shift().reject(new Error('合成摘要失败'));await flush();},
  async finishExtract(text){assert.ok(pendingExtracts.length);pendingExtracts.shift().resolve(text);await flush();},
  dispatch(type,fields={}){const event={prevented:false,stopped:false,preventDefault(){this.prevented=true;},stopPropagation(){this.stopped=true;},...fields};for(const listener of handlers.get(type)??[])listener(event);return event;}
 };
}
const fileInput=tree=>find(tree,n=>n.type==='input'&&n.props.type==='file');
const confirmButton=tree=>find(tree,n=>n.type?.name==='Button'&&n.props.primary);
const cancelButton=tree=>find(tree,n=>n.type?.name==='Button'&&n.props.children==='取消导入');
const sample='退出虚构以后，本条仍保留否定：我不喜欢噪声。';
async function documentHarness(documents=[]){
 const h=harness(),changes=[],props={documents,onChange:value=>changes.push(value)};
 let tree=h.render('DocumentInput',props);h.commit();
 fileInput(tree).props.onChange({target:{files:[{name:'完整.txt',size:128,mockText:sample}],value:'original-file'}});
 await flush();tree=h.render('DocumentInput',props);h.commit();
 return{...h,props,changes,getTree:()=>h.render('DocumentInput',props),tree};
}

// The actual extract handler and textDocument digest run; only file decoding and
// digest scheduling are controlled so late completion is reproducible.
{
 const h=await documentHarness(),tree=h.getTree();
 eq(h.extractCalls.length,1,'one supported file triggers one local extraction');
 eq(tree.props['data-unsaved'],'true','unconfirmed extracted text is visibly unsaved');
 confirmButton(tree).props.onClick();confirmButton(tree).props.onClick();
 eq(h.digestCalls.length,1,'same rendered confirmation cannot start two digests');
 eq(h.digestCalls[0].text,sample,'actual textDocument hashes the full original negation');
 let current=h.getTree();eq(current.props['aria-busy'],true,'confirmation reports busy');
 eq(find(current,n=>n.type==='textarea').props.disabled,true,'pending confirmation freezes the text being hashed');
 await h.finishDigest();current=h.getTree();eq(h.changes.length,1,'one resolved digest adds one document');
 const saved=h.changes[0][0];eq(saved.text,sample,'full text survives confirmation');eq(saved.characters,sample.length,'character count reflects full text');eq(saved.hash.length,64,'actual SHA-256 is retained');eq(saved.origin,'owner_confirmed_text','origin remains owner-confirmed');
 eq(current.props['data-unsaved'],undefined,'confirmed queue has no pending extraction marker');eq(current.props['aria-busy'],false,'resolved confirmation releases busy');
}
{
 const h=await documentHarness(),tree=h.getTree();confirmButton(tree).props.onClick();cancelButton(h.getTree()).props.onClick();await h.finishDigest();
 eq(h.changes.length,0,'cancel before digest completion cannot submit');eq(h.states[0],null,'cancel leaves no extracted pending value');eq(h.getTree().props['aria-busy'],false,'cancel releases confirmation busy');
}
{
 const old={id:'old',name:'old.txt',text:'旧片段',hash:'old-hash',characters:3};const h=await documentHarness([old]);confirmButton(h.getTree()).props.onClick();
 find(h.getTree(),n=>n.props?.['aria-label']==='移除old.txt').props.onClick();await h.finishDigest();
 eq(h.changes.length,1,'removal is the only submitted list change');eq(h.changes[0].length,0,'late digest cannot restore a removed item or append stale document');eq(h.getTree().props['aria-busy'],false,'removal releases confirmation lease');
}
{
 const h=await documentHarness();confirmButton(h.getTree()).props.onClick();h.cleanup();await h.finishDigest();eq(h.changes.length,0,'unmounted DocumentInput cannot submit after hashing');
}
{
 const h=await documentHarness();confirmButton(h.getTree()).props.onClick();h.props.documents=[{id:'other',name:'其他.txt',hash:'other'}];h.getTree();await h.finishDigest();
 eq(h.changes.length,0,'new parent list cannot be overwritten by old confirmation');ok(h.states[1].includes('清单已改变'),'current list mismatch explains that the document was not added');
}
{
 const h=await documentHarness();confirmButton(h.getTree()).props.onClick();await h.rejectDigest();
 eq(h.changes.length,0,'digest failure cannot add a document');eq(h.states[0].text,sample,'digest failure retains the complete editable original');eq(h.getTree().props['aria-busy'],false,'digest failure releases busy');ok(h.states[1].includes('合成摘要失败'),'digest error is visible');
}
{
 const h=harness(),changes=[],props={documents:[],onChange:value=>changes.push(value)};let tree=h.render('DocumentInput',props);h.commit();
 const target={files:[{name:'slow.txt',size:128,deferred:true}],value:'slow'};fileInput(tree).props.onChange({target});await flush();tree=h.render('DocumentInput',props);
 eq(tree.props['data-unsaved'],'true','in-flight extraction is dirty');eq(tree.props['aria-busy'],true,'in-flight extraction is busy');eq(target.value,'','file chooser is reset without retaining a raw-file value');
 find(tree,n=>n.type?.name==='Button'&&n.props.children==='取消读取').props.onClick();await h.finishExtract('迟到提取不得复活');tree=h.render('DocumentInput',props);
 eq(h.states[0],null,'cancelled extraction cannot resurrect pending text');eq(tree.props['aria-busy'],false,'cancelled extraction stays stopped');eq(changes.length,0,'local extraction never writes to application state by itself');
}
{
 const h=harness(),props={documents:[],onChange(){throw new Error('must not change');}};let tree=h.render('DocumentInput',props);h.commit();
 fileInput(tree).props.onChange({target:{files:[{name:'too-big.txt',size:2*1024*1024+1,mockText:'不读取'}],value:'x'}});await flush();
 eq(h.extractCalls.length,0,'oversized raw files are not decoded');ok(h.states[1].includes('2MiB'),'size limit explains failure');
}
{
 const h=await documentHarness();let tree=h.getTree();find(tree,n=>n.type==='textarea').props.onChange({target:{value:'字'.repeat(4001)}});tree=h.getTree();
 eq(confirmButton(tree).props.disabled,true,'4001 characters cannot be confirmed');confirmButton(tree).props.onClick();await flush();
 eq(h.digestCalls.length,0,'strict textDocument rejects oversized text before hashing');eq(h.changes.length,0,'oversized text is not added');ok(h.states[1].includes('4000'),'strict actual helper reports the bound');
}

// Empty title never consumes the confirmed text or passes it into a rejecting queue.
{
 const h=await documentHarness();let tree=h.getTree();find(tree,n=>n.type==='input'&&n.props.maxLength===180).props.onChange({target:{value:'   '}});tree=h.getTree();eq(confirmButton(tree).props.disabled,true,'empty title blocks confirmation');confirmButton(tree).props.onClick();await flush();eq(h.changes.length,0);eq(h.states[0].text,sample,'invalid title retains full pending text');ok(h.states[1].includes('标题'),'title failure is explained');
}

// PDF-aware confirmation uses actual selectPdfSegments/strict provenance helpers;
// only decoded pages are synthetic here. Actual PDF.js bytes are covered separately.
const pageText='第一页：不接受周末。研究计划仍未确定。';
const mockPdf={fileHash:'a'.repeat(64),parserVersion:'synthetic-ui',pageCount:3,pages:[{page:1,status:'text',characters:pageText.length,textHash:await materialModule.exports.provenanceTextHash(pageText),text:pageText},{page:2,status:'empty',characters:0,text:''},{page:3,status:'failed',characters:0,text:''}]};
async function pdfHarness(pdf=mockPdf){const h=harness(),changes=[],props={documents:[],onChange:value=>changes.push(value)};let tree=h.render('DocumentInput',props);h.commit();fileInput(tree).props.onChange({target:{files:[{name:'合成.pdf',size:256,mockPdf:pdf}],value:'original'}});await flush();tree=h.render('DocumentInput',props);h.commit();return {...h,props,changes,getTree:()=>h.render('DocumentInput',props),tree};}
{
 const h=await pdfHarness();let tree=h.getTree();eq(h.states[0].text,'','PDF pages are not automatically selected');eq(confirmButton(tree).props.disabled,true,'no page selection cannot be confirmed');ok(find(tree,n=>n.props?.['aria-label']==='PDF页段选择'),'PDF presents a page selection workspace');eq(find(tree,n=>n.type==='a').props.href,'blob:synthetic-合成.pdf','original opens only local temporary object URL');eq(h.blobCreated.length,1);eq(find(tree,n=>n.props?.['aria-label']==='选择PDF第2页全部文字'),null,'scan page cannot be selected as text');
 const start=pageText.indexOf('不接受'),end=pageText.indexOf('研究');find(tree,n=>n.props?.['aria-label']==='PDF第1页提取文字').props.onSelect({currentTarget:{selectionStart:start,selectionEnd:end}});tree=h.getTree();find(tree,n=>n.type?.name==='Button'&&n.props.children==='只使用本页中选中的文字').props.onClick();tree=h.getTree();eq(h.states[0].text,'不接受周末。','only explicit selection is preserved');eq(find(tree,n=>n.type==='textarea'&&!n.props['aria-label']).props.readOnly,true,'page-mapped text cannot be silently edited');confirmButton(tree).props.onClick();for(let i=0;i<8&&!h.digestCalls.length;i++)await flush();eq(h.digestCalls.length,1);await h.finishDigest();eq(h.changes.length,1);const saved=h.changes[0][0];eq(saved.text,'不接受周末。');eq(saved.provenance.segments[0].start,start);eq(saved.provenance.segments[0].end,end);eq(saved.provenance.pages.map(page=>page.status),['text','empty','failed']);await materialModule.exports.validateMaterialProvenance(saved.text,saved.provenance);checks++;eq(h.blobRevoked,['blob:synthetic-合成.pdf'],'confirmation revokes the temporary original-file link');eq(h.getTree().props['data-unsaved'],undefined);
}
{
 const h=await pdfHarness();let tree=h.getTree();find(tree,n=>n.props?.['aria-label']==='选择PDF第1页全部文字').props.onChange({target:{checked:true}});tree=h.getTree();eq(h.states[0].text,pageText);find(tree,n=>n.type?.name==='Button'&&n.props.children==='改成自己的笔记，不保留原页码映射').props.onClick();tree=h.getTree();eq(h.states[0].pdf,undefined,'converting to notes explicitly discards page mapping');eq(find(tree,n=>n.type==='textarea').props.readOnly,false);h.setDigestMode('immediate');confirmButton(tree).props.onClick();await flush();eq(h.changes.length,1);eq(h.changes[0][0].provenance,undefined,'edited notes cannot retain original PDF page claims');eq(h.blobRevoked.length,1);
}
{
 const scan={...mockPdf,pageCount:1,pages:[{page:1,status:'empty',characters:0,text:''}]};const h=await pdfHarness(scan);eq(confirmButton(h.getTree()).props.disabled,true,'scan-only PDF never becomes a confirmed empty material');cancelButton(h.getTree()).props.onClick();eq(h.changes.length,0);eq(h.states[0],null);eq(h.blobRevoked.length,1,'cancel revokes original-file link');
}
{
 const h=await pdfHarness();h.cleanup();eq(h.blobRevoked.length,1,'unmount revokes original-file link');
}

// Controlled DOM contract checks. These prove handler behavior and effect
// stability; they do not claim real-browser keyboard or assistive-technology QA.
{
 const h=harness(),{Node,document}=h,prior=new Node('original-trigger'),dialog=new Node('dialog');dialog.tagName='SECTION';
 const first=dialog.append(new Node('close')),last=dialog.append(new Node('save'));
 const hidden=dialog.append(new Node('hidden'));hidden.hidden=true;
 const zero=dialog.append(new Node('css-hidden'));zero.rects=[];
 const inert=dialog.append(new Node('inert'));inert.attributes.set('inert','');
 const details=dialog.append(new Node('closed-details'));details.tagName='DETAILS';
 const summary=details.append(new Node('summary'));summary.tagName='SUMMARY';
 const hiddenDetail=details.append(new Node('closed-detail-button'));
 dialog.focusableNodes=[first,summary,hiddenDetail,hidden,zero,inert,last];document.activeElement=prior;document.dialogs=[dialog];
 let oldCloses=0,newCloses=0;
 let tree=h.render('PanelView',{title:'受控面板',children:'body',onClose:()=>oldCloses++});
 eq(find(tree,n=>n.props?.className==='st-panel-shade').props.tabIndex,-1,'backdrop is not a tab stop');
 h.refs[0].current=dialog;h.commit();eq(document.activeElement,first,'initial focus enters the actual dialog');
 document.activeElement=dialog;let event=h.dispatch('keydown',{key:'Tab',shiftKey:true});eq(document.activeElement,last,'initial section ShiftTab wraps to the last visible target');eq(event.prevented,true,'initial ShiftTab prevents escape');
 document.activeElement=first;h.dispatch('keydown',{key:'Tab',shiftKey:true});eq(document.activeElement,last,'first ShiftTab skips closed and hidden detail targets');
 document.activeElement=last;h.dispatch('keydown',{key:'Tab',shiftKey:false});eq(document.activeElement,first,'last Tab wraps to first');
 document.activeElement=hiddenDetail;h.dispatch('keydown',{key:'Tab',shiftKey:true});eq(document.activeElement,last,'a hidden closed-details target is not considered a valid focus stop');
 document.activeElement=summary;event=h.dispatch('keydown',{key:'Tab',shiftKey:false});eq(event.prevented,false,'closed details summary itself remains reachable');
 document.activeElement=last;const focuses=first.focusCount;tree=h.render('PanelView',{title:'受控面板',children:'new body',onClose:()=>newCloses++});h.commit();
 eq(document.activeElement,last,'parent refresh does not steal cursor/focus');eq(first.focusCount,focuses,'stable effect does not refocus its first control');
 tree=h.render('PanelView',{title:'另一个模块',children:'new module',onClose:()=>newCloses++});h.commit();eq(document.activeElement,first,'a different module moves focus into its new panel');
 event=h.dispatch('keydown',{key:'Escape'});eq(newCloses,1,'Escape invokes latest onClose callback');eq(oldCloses,0,'Escape never invokes stale callback');eq(event.prevented,true,'Escape is consumed by current top dialog');
 const another=new Node('another-dialog');document.dialogs=[dialog,another];h.dispatch('keydown',{key:'Escape'});eq(newCloses,1,'a covered dialog cannot close under the top modal');
 document.dialogs=[dialog];h.dispatch('focusin',{target:prior});eq(document.activeElement,first,'focus outside top dialog returns to visible content');
 // Model DOM removal and the deferred focus handoff used by page workspaces.
 document.navigationNodes=[prior];document.dialogs=[];const disconnect=node=>{node.isConnected=false;for(const child of node.children)disconnect(child);};disconnect(dialog);document.activeElement=document.body;h.cleanup();await flush();eq(document.activeElement,prior,'closing restores a connected visible navigation fallback after module changes');eq(h.handlers.get('keydown').size,0,'keyboard listener is removed');eq(h.handlers.get('focusin').size,0,'focus listener is removed');
}
console.log(JSON.stringify({checks,scope:'Actual StudioApp DocumentInput and PanelView controlled React/DOM; zero API/provider, not browser QA'}));
