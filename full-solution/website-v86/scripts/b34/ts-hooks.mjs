// Test-only loader (2026-11-12): lets a Node test import the app's TypeScript as it is — extension-less relative
// imports resolve to .ts/.tsx, and TypeScript is transpiled in memory (no files written). `cloudflare:workers` becomes an
// empty env the test fills. Nothing here is imported by the app. Use: `import './ts-hooks.mjs'` first, then dynamic
// import() the modules under test.
import {registerHooks} from 'node:module';
import {readFileSync,existsSync,statSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import ts from 'typescript';

const STUB='data:text/javascript,export const env=globalThis.__unifiedTestEnv??(globalThis.__unifiedTestEnv={});';
const isFile=p=>{try{return statSync(p).isFile();}catch{return false;}};
registerHooks({
 resolve(specifier,context,next){
  if(specifier==='cloudflare:workers')return{url:STUB,shortCircuit:true};
  if((specifier.startsWith('./')||specifier.startsWith('../'))&&context.parentURL?.startsWith('file:')&&!/\.[cm]?[jt]sx?$|\.json$/.test(specifier)){
   const base=fileURLToPath(new URL(specifier,context.parentURL));
   for(const c of [base+'.ts',base+'.tsx',base+'/index.ts'])if(isFile(c))return{url:pathToFileURL(c).href,shortCircuit:true};
  }
  return next(specifier,context);
 },
 load(url,context,next){
  if(url.startsWith('file:')&&/\.tsx?$/.test(url)){
   const file=fileURLToPath(url);
   const out=ts.transpileModule(readFileSync(file,'utf8'),{fileName:file,compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true,verbatimModuleSyntax:false,isolatedModules:true}}).outputText;
   return{format:'module',source:out,shortCircuit:true};
  }
  return next(url,context);
 },
});
export {existsSync};
