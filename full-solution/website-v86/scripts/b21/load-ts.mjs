// Minimal same-realm TS loader for pure lib modules (relative imports only).
// Transpiles current source with the project's TypeScript; nothing is fetched or installed.
import {readFileSync,existsSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import ts from 'typescript';
export const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const require=createRequire(import.meta.url),cache=new Map();
export function loadTs(file){
 file=resolve(root,file);if(cache.has(file))return cache.get(file).exports;
 const module={exports:{}};cache.set(file,module);
 const code=ts.transpileModule(readFileSync(file,'utf8'),{fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
 const req=name=>{if(!name.startsWith('.'))return require(name);let p=resolve(dirname(file),name);if(!existsSync(p)||!p.match(/\.tsx?$/))p=existsSync(p+'.ts')?p+'.ts':p+'.tsx';return loadTs(p);};
 new Function('exports','require','module',code)(module.exports,req,module);
 return module.exports;
}
