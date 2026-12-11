import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,symlinkSync,realpathSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createIslandHost} from '../island-test-host.mjs';
import {verifyIslandBackup} from '../verify-island-backup.mjs';

// Build a real v7 backup using the published predecessor's source and SQL,
// never by relabeling the new backup. All records and providers are synthetic.
const base='5d761e8ae13f1f33ad1476d35367c3f1cbd5b26f';
const dir=mkdtempSync(join(tmpdir(),'island-v7-source-'));let old;
try{
 const archive=spawnSync('git',['archive',base],{cwd:resolve('.'),maxBuffer:100*1024*1024});assert.equal(archive.status,0,'predecessor archive');
 const unpack=spawnSync('tar',['-xf','-','-C',dir],{input:archive.stdout,maxBuffer:10*1024*1024});assert.equal(unpack.status,0,'predecessor extraction');
 symlinkSync(realpathSync('node_modules'),join(dir,'node_modules'),'dir');
 old=await createIslandHost({rootPath:dir,owner:'a6-genuine-v7',caller:async()=>({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({reply:'旧版合成回复：仅考虑，不决定。',sourceIds:[]})}]}]})});
 const self=(await old.call('POST','/selves',{generation:1,operationId:'legacy-create-self',name:'旧版合成',idea:'仅供备份测试'})).self;
 const run=(await old.call('POST','/runs',{generation:1,operationId:'legacy-create-run',selfId:self.id,baseVersion:self.version,kind:'talk',text:'旧版合成原话：我还在考虑。',materialIds:[],capabilityPolicy:'none'})).run;
 await old.call('POST',`/runs/${run.id}/advance`,{generation:1,operationId:'legacy-advance-run',expectedIndex:0});
 const backup=await old.call('GET','/export');assert.equal(backup.version,7);assert.equal(backup.data.runs[0].responseMode,undefined);
 const restored=await verifyIslandBackup(backup);assert.equal(restored.passed,true);
 console.log(JSON.stringify({passed:true,legacyVersion:7,newExportVersion:8,recoveryChecks:restored.checks,baseSource:base,realProviderCalls:0,productionWrites:0,scope:'true predecessor source and migrations exported a synthetic v7 backup; current handlers imported and re-exported twice'}));
}finally{old?.cleanup();rmSync(dir,{recursive:true,force:true});}
