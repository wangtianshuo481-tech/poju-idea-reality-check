// Prepare a local data folder for the everyday app: apply the migrations in `drizzle/` in file-name order, the way
// docs/02_ENGINEERING describes (wrangler d1 execute --local --persist-to <folder>), and remember which ones ran.
// - A brand-new, empty database gets all of them.
// - A folder prepared before gets only the ones it has not had yet.
// - A database that already has tables but no record of what ran is left alone (we do not guess); it says so and stops.
// Never touches a remote database. Usage: node scripts/prepare-data.mjs <data folder>
import {spawnSync} from "node:child_process";
import {existsSync, readFileSync, readdirSync, writeFileSync, mkdirSync} from "node:fs";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {DatabaseSync} from "node:sqlite";

const root = fileURLToPath(new URL("../", import.meta.url));
const dataDir = process.argv[2];
if (!dataDir) throw new Error("Usage: node scripts/prepare-data.mjs <data folder>");
mkdirSync(dataDir, {recursive: true});
const markerFile = join(dataDir, "applied-migrations.json");
const all = readdirSync(join(root, "drizzle")).filter(f => /^\d{4}_.*\.sql$/.test(f)).sort();

const d1Dir = join(dataDir, "v3", "d1", "miniflare-D1DatabaseObject");
const dbFile = existsSync(d1Dir) ? readdirSync(d1Dir).find(f => /^[0-9a-f]{64}\.sqlite$/.test(f)) : undefined;
const userTables = () => {
  if (!dbFile) return [];
  const db = new DatabaseSync(join(d1Dir, dbFile), {readOnly: true});
  try {return db.prepare("select name from sqlite_master where type='table'").all().map(r => r.name).filter(n => !/^(sqlite_|_cf_|d1_)/.test(n));}
  finally {db.close();}
};

let applied;
if (existsSync(markerFile)) applied = JSON.parse(readFileSync(markerFile, "utf8")).applied ?? [];
else if (userTables().length === 0) applied = [];
else {
  console.error(`这个数据目录里已经有数据表，但没有记录执行过哪些迁移：${dataDir}\n为免损坏已有数据，这里不自动处理。请先核对后再继续。`);
  process.exit(2);
}

const pending = all.filter(f => !applied.includes(f));
if (!pending.length) {console.log(`数据目录已是最新（${applied.length} 份迁移）。`); process.exit(0);}

const config = join(root, "dist", "server", "wrangler.json");
if (!existsSync(config)) {
  console.log("首次准备：先构建一次…");
  const b = spawnSync(process.execPath, [join(root, "scripts", "run-framework.mjs"), "build"], {cwd: root, stdio: "inherit"});
  if (b.status !== 0 || !existsSync(config)) {console.error("构建没有完成，数据目录未改动。"); process.exit(1);}
}

console.log(`准备数据目录：执行 ${pending.length} 份迁移…`);
for (const f of pending) {
  const r = spawnSync(process.execPath, ["--import", "./scripts/sites-env.mjs", "./node_modules/wrangler/bin/wrangler.js",
    "d1", "execute", "DB", "--local", "--config", config, "--persist-to", dataDir, "--file", join("drizzle", f), "--yes"],
    {cwd: root, encoding: "utf8"});
  if (r.status !== 0) {
    console.error(`迁移 ${f} 没有成功，已停止（前面完成的 ${applied.length} 份已记录）。\n${(r.stderr || r.stdout || "").slice(-1200)}`);
    process.exit(1);
  }
  applied.push(f);
  writeFileSync(markerFile, JSON.stringify({applied, updatedAt: new Date().toISOString()}, null, 1));
  console.log(`  ✓ ${f}`);
}
console.log(`数据目录已准备好（${applied.length} 份迁移）。`);
