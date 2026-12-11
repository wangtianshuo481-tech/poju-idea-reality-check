import assert from 'node:assert/strict';
import {createIslandHost} from '../island-test-host.mjs';
import {mkdtempSync,rmSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {verifyIslandBackup} from '../verify-island-backup.mjs';
const old=mkdtempSync(join(tmpdir(),'site-v48-backup-'));
const archive=spawnSync('git',['archive','bdb67fa06658895fe82deb4cbe81d8edc6b24f38'],{cwd:process.cwd(),maxBuffer:32*1024*1024});if(archive.status!==0)throw Error('Cannot load genuine v48 source');const extract=spawnSync('tar',['-x','-C',old],{input:archive.stdout});if(extract.status!==0)throw Error('Cannot extract genuine v48 source');symlinkSync(resolve('node_modules'),join(old,'node_modules'));
const h=await createIslandHost({rootPath:old,owner:'genuine-v48-backup'});
try{
 const self=(await h.call('POST','/selves',{generation:1,operationId:crypto.randomUUID(),name:'旧版合成分身',idea:'旧版资料不是真人经历。'})).self;
 await h.call('POST','/materials',{generation:1,operationId:crypto.randomUUID(),selfId:self.id,title:'旧版材料',text:'仍在考虑，暂未决定。',attitude:'reference'});
 const topic=(await h.call('POST',`/selves/${self.id}/topics`,{generation:1,operationId:crypto.randomUUID(),title:'旧版合成任务'})).topic;
 await h.call('POST','/drafts',{generation:1,operationId:crypto.randomUUID(),selfId:self.id,topicId:topic.id,topicEpoch:topic.epoch,baseVersion:0,text:'旧版未发送输入保留。'});
 const backup=await h.call('GET','/export');assert.equal(backup.version,12);assert.equal(backup.data.temporaryTasks,undefined);
 const result=await verifyIslandBackup(backup);assert.ok(result.passed);console.log(JSON.stringify({passed:true,source:'genuine v48 source',oldVersion:backup.version,restoreChecks:result.checks,productionWrites:0}));
}finally{h.cleanup();rmSync(old,{recursive:true,force:true})}
