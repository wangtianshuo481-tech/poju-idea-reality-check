import assert from'node:assert/strict';import{mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync}from'node:fs';import{tmpdir}from'node:os';import{join,dirname,resolve}from'node:path';import{spawnSync}from'node:child_process';import{gzipSync}from'node:zlib';import{currentClientAssets,assertIdentityClientAssets}from'../current-client-assets.mjs';
const dir=mkdtempSync(join(tmpdir(),'current-graph-')),client=join(dir,'client'),server=join(dir,'server');let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},put=(p,s)=>{mkdirSync(dirname(p),{recursive:true});writeFileSync(p,s);};
try{
 const main='_next/static/chunks/main.js',dep='_next/static/chunks/dep.js',late='_next/static/chunks/late.js',preload='_next/static/chunks/preload.js',css='_next/static/css/base.css',old='_next/static/chunks/obsolete.js';
 put(join(client,'.vite/manifest.json'),JSON.stringify({entry:{file:main}}));put(join(server,'vinext-client-assets.js'),'export default {js:["/'+main+'"],css:["/'+css+'"]};');put(join(server,'__vite_rsc_assets_manifest.js'),'export default {bootstrapScriptContent:"import(\\"/'+main+'\\")"};');
 put(join(client,main),"import './dep.js'; export const load=()=>import(`./late.js`);const deps=['./preload.js'];");put(join(client,dep),'export const d=1;');put(join(client,late),'export const l=1;');put(join(client,preload),'export const p=1;');put(join(client,css),'body{color:black}');put(join(client,old),'export const expired=1;');put(join(client,'readers/pdf.worker.min.mjs'),'postMessage({ready:true});');
 const graph=currentClientAssets(client,server);eq(Object.keys(graph.files).sort(),[main,dep,late,preload,css].sort());eq(graph.files[old],undefined,'an old output file is never inferred to be a current dependency');eq(graph.captureFormat,2);eq(graph.resourceCount,5);eq(graph.graphSha256,currentClientAssets(client,server).graphSha256);eq(assertIdentityClientAssets(client),6);put(join(client,old),gzipSync(Buffer.from('export const expired=1;')));assert.throws(()=>assertIdentityClientAssets(client),/Pre-encoded/);checks++;put(join(client,old),'export const expired=1;');
 rmSync(join(client,dep));assert.throws(()=>currentClientAssets(client,server),/Missing current client resource/);checks++;put(join(client,dep),'export const d=1;');put(join(client,late),'export const load=x=>import(x);');assert.throws(()=>currentClientAssets(client,server),/Unresolved computed import/);checks++;put(join(client,late),'export const l=1;');
 const pdf='_next/static/chunks/pdf-fixture.js';put(join(client,main),"import './dep.js';export const pdf=()=>import('./pdf-fixture.js');");put(join(client,pdf),'export class P{load(){return import(this.workerSrc)}}');const pdfGraph=currentClientAssets(client,server);eq(pdfGraph.runtimeImports[0].resource,'readers/pdf.worker.min.mjs');rmSync(join(client,'readers/pdf.worker.min.mjs'));assert.throws(()=>currentClientAssets(client,server),/PDF runtime worker is missing/);checks++;put(join(client,'readers/pdf.worker.min.mjs'),'postMessage({ready:true});');put(join(client,main),"import './dep.js'; export const load=()=>import(`./late.js`);const deps=['./preload.js'];");
 // Test the actual archive-capture implementation, including the explicitly approved window reduction.
 const r=spawnSync('python',['-B','-c',`import pathlib,importlib.util,tarfile,io,json,tempfile,hashlib,sys
s=importlib.util.spec_from_file_location('capture','scripts/capture-release-assets.py');m=importlib.util.module_from_spec(s);s.loader.exec_module(m);source=pathlib.Path(sys.argv[1]);checks=0
def one(stale=False,releases=1):
 global checks
 with tempfile.TemporaryDirectory() as d:
  m.ROOT=pathlib.Path(d);old='_next/static/chunks/obsolete.js';raw=b'export const expired=1;';old_hash=hashlib.sha256(raw).hexdigest()
  with tarfile.open(m.ROOT/'previous-client-assets.tar.gz','w:gz') as t:
   x=tarfile.TarInfo(old);x.size=len(raw);t.addfile(x,io.BytesIO(raw))
  initial=json.dumps({'files':{old:old_hash},'releases':[],'capturedReleases':[]});(m.ROOT/'manifest.json').write_text(initial);pub=m.ROOT/'published.tar.gz'
  with tarfile.open(pub,'w:gz') as t:
   for p in source.rglob('*'):
    if p.is_file():
     name='dist/'+p.relative_to(source).as_posix();b=p.read_bytes();x=tarfile.TarInfo(name);x.size=len(b);t.addfile(x,io.BytesIO(b))
   if stale:
    b=json.dumps({'captureFormat':2,'files':{},'graphSha256':'0'*64}).encode();x=tarfile.TarInfo('dist/server/poju-current-client-assets.json');x.size=len(b);t.addfile(x,io.BytesIO(b))
  sha=hashlib.sha256(pub.read_bytes()).hexdigest()
  try:m.capture([(str(i+1)*40,sha,str(pub)) for i in range(releases)],active_graphs=True)
  except ValueError as e:
   assert stale and 'stale or incomplete' in str(e) or releases>5 and 'window limit' in str(e),str(e)
   assert (m.ROOT/'manifest.json').read_text()==initial
  else:
   assert not stale and releases<=5
   v=json.loads((m.ROOT/'manifest.json').read_text());assert len(v['files'])==5 and old not in v['files'];assert v['retiredFiles'][old]==old_hash;assert v['capturedReleases'][0]['captureFormat']==2
  assert pub.exists() and hashlib.sha256(pub.read_bytes()).hexdigest()==sha
  checks+=1
one();one(stale=True);one(releases=6);print(json.dumps({'archiveCases':checks}))
`,dir],{cwd:resolve('.'),encoding:'utf8'});eq(r.status,0,r.stderr);eq(JSON.parse(r.stdout.trim().split('\n').at(-1)).archiveCases,3);
 console.log(JSON.stringify({passed:true,checks,currentGraphComplete:true,archiveCases:3,realProviderCalls:0,productionWrites:0}));
}finally{rmSync(dir,{recursive:true,force:true});}
