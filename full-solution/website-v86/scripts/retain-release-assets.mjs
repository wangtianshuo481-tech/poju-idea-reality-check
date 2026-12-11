// Keeps immutable assets from recent publications so cached HTML can still boot after a deployment.
import {readFileSync,mkdtempSync,mkdirSync,existsSync,copyFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';import {join,dirname,resolve} from 'node:path';import {fileURLToPath} from 'node:url';import {execFileSync} from 'node:child_process';import{createHash}from'node:crypto';
import {compactReleaseAssets,compatibilityHeaders,decodedCompatibilityBytes} from './compact-release-assets.mjs';
export function retainReleaseAssets(output=resolve(fileURLToPath(new URL('../dist/client',import.meta.url))),{compact=false,compressionBudget}={}){
 const root=fileURLToPath(new URL('../release-assets/',import.meta.url)),manifest=JSON.parse(readFileSync(join(root,'manifest.json'),'utf8')),archive=join(root,'previous-client-assets.tar.gz');
 const predecessor=manifest.capturedReleases?.find(r=>r.commit===manifest.requiredPreviousRelease);
 if(!predecessor||Object.entries(predecessor.files).some(([path,hash])=>manifest.files[path]!==hash))throw Error('Immediate previous publication assets are incomplete');
 const currentFile=join(output,'../server/poju-current-client-assets.json'),current=existsSync(currentFile)?JSON.parse(readFileSync(currentFile,'utf8')).files:{};
 const stage=mkdtempSync(join(tmpdir(),'poju-assets-'));let copied=0,normalized=0,retired=0;const copiedPaths=[];compatibilityHeaders(output);
 try{
  let sourceArchive=archive;
  if(manifest.archiveParts){
   if(!Array.isArray(manifest.archiveParts)||!manifest.archiveParts.length||manifest.archiveParts.length>5)throw Error('Invalid compatibility archive parts');
   const parts=manifest.archiveParts.map((part,index)=>{if(part.name!==`previous-client-assets.part-${String(index+1).padStart(2,'0')}`||!Number.isSafeInteger(part.size)||part.size<1||part.size>20*1024*1024)throw Error('Invalid compatibility archive part');const bytes=readFileSync(join(root,part.name));if(bytes.length!==part.size||createHash('sha256').update(bytes).digest('hex')!==part.sha256)throw Error('Compatibility archive part checksum mismatch');return bytes;});
   sourceArchive=join(stage,'archive.tar.gz');writeFileSync(sourceArchive,Buffer.concat(parts));
  }
  const names=execFileSync('tar',['-tzf',sourceArchive],{encoding:'utf8'}).trim().split('\n');
  if(names.some(n=>!/^_next\/static\/[\w./-]+\.(js|css)$/.test(n)||n.split('/').includes('..')||!manifest.files[n]))throw Error('Unexpected compatibility asset path');
  execFileSync('tar',['-xzf',sourceArchive,'-C',stage]);for(const [path,hash]of Object.entries(manifest.files)){
  if(!names.includes(path))throw Error('Missing retained asset');const source=join(stage,path),bytes=readFileSync(source);if(createHash('sha256').update(bytes).digest('hex')!==hash)throw Error('Retained asset checksum mismatch');
  const target=join(output,path);if(existsSync(target)){const existing=readFileSync(target),gzip=existing[0]===31&&existing[1]===139;if(createHash('sha256').update(decodedCompatibilityBytes(existing,gzip)).digest('hex')!==hash)throw Error('Immutable asset name collision');if(gzip){copyFileSync(source,target);normalized++;}continue;}
  mkdirSync(dirname(target),{recursive:true});copyFileSync(source,target);copied++;copiedPaths.push(path);
 }
 for(const[path,hash]of Object.entries(manifest.retiredFiles??{})){if(!/^_next\/static\/[\w./-]+\.(js|css)$/.test(path)||path.split('/').includes('..'))throw Error('Unexpected retired compatibility path');if(manifest.files[path]||current[path])continue;const target=join(output,path);if(existsSync(target)){const bytes=readFileSync(target);if(createHash('sha256').update(decodedCompatibilityBytes(bytes,bytes[0]===31&&bytes[1]===139)).digest('hex')!==hash)throw Error('Retired compatibility bytes changed');rmSync(target);retired++;}}
 }finally{rmSync(stage,{recursive:true,force:true});}
 return{retained:Object.keys(manifest.files).length,copied,normalized,retired,...(compact?{compression:compactReleaseAssets(output,copiedPaths,compressionBudget)}:{})};
}
if(process.argv[1]===fileURLToPath(import.meta.url))console.log(JSON.stringify(retainReleaseAssets()));
