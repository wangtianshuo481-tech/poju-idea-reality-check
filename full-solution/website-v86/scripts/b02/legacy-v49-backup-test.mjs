import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createIslandHost} from '../island-test-host.mjs';
import {verifyIslandBackup} from '../verify-island-backup.mjs';
const old=mkdtempSync(join(tmpdir(),'site-v49-backup-'));
const archive=spawnSync('git',['archive','4be284b8a42eadfd5389d15f1f340554852d3622'],{cwd:process.cwd(),maxBuffer:32*1024*1024});if(archive.status!==0)throw Error('Cannot load genuine v49 source');
if(spawnSync('tar',['-x','-C',old],{input:archive.stdout}).status!==0)throw Error('Cannot extract genuine v49 source');symlinkSync(resolve('node_modules'),join(old,'node_modules'));
const h=await createIslandHost({rootPath:old,owner:'genuine-v49-backup'});
try{await h.call('GET','/world');const task=(await h.call('POST','/temporary-tasks',{generation:1,operationId:crypto.randomUUID(),text:'旧版独立任务的未发送原话。'})).task;const backup=await h.call('GET','/export');assert.equal(backup.version,13);assert.equal(backup.data.temporaryTasks[0].id,task.id);assert.equal(backup.data.temporaryTasks[0].materials,undefined);const result=await verifyIslandBackup(backup);assert.ok(result.passed);console.log(JSON.stringify({passed:true,source:'genuine v49 source',oldVersion:backup.version,restoreChecks:result.checks,productionBusinessWrites:0}));}finally{h.cleanup();rmSync(old,{recursive:true,force:true});}
