// Local-only secrets for the dev server (`run-framework.mjs dev`, port 5173).
// They are read from %USERPROFILE%\.possible-selves (outside OneDrive and the project),
// so the key is never cloud-synced, copied into a build, or deployed.
// Build and deploy never call this. Values are never printed: only key names.
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** The only keys this file may set. Access settings are deliberately not accepted here. */
// 2026-11-12: GITHUB_PUBLISH_TOKEN lets 方法工作室 write a published method into the author's own GitHub repository
// (a fine-grained token limited to that repository's contents). Without it, publishing to GitHub stays off.
export const SECRET_KEYS = ["OPENAI_API_KEY", "OPENAI_MODEL", "GITHUB_PUBLISH_TOKEN"];
/** Optional: a different file path (still checked to be outside synced folders and the project). */
export const PATH_OVERRIDE_VAR = "POSSIBLE_SELVES_DEV_SECRETS";

// The user's home folder, not AppData: Windows redirects AppData writes made by packaged
// apps (such as the Claude desktop app that starts the dev server) into a private
// per-app copy, so Notepad and the dev server would see different files there.
export function defaultSecretsPath(env = process.env) {
  return join(env.USERPROFILE || env.HOME || homedir(), ".possible-selves", "dev-secrets.env");
}

export function secretsPath(env = process.env) {
  return resolve(env[PATH_OVERRIDE_VAR]?.trim() || defaultSecretsPath(env));
}

const inside = (child, parent) => {
  const r = relative(resolve(parent), resolve(child));
  return r === "" || (!r.startsWith("..") && !isAbsolute(r));
};
const real = (p) => { try { return realpathSync(p); } catch { return p; } };

/** Returns why a location is not acceptable, or null. */
export function unsafeLocation(file, projectRoot, env = process.env) {
  const target = real(file);
  if (inside(target, real(projectRoot)) || inside(file, projectRoot)) return "inside_project";
  const synced = ["OneDrive", "OneDriveConsumer", "OneDriveCommercial"].map((k) => env[k]).filter(Boolean);
  if (synced.some((root) => inside(target, root) || inside(file, root))) return "cloud_synced";
  if (/[\\/](onedrive[^\\/]*|dropbox|google drive|icloud ?drive)([\\/]|$)/i.test(target)) return "cloud_synced";
  return null;
}

/** Parses KEY=VALUE lines. Unknown keys and unreadable lines are counted, never echoed. */
export function parseSecrets(text) {
  const values = {}, ignoredKeys = [];
  let unreadable = 0;
  for (const raw of text.replace(/^﻿/, "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const m = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/.exec(line);
    if (!m) { unreadable++; continue; }
    if (!SECRET_KEYS.includes(m[1])) { ignoredKeys.push(m[1]); continue; }
    let v = m[2].trim();
    const q = /^(["'])(.*)\1$/.exec(v);
    v = q ? q[2] : v.replace(/\s+#.*$/, "").trim();
    if (v) values[m[1]] = v;
  }
  return { values, ignoredKeys, unreadable };
}

export const TEMPLATE = `# possible-selves 本机开发密钥
# 这个文件放在本机用户目录，不在 OneDrive 或项目文件夹里，不会被云同步。
# 只有本机开发服务（127.0.0.1:5173）启动时会读取；构建和部署都不读取它。
# 填写：在等号后面直接粘贴密钥（不加引号、不加空格），保存，然后重启 5173。
# 不要把这个文件复制到项目文件夹、OneDrive，或发到聊天里。

OPENAI_API_KEY=

# 可选：更换模型。留空时使用默认的 gpt-5.4-mini。
OPENAI_MODEL=

# 可选：把方法发布到你自己的 GitHub 仓库。用 GitHub 的 fine-grained token，只选目标仓库，只给 Contents 读写权限。
# 留空时不能发布到 GitHub。
GITHUB_PUBLISH_TOKEN=
`;

/** Creates the template only when no file exists; never overwrites. Returns true if created. */
export function ensureTemplate(file = secretsPath()) {
  if (existsSync(file)) return false;
  mkdirSync(dirname(file), { recursive: true });
  try { writeFileSync(file, TEMPLATE, { encoding: "utf8", flag: "wx" }); } catch (e) { if (e.code === "EEXIST") return false; throw e; }
  return true;
}

/**
 * Reads the local secrets file into `env` (process.env by default) for the dev server.
 * An existing project `.dev.vars` keeps working exactly as before and wins.
 * Returns the key names that were set; the caller declares only those to the Worker.
 */
export function applyLocalDevSecrets({ projectRoot = process.cwd(), env = process.env, log = (m) => console.log(m) } = {}) {
  const file = secretsPath(env);
  const say = (m) => log(`[本机密钥] ${m}`);
  if (existsSync(join(projectRoot, ".dev.vars"))) {
    say("项目里已有 .dev.vars，按原方式使用它，没有读取本机密钥文件。注意：项目文件夹在 OneDrive 中，这个文件会被同步。");
    return { file, status: "project_dev_vars", loaded: [] };
  }
  const bad = unsafeLocation(file, projectRoot, env);
  if (bad) {
    say(`拒绝读取 ${file}：${bad === "inside_project" ? "它在项目文件夹里" : "它在云同步文件夹里"}。AI 保持未连接。`);
    return { file, status: bad, loaded: [] };
  }
  if (!existsSync(file)) {
    say(`没有找到 ${file}，AI 保持未连接。生成空白模板：node scripts/local-dev-secrets.mjs --init`);
    return { file, status: "missing", loaded: [] };
  }
  const { values, ignoredKeys, unreadable } = parseSecrets(readFileSync(file, "utf8"));
  const loaded = Object.keys(values);
  for (const k of loaded) env[k] = values[k];
  say(loaded.length ? `已读取 ${loaded.join("、")}（值不显示）：${file}` : `${file} 里还没有填写内容，AI 保持未连接。`);
  if (ignoredKeys.length) say(`忽略了这些键（只接受 ${SECRET_KEYS.join("、")}）：${ignoredKeys.join("、")}`);
  if (unreadable) say(`有 ${unreadable} 行不是"名称=值"格式，已忽略（内容不显示）。`);
  return { file, status: loaded.length ? "loaded" : "empty", loaded };
}

/** For `--check`: which keys are filled, without values. */
export function describe(projectRoot = process.cwd(), env = process.env) {
  const file = secretsPath(env);
  const exists = existsSync(file);
  const filled = exists ? Object.keys(parseSecrets(readFileSync(file, "utf8")).values) : [];
  return { file, exists, filled, unsafe: unsafeLocation(file, projectRoot, env), projectDevVars: existsSync(join(projectRoot, ".dev.vars")) };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = process.argv[2];
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  if (arg === "--init") {
    const file = secretsPath();
    const bad = unsafeLocation(file, root);
    if (bad) { console.error(`拒绝在 ${file} 创建：${bad}`); process.exit(1); }
    console.log(ensureTemplate(file) ? `已创建空白模板：${file}` : `文件已存在，未改动：${file}`);
  } else if (arg === "--check") {
    console.log(JSON.stringify(describe(root), null, 2));
  } else {
    console.log("用法：node scripts/local-dev-secrets.mjs --init | --check");
  }
}
