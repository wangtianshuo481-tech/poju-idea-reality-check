import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
const db=new DatabaseSync(':memory:');let checks=0;
const eq=(a,b,m)=>{assert.deepEqual(a,b,m);checks++},ok=(x,m)=>{assert.ok(x,m);checks++};
try{
 for(const name of readdirSync('drizzle').filter(n=>/^\d+.*\.sql$/.test(n)&&n.slice(0,4)<'0012').sort())db.exec(readFileSync('drizzle/'+name,'utf8').replace(/--> statement-breakpoint/g,''));
 db.prepare("INSERT INTO island_owners(owner,generation,revision,last_op,created_at,contract_version,writer_proof) VALUES(?,?,?,?,?,?,?)").run('synthetic-owner',3,9,'old-op','2026-01-01T00:00:00Z',12,'studio-v12:old-op:9:3');
 const original=JSON.stringify({id:'keep',name:'合成旧数据'});db.prepare("INSERT INTO island_objects(owner,generation,kind,id,self_id,version,created_at,data) VALUES(?,?,?,?,?,?,?,?)").run('synthetic-owner',3,'self','keep','',1,'2026-01-01T00:00:00Z',original);
 db.exec(readFileSync('drizzle/0012_temporary_task_writer.sql','utf8').replace(/--> statement-breakpoint/g,''));
 eq(db.prepare('SELECT contract_version v,revision r FROM island_owners WHERE owner=?').get('synthetic-owner').v,12,'Migration does not rewrite existing business rows');
 assert.throws(()=>db.prepare("UPDATE island_owners SET revision=10,last_op='old-write',contract_version=12,writer_proof='studio-v12:old-write:10:3' WHERE owner=?").run('synthetic-owner'),/task_writer_incompatible/);checks++;
 assert.throws(()=>db.prepare("UPDATE island_owners SET revision=10,last_op='bad-proof',contract_version=13,writer_proof='bad' WHERE owner=?").run('synthetic-owner'),/task_writer_incompatible/);checks++;
 db.prepare("UPDATE island_owners SET revision=10,last_op='new-write',contract_version=13,writer_proof='studio-v13:new-write:10:3' WHERE owner=?").run('synthetic-owner');
 eq(db.prepare('SELECT contract_version v FROM island_owners WHERE owner=?').get('synthetic-owner').v,13);eq(db.prepare('SELECT data FROM island_objects WHERE owner=? AND id=?').get('synthetic-owner','keep').data,original);ok(true);
 console.log(JSON.stringify({passed:true,checks,productionWrites:0,scope:'Synthetic SQLite migration and writer guard; no production data'}));
}finally{db.close()}
