// Interface languages (2026-11-11): finds the Chinese text in the page code and in server messages, and loads the
// catalog, so that scripts/b33/i18n-test.mjs can check that nothing shown to the owner is left untranslated.
// Usage: node scripts/b33/i18n-scan.mjs [file …]   prints what is still missing (all covered files when none given).
import ts from 'typescript';
import {readFileSync,readdirSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {join,resolve,dirname,relative} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

export const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const HAN=/[㐀-鿿]/;

/** Page code shown in the 破局AI app. `file#Name` covers only that top-level declaration of a shared file. */
export const UI_FILES=[
 ...readdirSync(join(root,'components/poju')).filter(f=>/\.tsx?$/.test(f)&&f!=='poju-i18n.tsx').map(f=>'components/poju/'+f),
 'components/file-export.tsx','components/response-text.tsx','components/temporary-task-materials.tsx','components/task-method-picker.tsx',
 'components/studio-app.tsx#DocumentInput',
 'lib/product-types.ts','lib/decision-types.ts','lib/coach-types.ts','lib/teach-types.ts',
 'lib/task-navigator-types.ts#DIAGNOSIS_LABELS','lib/guidance-types.ts#GUIDANCE_ROLES',
 // Unified workspace (2026-11-12): its pages, the method registry and the next-step lines of its errors.
 ...readdirSync(join(root,'components/unified')).filter(f=>/.tsx?$/.test(f)).map(f=>'components/unified/'+f),
 'lib/unified/methods.ts#METHODS','lib/unified/errors.ts#NEXT_STEP',
 // The three separate products (2026-11-13): their shells, homes and the chooser.
 ...readdirSync(join(root,'components/products')).filter(f=>/[.]tsx?$/.test(f)).map(f=>'components/products/'+f),
 'lib/rule-check-types.ts#RULE_TOPIC_LABELS','lib/rule-check-types.ts#RULE_SOURCE_KIND_LABELS','lib/rule-check-types.ts#RULE_VERDICT_LABELS','lib/rule-check-types.ts#RULE_CHECK_STATUS_LABELS',
];
/** Server code whose error messages reach the page. */
export const SERVER_FILES=[
 ...readdirSync(join(root,'lib/server')).filter(f=>f.endsWith('.ts')).map(f=>'lib/server/'+f),
 ...readdirSync(join(root,'lib')).filter(f=>f.endsWith('.ts')).map(f=>'lib/'+f),
 ...readdirSync(join(root,'lib/server/unified')).filter(f=>f.endsWith('.ts')).map(f=>'lib/server/unified/'+f),
 ...readdirSync(join(root,'lib/unified')).filter(f=>f.endsWith('.ts')).map(f=>'lib/unified/'+f),
 'app/api/[[...path]]/route.ts',
];

function parse(file){const [path,only]=file.split('#');const text=readFileSync(join(root,path),'utf8');return {path,only,sf:ts.createSourceFile(path,text,ts.ScriptTarget.Latest,true,path.endsWith('x')?ts.ScriptKind.TSX:ts.ScriptKind.TS)};}
function topLevel(sf,only){if(!only)return [sf];return sf.statements.filter(s=>(ts.isFunctionDeclaration(s)&&s.name?.text===only)||(ts.isVariableStatement(s)&&s.declarationList.declarations.some(d=>d.name.getText(sf)===only)));}
const calleeName=n=>{const e=n.expression;return ts.isIdentifier(e)?e.text:ts.isPropertyAccessExpression(e)?e.name.text:'';};
const lineOf=(sf,n)=>sf.getLineAndCharacterOfPosition(n.getStart(sf)).line+1;
/** A template's text with each `${…}` as `{}`. */
const shape=n=>ts.isNoSubstitutionTemplateLiteral(n)?n.text:n.head.text+n.templateSpans.map(s=>'{}'+s.literal.text).join('');
/** Catalog key with each `{name}` / `{n:a|b}` as `{}`. */
export const keyShape=k=>k.replace(/\{\w+(?::[^{}]*)?\}/g,'{}');

/** Chinese text in page code: string literals (must be catalog keys), JSX text and templates (must go through t()). */
export function scanUI(file){
 const {path,only,sf}=parse(file);const out={literals:[],jsx:[],templates:[]};
 const walk=n=>{
  if(ts.isImportDeclaration(n)||ts.isExportDeclaration(n))return;
  if(ts.isCallExpression(n)&&calleeName(n)==='keep')return;
  if(ts.isNewExpression(n)&&ts.isIdentifier(n.expression)&&n.expression.text==='RegExp')return;
  if((ts.isStringLiteral(n)||ts.isNoSubstitutionTemplateLiteral(n))&&HAN.test(n.text))out.literals.push({text:n.text,line:lineOf(sf,n)});
  else if(ts.isTemplateExpression(n)&&HAN.test(shape(n)))out.templates.push({text:shape(n),line:lineOf(sf,n)});
  else if(ts.isJsxText(n)&&HAN.test(n.text))out.jsx.push({text:n.text.trim(),line:lineOf(sf,n)});
  ts.forEachChild(n,walk);
 };
 for(const s of topLevel(sf,only))walk(s);
 return {file:only?path+'#'+only:path,...out};
}

/** Server functions that hand one of their parameters to fail(…) as the message — read(schema, body, message), bad(why)
 *  and the like, also through other such functions — as name → parameter index. Found once over all server files. */
let helperCache=null;
export function messageHelpers(){
 if(helperCache)return helperCache;
 const helpers=new Map([['fail',2],['uFail',1]]);const fns=[];
 for(const file of SERVER_FILES){const {sf}=parse(file);const visit=n=>{
  let name='',fn=null;
  if(ts.isFunctionDeclaration(n)&&n.name&&n.body){name=n.name.text;fn=n;}
  else if(ts.isVariableDeclaration(n)&&ts.isIdentifier(n.name)&&n.initializer&&(ts.isArrowFunction(n.initializer)||ts.isFunctionExpression(n.initializer))){name=n.name.text;fn=n.initializer;}
  if(fn)fns.push({name,fn,sf,file});
  ts.forEachChild(n,visit);};visit(sf);}
 for(let changed=true;changed;){changed=false;
  for(const {name,fn} of fns){if(helpers.has(name))continue;const params=fn.parameters.map(p=>ts.isIdentifier(p.name)?p.name.text:'');
   // the message argument is the parameter itself, or a template / `+` text built from it (then the values passed in
   // are parts of the message and need entries too)
   const uses=a=>{if(ts.isIdentifier(a))return params.indexOf(a.text);let r=-1;if(ts.isTemplateExpression(a)||ts.isBinaryExpression(a)||ts.isParenthesizedExpression(a))ts.forEachChild(a,c=>{if(r<0){const x=uses(c);if(x>=0)r=x;}});else if(ts.isTemplateSpan(a))r=uses(a.expression);return r;};
   const find=n=>{if(ts.isCallExpression(n)&&helpers.has(calleeName(n))){const a=n.arguments[helpers.get(calleeName(n))];if(a){const i=uses(a);if(i>=0)return i;}}let r=-1;ts.forEachChild(n,c=>{if(r<0){const x=find(c);if(x>=0)r=x;}});return r;};
   const i=fn.body?find(fn.body):-1;if(i>=0){helpers.set(name,i);changed=true;}}}
 const defaults=[];for(const {name,fn,sf,file} of fns){const i=helpers.get(name);if(i===undefined)continue;const p=fn.parameters[i];if(p?.initializer)defaults.push({file,node:p.initializer,sf});}
 return helperCache={helpers,defaults};
}

/** Messages the server can send back: the message argument of fail(…) and of functions that pass it on (see
 *  messageHelpers), their default messages, new XError(…), and `message:` values. A conditional gives each branch; a
 *  template gives its shape with `{}` for each value. */
export function scanServer(file){
 const {path,sf}=parse(file);const out=[];const {helpers,defaults}=messageHelpers();
 const take=(e,line)=>{
  if(!e)return;
  if(ts.isParenthesizedExpression(e))return take(e.expression,line);
  if(ts.isConditionalExpression(e)){take(e.whenTrue,line);take(e.whenFalse,line);return;}
  if(ts.isBinaryExpression(e)&&e.operatorToken.kind===ts.SyntaxKind.QuestionQuestionToken){take(e.right,line);return;}
  if(ts.isBinaryExpression(e)&&e.operatorToken.kind===ts.SyntaxKind.PlusToken){
   const parts=[];const flat=x=>{if(ts.isBinaryExpression(x)&&x.operatorToken.kind===ts.SyntaxKind.PlusToken){flat(x.left);flat(x.right);}else parts.push(x);};flat(e);
   const text=parts.map(p=>ts.isStringLiteral(p)||ts.isNoSubstitutionTemplateLiteral(p)?p.text:ts.isTemplateExpression(p)?shape(p):'{}').join('');
   if(HAN.test(text))out.push({text,template:/\{\}/.test(text),line});return;
  }
  if((ts.isStringLiteral(e)||ts.isNoSubstitutionTemplateLiteral(e))&&HAN.test(e.text))out.push({text:e.text,template:false,line});
  else if(ts.isTemplateExpression(e)&&HAN.test(shape(e)))out.push({text:shape(e),template:true,line});
 };
 const walk=n=>{
  if(ts.isCallExpression(n)&&helpers.has(calleeName(n))&&n.arguments.length>helpers.get(calleeName(n)))take(n.arguments[helpers.get(calleeName(n))],lineOf(sf,n));
  if(ts.isNewExpression(n)&&n.expression&&ts.isIdentifier(n.expression)&&/Error$/.test(n.expression.text)&&n.arguments?.length){const a=n.arguments;take(n.expression.text==='UnifiedError'?a[1]:a.length>=3?a[2]:a[a.length-1],lineOf(sf,n));}
  if(ts.isPropertyAssignment(n)&&n.name.getText(sf)==='message')take(n.initializer,lineOf(sf,n));
  // Unified rules write person-facing text into trace details and reasons as well.
  if(path.startsWith('lib/unified/')&&ts.isPropertyAssignment(n)&&['detail','reason'].includes(n.name.getText(sf)))take(n.initializer,lineOf(sf,n));
  ts.forEachChild(n,walk);
 };
 walk(sf);
 for(const d of defaults)if(d.file===file)take(d.node,lineOf(d.sf,d.node));
 return {file:path,messages:out};
}

/** The catalog, each area separately and merged, transpiled from lib/i18n. */
export async function loadCatalog(){
 const dir=mkdtempSync(join(root,'.island-review-i18n-'));
 try{
  for(const f of readdirSync(join(root,'lib/i18n')).filter(f=>f.endsWith('.ts'))){
   const src=readFileSync(join(root,'lib/i18n',f),'utf8').replace(/from ['"]\.\/([\w-]+)['"]/g,"from './$1.mjs'");
   writeFileSync(join(dir,f.replace(/\.ts$/,'.mjs')),ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText);
  }
  const core=await import(pathToFileURL(join(dir,'core.mjs')).href);const cat=await import(pathToFileURL(join(dir,'catalog.mjs')).href);
  return {core,AREAS:cat.AREAS,CATALOG:cat.CATALOG};
 }finally{rmSync(dir,{recursive:true,force:true});}
}

/** What is still missing, per file. Shared code under lib/ builds finished Chinese text that the page shows with tx(),
 *  so a template there passes when the catalog has a key of the same shape; page components must use t(). */
export function missing(CATALOG,files=UI_FILES,server=SERVER_FILES){
 const shapes=new Set(Object.keys(CATALOG).map(keyShape));const report=[];
 for(const f of files){const r=scanUI(f);const lack=[...r.literals.filter(x=>!CATALOG[x.text]).map(x=>({...x,why:'not in catalog'})),...r.jsx.map(x=>({...x,why:'JSX text: wrap in {t(…)}'})),...r.templates.filter(x=>!(r.file.startsWith('lib/')&&shapes.has(x.text))).map(x=>({...x,why:r.file.startsWith('lib/')?'shared template: add a key with {name} for each ${…} (the page shows it with tx())':'template: use t(\'…{name}…\',{name})'}))];if(lack.length)report.push({file:r.file,lack});}
 for(const f of server){const r=scanServer(f);const lack=r.messages.filter(m=>m.template?!shapes.has(m.text):!CATALOG[m.text]&&!shapes.has(m.text)).map(m=>({...m,why:m.template?'server template: add a key with {name} for each ${…}':'server message not in catalog'}));if(lack.length)report.push({file:r.file,lack});}
 return report;
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const args=process.argv.slice(2).map(a=>relative(root,resolve(a)).replace(/\\/g,'/'));
 const {CATALOG}=await loadCatalog();
 const ui=args.length?UI_FILES.filter(f=>args.some(a=>f===a||f.startsWith(a+'#'))):UI_FILES;
 const server=args.length?SERVER_FILES.filter(f=>args.includes(f)):SERVER_FILES;
 const report=missing(CATALOG,ui,server);let n=0;
 for(const r of report){console.log('\n# '+r.file);for(const x of r.lack){n++;console.log(`${x.line}\t${x.why}\t${JSON.stringify(x.text)}`);}}
 console.log(`\n${n} missing in ${report.length} file(s); catalog has ${Object.keys(CATALOG).length} keys.`);
}
