// 破局AI · everyday local start for the owner. Same code as `source/`, but its own data folder outside the project and
// OneDrive (%USERPROFILE%\.possible-selves\app-data), its own port (127.0.0.1:5180), and it opens the browser when ready.
// The 5173 dev data is not touched. Usage: node scripts/start-app.mjs [--no-open] [--app=poju|teach|selves]
// The three products are separate pages of the same server (2026-11-13): /poju 破局AI, /teach 教学制作台, /selves 分身指导;
// --app opens that one (each has its own launcher in the project folder), without it the chooser at / opens.
import {spawn, spawnSync} from "node:child_process";
import {mkdirSync} from "node:fs";
import {homedir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";

const port = "5180";
const url = `http://127.0.0.1:${port}/`;
const dataDir = join(homedir(), ".possible-selves", "app-data");
const open = !process.argv.includes("--no-open");
const APPS = {poju: "破局AI", teach: "教学制作台", selves: "分身指导"};
const app = process.argv.find(a => a.startsWith("--app="))?.slice(6) ?? "";
const known = Object.hasOwn(APPS, app);
const page = url + (known ? app : "");
const name = known ? APPS[app] : "破局AI";
mkdirSync(dataDir, {recursive: true});

const up = async () => {try {await fetch(url, {redirect: "manual"}); return true;} catch {return false;}};
const openBrowser = () => {if (open && process.platform === "win32") spawn("cmd", ["/c", "start", "", page], {detached: true, stdio: "ignore"}).unref();};

if (await up()) {
  console.log(`${name} 已经在运行：${page}`);
  openBrowser();
} else {
  // A new data folder needs its tables first; later updates only add the migrations it has not had.
  const prep = spawnSync(process.execPath, [fileURLToPath(new URL("./prepare-data.mjs", import.meta.url)), dataDir],
    {cwd: fileURLToPath(new URL("../", import.meta.url)), stdio: "inherit"});
  if (prep.status !== 0) {console.log("数据目录没有准备好，没有启动。"); process.exit(prep.status ?? 1);}
  console.log(`正在启动${name}（数据保存在 ${dataDir}）…`);
  const child = spawn(process.execPath, [fileURLToPath(new URL("./run-framework.mjs", import.meta.url)), "dev"], {
    cwd: fileURLToPath(new URL("../", import.meta.url)),
    env: {...process.env, POSSIBLE_SELVES_DATA_DIR: dataDir, POSSIBLE_SELVES_PORT: port},
    stdio: "inherit",
  });
  child.on("exit", code => process.exit(code ?? 0));
  // The first start after an update rebuilds the dependency cache and can take several minutes (2026-11-12).
  for (let i = 0; i < 600 && !(await up()); i++) {
    if (i === 90) console.log("还在准备：更新后第一次启动可能要几分钟，请不要关闭这个窗口…");
    await new Promise(r => setTimeout(r, 1000));
  }
  if (await up()) {
    // The first page load compiles everything; do it here so the browser opens on a ready page.
    console.log("第一次打开需要准备一会儿（约半分钟）…");
    for (const p of ["", "poju", "teach", "selves"]) {try {await fetch(url + p, {signal: AbortSignal.timeout(180000)}).then(r => r.text());} catch {}}
    // Background jobs of the unified workspace keep running while this window is open (2026-11-12).
    const ticker = spawn(process.execPath, [fileURLToPath(new URL("./job-ticker.mjs", import.meta.url)), "--port", port], {stdio: "inherit"});
    child.on("exit", () => ticker.kill());
    console.log(`\n${name} 已启动：${page}\n三个产品：破局AI ${url}poju · 教学制作台 ${url}teach · 分身指导 ${url}selves\n关闭这个窗口，三个都会停止。`); openBrowser();
  }
  else console.log("启动超时，请看上面的提示。");
}
