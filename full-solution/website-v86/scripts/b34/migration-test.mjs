// T18 migration (2026-11-12): a database at 0022 with existing content gets 0023; afterwards the owners, every existing
// row (by content hash), the writer triggers and access scoping are unchanged, and the old API still works on it. The
// rollback script removes exactly the new tables and nothing else, and 0023 can be applied again afterwards.
// In-memory databases; synthetic content; no network.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {join,dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

let checks=0;const eq=(a,b,m=`expected ${JSON.stringify(b)}`)=>{assert.deepEqual(a,b,m);checks++;},ok=(v,m='expected truthy')=>{assert.ok(v,m);checks++;};
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const files=readdirSync(join(root,'drizzle')).filter(x=>/^\d{4}_.*\.sql$/.test(x)).sort();
const exec=(sql,f)=>sql.exec(readFileSync(f,'utf8').replace(/--> statement-breakpoint/g,''));
const sql=new DatabaseSync(':memory:');
for(const f of files.filter(f=>f<'0023'))exec(sql,join(root,'drizzle',f));
ok(files.includes('0023_unified_workspace.sql'),'0023 is there');
// 2026-11-15: 0024 adds only an index (u_records(owner,last_op)); every later file is applied after the 0023 checks
// 2026-11-16: 0025 adds the shared reference library (ref_items, ref_batches); it touches no u_ table
eq(files.filter(f=>f>'0023_unified_workspace.sql'),['0024_records_last_op.sql','0025_reference_library.sql'],'0025 is the newest migration');

// existing content written the way the current writer does (contract_version 23)
sql.exec("INSERT INTO island_owners(owner,generation,revision,last_op,created_at) VALUES('owner-a',1,0,'','2026-11-01T00:00:00Z'),('owner-b',1,0,'','2026-11-01T00:00:00Z')");
const ins=sql.prepare('INSERT INTO island_objects(owner,generation,kind,id,self_id,version,created_at,data) VALUES(?,?,?,?,?,?,?,?)');
for(let i=0;i<30;i++)ins.run(i%2?'owner-a':'owner-b',1,['decision','coaching','teach_method','material','self'][i%5],'obj-'+i,'',1,'2026-11-0'+(1+i%9)+'T00:00:00Z',JSON.stringify({n:i,text:'原文 '+i}));
sql.exec("INSERT INTO island_operations(owner,generation,id,request_hash,data,created_at) VALUES('owner-a',1,'op-1','h','{}','2026-11-01T00:00:00Z')");
const tables=()=>sql.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map(r=>r.name);
const triggers=()=>sql.prepare("SELECT name,sql FROM sqlite_master WHERE type='trigger' ORDER BY name").all();
const fingerprint=()=>{const h=createHash('sha256');for(const t of tables().filter(t=>!t.startsWith('u_')))for(const r of sql.prepare(`SELECT * FROM "${t}" ORDER BY 1,2,3`).all())h.update(t+JSON.stringify(r));return h.digest('hex');};
const owners=()=>sql.prepare('SELECT owner,COUNT(*) n FROM island_objects GROUP BY owner ORDER BY owner').all().map(r=>({...r,n:Number(r.n)}));
const before={tables:tables(),triggers:triggers(),print:fingerprint(),owners:owners()};

exec(sql,join(root,'drizzle','0023_unified_workspace.sql'));
const added=tables().filter(t=>!before.tables.includes(t));
eq(added,['u_audit','u_blobs','u_deliveries','u_events','u_job_attempts','u_jobs','u_ledger','u_ops','u_records','u_settings'],'only the new tables are added');
eq(fingerprint(),before.print,'every existing row unchanged');
eq(owners(),before.owners,'owners and their objects unchanged');
eq(triggers(),before.triggers,'writer triggers unchanged');
// the old writer still works after the migration (the trigger still requires writer 23)
sql.exec("UPDATE island_owners SET revision=revision+1,last_op='op-2',contract_version=23,writer_proof='studio-v23:op-2:'||(revision+1)||':1' WHERE owner='owner-a'");
let refused=false;try{sql.exec("UPDATE island_owners SET revision=revision+1,last_op='op-3',contract_version=22 WHERE owner='owner-a'");}catch{refused=true;}ok(refused,'an older writer is still refused');
// new tables are owner-scoped: rows of two owners live side by side and are filtered by owner
sql.exec("INSERT INTO u_records(owner,kind,id,version,created_at,updated_at,data) VALUES('owner-a','case','c1',1,'t','t','{}'),('owner-b','case','c1',1,'t','t','{}')");
eq(Number(sql.prepare("SELECT COUNT(*) n FROM u_records WHERE owner='owner-a' AND kind='case' AND id='c1'").get().n),1,'same id under two owners stays separate');

const afterMigration=fingerprint();
exec(sql,join(root,'db/rollback/0023_unified_workspace.down.sql'));
eq(tables(),before.tables,'rollback removes exactly the new tables');
eq(fingerprint(),afterMigration,'rollback leaves existing rows as they were');
exec(sql,join(root,'drizzle','0023_unified_workspace.sql'));
eq(tables().filter(t=>t.startsWith('u_')).length,10,'0023 can be applied again after a rollback');
exec(sql,join(root,'drizzle','0023_unified_workspace.sql'));
eq(tables().filter(t=>t.startsWith('u_')).length,10,'applying 0023 twice is harmless (IF NOT EXISTS)');
const idx=()=>sql.prepare("SELECT name FROM sqlite_master WHERE type='index' AND name='u_records_last_op'").all().length;
exec(sql,join(root,'drizzle','0024_records_last_op.sql'));eq(idx(),1,'0024 adds the last_op index');
exec(sql,join(root,'drizzle','0024_records_last_op.sql'));eq(idx(),1,'applying 0024 twice is harmless');
exec(sql,join(root,'db/rollback/0024_records_last_op.down.sql'));eq(idx(),0,'its rollback removes only the index');eq(tables().filter(t=>t.startsWith('u_')).length,10,'no table is touched');
const refT=()=>tables().filter(t=>t.startsWith('ref_')).sort();
exec(sql,join(root,'drizzle','0025_reference_library.sql'));eq(refT(),['ref_batches','ref_items'],'0025 adds the reference library tables');
exec(sql,join(root,'drizzle','0025_reference_library.sql'));eq(refT(),['ref_batches','ref_items'],'applying 0025 twice is harmless');
exec(sql,join(root,'db/rollback/0025_reference_library.down.sql'));eq([refT(),tables().filter(t=>t.startsWith('u_')).length],[[],10],'its rollback removes only them');
sql.close();
console.log(JSON.stringify({passed:true,checks,existingRows:30}));
