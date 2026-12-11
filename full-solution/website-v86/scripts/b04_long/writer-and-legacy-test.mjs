import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync,mkdtempSync,symlinkSync,rmSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {createIslandHost} from '../island-test-host.mjs';
import {verifyIslandBackup} from '../verify-island-backup.mjs';
let checks=0;const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m)=>{assert.ok(v,m);checks++;};
const db=new DatabaseSync(':memory:');
try{
 for(const name of readdirSync('drizzle').filter(n=>/^\d+.*\.sql$/.test(n)&&n.slice(0,4)<'0017').sort())db.exec(readFileSync('drizzle/'+name,'utf8').replace(/--> statement-breakpoint/g,''));
 db.prepare('INSERT INTO island_owners(owner,generation,revision,last_op,created_at,contract_version,writer_proof) VALUES(?,?,?,?,?,?,?)').run('legacy',2,9,'old','2026-01-01T00:00:00Z',17,'studio-v17:old:9:2');
 db.exec(readFileSync('drizzle/0017_long_report_writer.sql','utf8').replace(/--> statement-breakpoint/g,''));
 assert.throws(()=>db.prepare("UPDATE island_owners SET revision=10,last_op='older',contract_version=17,writer_proof='studio-v17:older:10:2' WHERE owner='legacy'").run(),/long_report_writer_incompatible/);checks++;
 db.prepare("UPDATE island_owners SET revision=10,last_op='new',contract_version=18,writer_proof='studio-v18:new:10:2' WHERE owner='legacy'").run();
 eq(db.prepare("SELECT contract_version FROM island_owners WHERE owner='legacy'").get().contract_version,18);
}finally{db.close();}
const dir=mkdtempSync(join(tmpdir(),'b04long-genuine-v17-'));let oldHost;
try{
 const oldSource='3121290348daedd2c91197c84fde2399474f067c';
 execFileSync('tar',['-xf','-','-C',dir],{input:execFileSync('git',['archive',oldSource,'lib','drizzle','app/api','package.json'],{maxBuffer:32*1024*1024})});
 symlinkSync(resolve('node_modules'),join(dir,'node_modules'),'dir');
 const caller=async()=>({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({blocks:[{kind:'paragraph',text:'旧版成果，仍在考虑。',sourceIds:[],segmentIds:[]}],nextActions:[]})}]}]});
 oldHost=await createIslandHost({rootPath:dir,owner:'genuine-v17-fixture',caller});
 const op=value=>({generation:1,operationId:crypto.randomUUID(),...value});
 let task=(await oldHost.call('POST','/temporary-tasks',op({text:'旧版任务，请保留原文。'}))).task;
 task=(await oldHost.call('POST',`/temporary-tasks/${task.id}/send`,op({baseVersion:task.version,text:task.draft}))).task;
 const answer=task.messages.find(x=>x.role==='assistant');
 let artifact=(await oldHost.call('POST',`/temporary-tasks/${task.id}/artifacts`,op({messageId:answer.id}))).artifact;
 artifact=(await oldHost.call('POST',`/temporary-tasks/${task.id}/artifacts/${artifact.id}/edit`,op({baseRevisionId:artifact.currentRevisionId,content:'本人保存的旧版任务成果。'}))).artifact;
 const backup=await oldHost.call('GET','/export');eq(backup.version,17);eq(backup.data.temporaryArtifacts[0].longReport,undefined);
 const recovery=await verifyIslandBackup(backup);ok(recovery.passed,'Actual deployed v17 source backup is accepted by v18');
 const current=await createIslandHost({owner:'v17-migration-target'});
 try{
  await current.call('POST','/import',op({backup}));
  const restored=(await current.call('GET',`/temporary-tasks/${task.id}/artifacts/${artifact.id}`)).artifact;
  eq(restored.revisions.at(-1).content,'本人保存的旧版任务成果。');
  const exported=await current.call('GET','/export');eq(exported.version,20);ok((await verifyIslandBackup(exported)).passed);
 }finally{current.cleanup();}
 console.log(JSON.stringify({passed:true,checks,oldSource,oldVersion:17,restoreChecks:recovery.checks,scope:'Genuine deployed v17 source, synthetic records and writer17→18 protection',productionWrites:0}));
}finally{oldHost?.cleanup();rmSync(dir,{recursive:true,force:true});}
