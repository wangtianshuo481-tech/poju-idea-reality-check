// 主版本 (main version) launcher (2026-11-17). Starts the app from this source folder with the data folder, port and test
// accounts named in ../main-instance.json, checks before and after starting, and stops exactly the processes it started.
//   node scripts/start-main.mjs start [--no-open]   check, start the dev server and the background-job ticker, check again
//   node scripts/start-main.mjs status              the same checks, starts nothing
//   node scripts/start-main.mjs stop                stops this instance's server and ticker (and nothing else)
//   --config <file>  another config; --data <dir> check another data folder (status only); --allow-other-data start anyway
// Checks: code fingerprint against the frozen VERSION.json; data folder, its latest reference batch and counts against the
// batches the config requires (an old data folder is named as such, with the right entry); port owner; after start the
// server's own view (/api/v2/health: model connected, priced, capped; /api/v2/ref/stats) and that the ticker is alive.
// Everything stays on 127.0.0.1. Reads no secret: whether a model is connected comes from the running server.
import {spawn, spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
import {existsSync, readFileSync, readdirSync, statSync, writeFileSync, rmSync} from "node:fs";
import {homedir} from "node:os";
import {dirname, join, relative, resolve, sep} from "node:path";
import {fileURLToPath} from "node:url";
import {DatabaseSync} from "node:sqlite";

const SOURCE = fileURLToPath(new URL("../", import.meta.url));
const ROOT = resolve(SOURCE, "..");
const argv = process.argv.slice(2);
const flag = n => argv.includes(n);
const opt = n => {const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined;};
const cmd = ["start", "status", "stop"].find(c => argv[0] === c) ?? "status";
const expand = p => p.replace(/%USERPROFILE%/gi, homedir()).replace(/^~(?=[\\/])/, homedir());
const configFile = resolve(opt("--config") ?? join(ROOT, "main-instance.json"));
if (!existsSync(configFile)) {console.log(`没有找到主版本配置：${configFile}`); process.exit(2);}
const cfg = JSON.parse(readFileSync(configFile, "utf8"));
const port = String(cfg.port);
const base = `http://127.0.0.1:${port}`;
const dataDir = resolve(expand(opt("--data") ?? cfg.dataDir));
const runFile = join(resolve(expand(cfg.dataDir)), "main-instance.run.json");
const entries = cfg.entries ?? {student: "/selves", teacher: "/teach"};
const say = (...l) => console.log(...l);

// ---------- code version ----------
const SKIP = new Set(["node_modules", ".next", "dist", ".sites-runtime", ".wrangler", ".vite", ".vinext", "outputs", ".git"]);
function codeCheck() {
  const map = new Map();
  const walk = d => {for (const n of readdirSync(d)) {if (SKIP.has(n) || n.startsWith(".island-review")) continue; const p = join(d, n); if (statSync(p).isDirectory()) walk(p); else map.set(relative(SOURCE, p).split(sep).join("/"), createHash("sha256").update(readFileSync(p)).digest("hex"));}};
  walk(SOURCE);
  const keys = [...map.keys()].sort();
  const now = createHash("sha256").update(keys.map(k => k + "\u0000" + map.get(k)).join("\n")).digest("hex");
  const vf = cfg.version ? resolve(ROOT, cfg.version) : null;
  if (!vf || !existsSync(vf)) return {now, fixed: null, same: null, note: `没有定版记录（${cfg.version ?? "未配置"}）`};
  const v = JSON.parse(readFileSync(vf, "utf8"));
  const changed = keys.filter(k => k in v.files && v.files[k] !== map.get(k)), added = keys.filter(k => !(k in v.files)), gone = Object.keys(v.files).filter(k => !map.has(k));
  return {now, fixed: v.sha256, same: now === v.sha256, changed, added, gone, versionFile: relative(ROOT, vf)};
}

// ---------- data folder ----------
function dataCheck(dir) {
  const out = {dir, exists: existsSync(dir)};
  if (!out.exists) return out;
  const marker = join(dir, "applied-migrations.json");
  out.migrations = existsSync(marker) ? (JSON.parse(readFileSync(marker, "utf8")).applied ?? []).length : null;
  const d1 = join(dir, "v3", "d1", "miniflare-D1DatabaseObject");
  const f = existsSync(d1) ? readdirSync(d1).find(n => /^[0-9a-f]{64}\.sqlite$/.test(n)) : null;
  if (!f) return {...out, empty: true};
  const db = new DatabaseSync(join(d1, f), {readOnly: true});
  try {
    const has = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='ref_batches'").get();
    if (!has) return {...out, library: false};
    out.batches = db.prepare("SELECT id,label,digest,finished_at FROM ref_batches WHERE state='finished' ORDER BY finished_at").all().map(r => ({...r}));
    const n = sql => Number(db.prepare(sql).get().n);
    out.counts = {
      schools: n("SELECT COUNT(*) n FROM ref_items WHERE kind='jp_school' AND state='active'"),
      labs: n("SELECT COUNT(*) n FROM ref_items WHERE kind='jp_lab' AND state='active' AND facets NOT LIKE '%lkind:directory%'"),
      directories: n("SELECT COUNT(*) n FROM ref_items WHERE kind='jp_lab' AND state='active' AND facets LIKE '%lkind:directory%'"),
      sources: n("SELECT COUNT(*) n FROM ref_items WHERE kind='jp_source' AND state='active'"),
    };
    const need = cfg.data?.requireBatchDigests ?? [];
    out.missingBatches = need.filter(d => !out.batches.some(b => b.digest === d));
    const min = cfg.data?.minCounts ?? {};
    out.short = Object.entries(min).filter(([k, v]) => (out.counts[k] ?? 0) < v).map(([k, v]) => `${k} ${out.counts[k] ?? 0} < ${v}`);
    out.ok = out.missingBatches.length === 0 && out.short.length === 0;
    return out;
  } finally {db.close();}
}

// ---------- processes ----------
const ps = script => spawnSync("powershell", ["-NoProfile", "-Command", script], {encoding: "utf8"}).stdout?.trim() ?? "";
function listenerPid() {
  if (process.platform !== "win32") return null;
  const s = ps(`(Get-NetTCPConnection -LocalPort ${port} -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1).OwningProcess`);
  return s ? Number(s) : null;
}
const commandLine = pid => process.platform === "win32" ? ps(`(Get-CimInstance Win32_Process -Filter "ProcessId=${Number(pid)}").CommandLine`) : "";
const alive = pid => {try {process.kill(pid, 0); return true;} catch {return false;}};
const readRun = () => {try {return JSON.parse(readFileSync(runFile, "utf8"));} catch {return null;}};
/** The recorded run is this instance only when the port's listener is the recorded server and both command lines match. */
function ourRun() {
  const r = readRun(); if (!r) return null;
  const lp = listenerPid();
  // the server is ours when its command line matches and it is the port's listener — or nothing listens yet (still starting)
  const server = r.serverPid && alive(r.serverPid) && (lp === r.serverPid || lp === null) && /run-framework\.mjs"?\s+dev/.test(commandLine(r.serverPid));
  const ticker = r.tickerPid && alive(r.tickerPid) && new RegExp(`job-ticker\\.mjs"?\\s+--port\\s+${port}\\b`).test(commandLine(r.tickerPid));
  return {...r, server: !!server, ticker: !!ticker, listener: lp};
}

// ---------- the running server's view ----------
const asOwner = {headers: {cookie: "__sites_local_auth=1"}, redirect: "manual"};
async function serverView() {
  const get = async p => {try {const r = await fetch(base + p, {...asOwner, signal: AbortSignal.timeout(60000)}); if (!r.ok) return {httpStatus: r.status}; const j = await r.json(); return j?.data ?? j;} catch (e) {return {error: String(e.message ?? e)};}};
  const health = await get("/api/v2/health"), ref = await get("/api/v2/ref/stats");
  return {health, ref};
}

// ---------- report ----------
function printCode(c) {
  if (c.same === null) say(`代码：${c.now.slice(0, 12)}…（${c.note}）`);
  else if (c.same) say(`代码：${c.now.slice(0, 12)}…，和定版一致（${c.versionFile}）`);
  else say(`代码：${c.now.slice(0, 12)}…，和定版 ${c.fixed.slice(0, 12)}… 不一致：改了 ${c.changed.length} 个，新增 ${c.added.length} 个，少了 ${c.gone.length} 个` +
    `（${[...c.changed, ...c.added, ...c.gone].slice(0, 5).join("、")}${c.changed.length + c.added.length + c.gone.length > 5 ? "…" : ""}）`);
}
function printData(d) {
  if (!d.exists) {say(`数据：没有这个目录 ${d.dir}`); return;}
  if (d.empty || d.library === false) {say(`数据：${d.dir}（还没有资料库）`); return;}
  const last = d.batches.at(-1);
  say(`数据：${d.dir}`);
  say(`  资料批次 ${d.batches.length} 个，最近一批：${last ? `「${last.label}」（${last.digest.slice(0, 8)}，${last.finished_at}）` : "无"}`);
  say(`  学校 ${d.counts.schools}、研究室 ${d.counts.labs}、研究目录 ${d.counts.directories}、资料来源 ${d.counts.sources}；迁移 ${d.migrations ?? "未记录"} 份`);
  if (!d.ok) {
    say(`\n！这是旧的或不对的数据：${d.missingBatches.length ? `缺少主版本要求的资料批次 ${d.missingBatches.map(x => x.slice(0, 8)).join("、")}` : ""}${d.short.length ? `；数量不够：${d.short.join("，")}` : ""}。`);
    say(`  主版本应接：${resolve(expand(cfg.dataDir))}（${cfg.data?.label ?? ""}）`);
    say(`  正确入口：双击项目文件夹里的「启动主版本.cmd」，或在 source 里运行 node scripts/start-main.mjs start。`);
  }
}
function printServer(v, run) {
  const m = v.health?.model;
  if (!m) say(`模型：读不到服务器状态（${JSON.stringify(v.health).slice(0, 120)}）`);
  else if (m.configured && m.kind !== "demo" && m.kind !== "none") say(`模型：已接（${m.model}）${m.priced ? "，有价格" : "，缺价格"}${m.budgeted ? "，已设每次和每月上限" : "，未设上限（不能发起付费调用）"}${m.reason ? `；${m.reason}` : ""}`);
  else say(`模型：未接（${m.kind}${m.reason ? `：${m.reason}` : ""}）`);
  const r = v.ref;
  if (r?.counts) say(`服务器看到的资料库：最近带 Skill 的批次「${r.skillBatch?.label ?? "无"}」；研究室 ${r.labKinds?.lab ?? "?"}、研究目录 ${r.labKinds?.directory ?? "?"}`);
  say(`后台任务：${run?.ticker ? `运行中（pid ${run.tickerPid}）` : "没有运行"}${v.health?.worker?.lastSliceAt ? `，最近一次处理 ${v.health.worker.lastSliceAt}` : ""}`);
}
function printEntries() {
  say(`\n学生：${base}${entries.student}`);
  say(`老师：${base}${entries.teacher}`);
  const acc = String(cfg.testAccounts ?? "").split(",").map(s => s.trim()).filter(Boolean);
  if (acc.length) say(`测试账号（只在这个实例上有效）：${acc.map(a => `${base}/signin-with-chatgpt?as=${a}`).join("  ")}`);
}

// ---------- commands ----------
const code = codeCheck(), data = dataCheck(dataDir);
say(`${cfg.name ?? "主版本"} · 127.0.0.1:${port}`);
printCode(code); printData(data);

if (cmd === "status") {
  const run = ourRun();
  if (run?.server) {say(`\n实例：运行中（服务器 pid ${run.serverPid}，${run.startedAt} 启动）`); printServer(await serverView(), run); printEntries();}
  else {const lp = listenerPid(); say(lp ? `\n端口 ${port} 被另一个程序占用（pid ${lp}：${commandLine(lp).slice(0, 160)}），不是这个主版本实例。` : `\n实例：没有运行。`);}
  process.exit(data.ok === false ? 3 : 0);
}

if (cmd === "stop") {
  const run = ourRun();
  if (!run) {say("没有这个实例的运行记录，什么也没停。"); process.exit(0);}
  if (!run.server && !run.ticker) {say(`运行记录里的进程已经不在了（服务器 ${run.serverPid}，后台任务 ${run.tickerPid}）。`); rmSync(runFile, {force: true}); process.exit(0);}
  for (const [what, pid, ok] of [["后台任务", run.tickerPid, run.ticker], ["服务器", run.serverPid, run.server]]) {
    if (!ok) {say(`${what} pid ${pid}：不是这个实例的进程或已停止，不动它。`); continue;}
    const r = spawnSync("taskkill", ["/PID", String(pid), "/T", "/F"], {encoding: "utf8"});
    say(`${what} pid ${pid}：${r.status === 0 ? "已停止" : "停止失败：" + (r.stderr || r.stdout).trim()}`);
  }
  for (let i = 0; i < 20 && listenerPid() === run.serverPid; i++) await new Promise(r => setTimeout(r, 500));
  say(listenerPid() ? `端口 ${port} 仍被占用（pid ${listenerPid()}）。` : `端口 ${port} 已空出。`);
  rmSync(runFile, {force: true});
  process.exit(0);
}

// start
if (opt("--data")) {say("--data 只用于核对，启动用配置里的数据目录。"); process.exit(2);}
if (data.ok === false && !flag("--allow-other-data")) {say("\n没有启动。"); process.exit(3);}
const existing = ourRun();
if (existing?.server) {
  say(`\n这个主版本实例已经在运行（服务器 pid ${existing.serverPid}）。`);
  printServer(await serverView(), existing); printEntries();
  if (!flag("--no-open") && process.platform === "win32") spawn("cmd", ["/c", "start", "", base + entries.student], {detached: true, stdio: "ignore"}).unref();
  process.exit(0);
}
const lp = listenerPid();
if (lp) {say(`\n端口 ${port} 被另一个程序占用（pid ${lp}：${commandLine(lp).slice(0, 160)}）。没有启动，也没有动它。`); process.exit(4);}
if (!data.exists) {say("\n数据目录不存在，没有启动。"); process.exit(3);}

const prep = spawnSync(process.execPath, [join(SOURCE, "scripts", "prepare-data.mjs"), dataDir], {cwd: SOURCE, stdio: "inherit"});
if (prep.status !== 0) {say("数据目录没有准备好，没有启动。"); process.exit(prep.status ?? 1);}
const env = {...process.env, POSSIBLE_SELVES_DATA_DIR: dataDir, POSSIBLE_SELVES_PORT: port,
  POSSIBLE_SELVES_TEST_ACCOUNTS: String(cfg.testAccounts ?? ""), POSSIBLE_SELVES_TEST_LEARNER: "",
  // "off" points the secrets loader at a file that does not exist, so the server starts without a model
  POSSIBLE_SELVES_DEV_SECRETS: cfg.ai === "off" ? join(homedir(), ".possible-selves", "no-ai-main-does-not-exist.env") : ""};
say(`\n正在启动（首次约 2–5 分钟）…`);
const server = spawn(process.execPath, [join(SOURCE, "scripts", "run-framework.mjs"), "dev"], {cwd: SOURCE, env, stdio: "inherit"});
let ticker = null;
const writeRun = () => writeFileSync(runFile, JSON.stringify({name: cfg.name ?? "主版本", port: Number(port), source: SOURCE, dataDir, code: code.now, serverPid: server.pid, tickerPid: ticker?.pid ?? null, launcherPid: process.pid, startedAt: new Date().toISOString()}, null, 1));
writeRun();
server.on("exit", c => {ticker?.kill(); const r = readRun(); if (r?.serverPid === server.pid) rmSync(runFile, {force: true}); process.exit(c ?? 0);});
const up = async () => {try {await fetch(base + "/", {redirect: "manual", signal: AbortSignal.timeout(5000)}); return true;} catch {return false;}};
for (let i = 0; i < 600 && !(await up()); i++) await new Promise(r => setTimeout(r, 1000));
if (!(await up())) {say("启动超时。"); process.exit(1);}
for (const p of ["/", entries.student, entries.teacher]) {try {await fetch(base + p, {...asOwner, signal: AbortSignal.timeout(180000)}).then(r => r.text());} catch {}}
ticker = spawn(process.execPath, [join(SOURCE, "scripts", "job-ticker.mjs"), "--port", port], {cwd: SOURCE, stdio: "inherit"});
writeRun();
await new Promise(r => setTimeout(r, 3000));
say(`\n${cfg.name ?? "主版本"}已启动。`);
printServer(await serverView(), ourRun()); printEntries();
say(`\n停止：关掉这个窗口，或运行 node scripts/start-main.mjs stop。`);
if (!flag("--no-open") && process.platform === "win32") spawn("cmd", ["/c", "start", "", base + entries.student], {detached: true, stdio: "ignore"}).unref();
