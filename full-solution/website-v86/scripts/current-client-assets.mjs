// Current-build resources only. Never infer the current graph by enumerating retained output.
import {readFileSync,writeFileSync,existsSync,realpathSync,readdirSync,statSync} from 'node:fs';
import {resolve,join,posix} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
const hash=b=>createHash('sha256').update(b).digest('hex');
const valid=p=>/^_next\/static\/[\w./-]+\.(js|css)$/.test(p)&&!p.split('/').includes('..');
export function assertIdentityClientAssets(client){let checked=0;const scan=dir=>{for(const name of readdirSync(dir)){const p=join(dir,name),s=statSync(p);if(s.isDirectory())scan(p);else if(/\.(js|css)$/.test(name)){const bytes=readFileSync(p);if(bytes[0]===31&&bytes[1]===139)throw Error('Pre-encoded JavaScript/CSS remains at an ordinary URL; clean the generated build');checked++;}}};scan(join(resolve(client),'_next/static'));return checked;}
export function currentClientAssets(client,server){
 client=resolve(client);server=resolve(server);
 const require=createRequire(realpathSync(resolve('node_modules/vite/package.json'))),{initSync,parse}=require('es-module-lexer');initSync();
 const manifestBytes=readFileSync(join(client,'.vite/manifest.json')),manifest=JSON.parse(manifestBytes),files=new Set(),metadata={viteManifestSha256:hash(manifestBytes)},runtimeImports=[];
 const add=(spec,from)=>{const p=spec.replace(/^\//,'').split(/[?#]/)[0];if(!valid(p))throw Error('Unexpected current client resource '+p+' from '+from);if(!existsSync(join(client,p)))throw Error('Missing current client resource '+p+' from '+from);files.add(p);};
 for(const entry of Object.values(manifest)){if(!entry.file)throw Error('Invalid Vite client manifest');for(const p of[entry.file,...(entry.css??[])])add(p,'vite manifest');}
 for(const name of['vinext-client-assets.js','__vite_rsc_assets_manifest.js']){const bytes=readFileSync(join(server,name)),text=bytes.toString('utf8');metadata[name+'Sha256']=hash(bytes);let found=0;for(const m of text.matchAll(/\/?_next\/static\/[\w./-]+\.(?:js|css)/g)){add(m[0],name);found++;}if(!found)throw Error('Missing bootstrap graph in '+name);}
 const manifestRoots=files.size,scanned=new Set();let moduleEdges=0;
 const edge=(spec,from)=>{if(spec.startsWith('.'))add(posix.normalize(posix.join(posix.dirname(from),spec)),from);else if(spec.startsWith('/')||spec.startsWith('_next/'))add(spec,from);else if(!/^(https?:|data:|node:)/.test(spec))throw Error('Unresolved current module '+spec+' from '+from);moduleEdges++;};
 while(scanned.size<files.size){for(const p of files){if(scanned.has(p))continue;scanned.add(p);const text=readFileSync(join(client,p),'utf8');if(p.endsWith('.js'))for(const im of parse(text)[0]){if(im.d===-2)continue;if(im.n)edge(im.n,p);else{const expression=text.slice(im.s,im.e),literal=expression.match(/^`([^`$]*)`$/);if(literal)edge(literal[1],p);else if(/^_next\/static\/chunks\/pdf-[\w-]+\.js$/.test(p)&&expression==='this.workerSrc'){if(!existsSync(join(client,'readers/pdf.worker.min.mjs')))throw Error('PDF runtime worker is missing');runtimeImports.push({from:p,expression,resource:'readers/pdf.worker.min.mjs'});}else throw Error('Unresolved computed import in '+p+': '+expression.slice(0,100));}}
  // Vite preload tables and CSS import paths are literal dependencies too.
  for(const m of text.matchAll(/(["'`])((?:\.{1,2}\/|\/?_next\/static\/)[^"'`\s]+?\.(?:js|css))\1/g))edge(m[2],p);
 }}
 const hashes=Object.fromEntries([...files].sort().map(p=>{const b=readFileSync(join(client,p));if(b[0]===31&&b[1]===139)throw Error('Current JavaScript/CSS must be identity bytes');return[p,hash(b)];}));
 return{captureFormat:2,policy:'current-build-js-css-graph',metadata,files:hashes,graphSha256:hash(JSON.stringify(hashes)),resourceCount:files.size,rawBytes:[...files].reduce((n,p)=>n+readFileSync(join(client,p)).length,0),manifestRoots,moduleEdges,runtimeImports};
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const args=process.argv.slice(2),get=(flag,fallback)=>{const i=args.indexOf(flag);return i<0?fallback:args[i+1];};
 const result=currentClientAssets(get('--client','dist/client'),get('--server','dist/server')),output=get('--output',null);if(output)writeFileSync(output,JSON.stringify(result,null,2)+'\n');else console.log(JSON.stringify(result));
}
