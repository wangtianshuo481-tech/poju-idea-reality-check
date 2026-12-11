import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
const db=new DatabaseSync(':memory:');let checks=0;
try{
 for(const name of readdirSync('drizzle').filter(n=>/^\d+.*\.sql$/.test(n)&&n.slice(0,4)<'0013').sort())db.exec(readFileSync('drizzle/'+name,'utf8').replace(/--> statement-breakpoint/g,''));
 db.prepare('INSERT INTO island_owners(owner,generation,revision,last_op,created_at,contract_version,writer_proof) VALUES(?,?,?,?,?,?,?)').run('b02-migration-owner',2,9,'previous','2026-01-01T00:00:00Z',13,'studio-v13:previous:9:2');
 const source=JSON.stringify({id:'existing',title:'合成旧任务',draft:'旧输入保留'});db.prepare('INSERT INTO island_objects(owner,generation,kind,id,self_id,version,created_at,data) VALUES(?,?,?,?,?,?,?,?)').run('b02-migration-owner',2,'temporary_task','existing','',1,'2026-01-01T00:00:00Z',source);
 db.exec(readFileSync('drizzle/0013_temporary_material_writer.sql','utf8').replace(/--> statement-breakpoint/g,''));
 assert.equal(db.prepare('SELECT data FROM island_objects WHERE owner=? AND id=?').get('b02-migration-owner','existing').data,source);checks++;
 assert.throws(()=>db.prepare("UPDATE island_owners SET revision=10,last_op='old',contract_version=13,writer_proof='studio-v13:old:10:2' WHERE owner=?").run('b02-migration-owner'),/task_material_writer_incompatible/);checks++;
 db.prepare("UPDATE island_owners SET revision=10,last_op='new',contract_version=14,writer_proof='studio-v14:new:10:2' WHERE owner=?").run('b02-migration-owner');assert.equal(db.prepare('SELECT contract_version FROM island_owners WHERE owner=?').get('b02-migration-owner').contract_version,14);checks++;
 assert.equal(db.prepare('SELECT data FROM island_objects WHERE owner=? AND id=?').get('b02-migration-owner','existing').data,source);checks++;
 console.log(JSON.stringify({passed:true,checks,scope:'Synthetic SQLite migration and writer protection; no production records'}));
}finally{db.close();}
