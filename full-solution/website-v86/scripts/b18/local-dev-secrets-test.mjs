// Dev secrets are read from a per-user folder outside OneDrive and the project.
// Temporary folders and synthetic values only; no network, no model call.
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import * as S from "../local-dev-secrets.mjs";

let checks = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; }, ok = (v, m) => { assert.ok(v, m); checks++; };
const FAKE = "synthetic-not-a-real-key-1234567890";
const tmp = mkdtempSync(join(tmpdir(), "ps-secrets-"));
try {
  const project = join(tmp, "project"), local = join(tmp, "Home"), cloud = join(tmp, "OneDrive");
  mkdirSync(project); mkdirSync(local); mkdirSync(cloud);
  const baseEnv = { USERPROFILE: local, LOCALAPPDATA: join(local, "AppData", "Local"), OneDrive: cloud };
  const run = (env, root = project) => { const logs = []; const r = S.applyLocalDevSecrets({ projectRoot: root, env, log: (m) => logs.push(m) }); return { r, logs, text: logs.join("\n") }; };

  // Default location: %USERPROFILE%\.possible-selves\dev-secrets.env (not AppData, which packaged apps see redirected).
  const file = S.secretsPath(baseEnv);
  eq(file, resolve(local, ".possible-selves", "dev-secrets.env"));
  ok(!file.slice(local.length).includes("AppData"), "default is not under AppData");
  eq(S.unsafeLocation(file, project, baseEnv), null, "default location is acceptable");

  // Missing file: nothing set, guidance printed.
  let env = { ...baseEnv }, o = run(env);
  eq(o.r.status, "missing"); eq(o.r.loaded, []); ok(!("OPENAI_API_KEY" in env)); ok(o.text.includes("--init"));

  // Template: created once, empty values, never overwritten.
  ok(S.ensureTemplate(file), "template created");
  const tpl = readFileSync(file, "utf8");
  eq(S.parseSecrets(tpl).values, {}, "template holds no values");
  ok(/^OPENAI_API_KEY=$/m.test(tpl) && /^OPENAI_MODEL=$/m.test(tpl));
  env = { ...baseEnv }; o = run(env);
  eq(o.r.status, "empty"); ok(!("OPENAI_API_KEY" in env), "empty template sets nothing");
  writeFileSync(file, tpl.replace("OPENAI_API_KEY=", `OPENAI_API_KEY=${FAKE}`));
  ok(!S.ensureTemplate(file), "existing file is not overwritten");
  ok(readFileSync(file, "utf8").includes(FAKE), "filled value kept");

  // Filled: only the key is set; the value never appears in logs or the result.
  env = { ...baseEnv, OPENAI_API_KEY: "REDACTED" }; o = run(env);
  eq(o.r.status, "loaded"); eq(o.r.loaded, ["OPENAI_API_KEY"]); eq(env.OPENAI_API_KEY, FAKE, "file value used");
  ok(!o.text.includes(FAKE) && !JSON.stringify(o.r).includes(FAKE), "value never printed or returned");
  const d = S.describe(project, baseEnv); eq(d.filled, ["OPENAI_API_KEY"]); ok(!JSON.stringify(d).includes(FAKE), "--check shows names only");

  // Parsing: BOM, CRLF, quotes, inline comment, export, model; unknown keys and stray lines ignored without echo.
  const p = S.parseSecrets(`﻿# c\r\nexport OPENAI_API_KEY="${FAKE}"\r\nOPENAI_MODEL=gpt-test # note\r\nISLAND_ALLOWED_ACCOUNTS=anyone\r\nsk-pasted-without-name\r\n`);
  eq(p.values, { OPENAI_API_KEY: FAKE, OPENAI_MODEL: "gpt-test" });
  eq(p.ignoredKeys, ["ISLAND_ALLOWED_ACCOUNTS"], "access settings cannot be set from this file");
  eq(p.unreadable, 1);
  // 2026-11-12: the GitHub publishing token is accepted (and, like the others, never echoed)
  const pg = S.parseSecrets(`GITHUB_PUBLISH_TOKEN=${FAKE}
GITHUB_TOKEN=other
`);
  eq(pg.values, { GITHUB_PUBLISH_TOKEN: FAKE }); eq(pg.ignoredKeys, ["GITHUB_TOKEN"], "only the named publishing token");
  ok(/^GITHUB_PUBLISH_TOKEN=$/m.test(tpl), "template lists the publishing token, empty");
  writeFileSync(file, `OPENAI_API_KEY=${FAKE}\nISLAND_ALLOWED_ACCOUNTS=anyone\nsk-stray-line-secret\n`);
  env = { ...baseEnv }; o = run(env);
  ok(!("ISLAND_ALLOWED_ACCOUNTS" in env), "allowlist not widened"); ok(!o.text.includes("sk-stray-line-secret") && !o.text.includes("anyone"), "stray content not echoed");
  eq(S.parseSecrets("OPENAI_API_KEY='x y'").values.OPENAI_API_KEY, "x y");
  eq(S.parseSecrets("OPENAI_API_KEY=   ").values, {}, "blank value is not set");

  // Unsafe locations are refused: inside the project, inside OneDrive (env var or folder name).
  for (const [where, reason] of [[join(project, "secrets.env"), "inside_project"], [join(cloud, "keys", "dev.env"), "cloud_synced"], [join(tmp, "x", "OneDrive - Company", "a.env"), "cloud_synced"]]) {
    mkdirSync(dirname(where), { recursive: true }); writeFileSync(where, `OPENAI_API_KEY=${FAKE}`);
    env = { ...baseEnv, [S.PATH_OVERRIDE_VAR]: where }; o = run(env);
    eq(o.r.status, reason, where); ok(!("OPENAI_API_KEY" in env), "refused file not read");
  }
  // A custom location outside both is accepted.
  const custom = join(tmp, "elsewhere", "k.env"); mkdirSync(dirname(custom)); writeFileSync(custom, `OPENAI_API_KEY=${FAKE}`);
  env = { ...baseEnv, [S.PATH_OVERRIDE_VAR]: custom }; o = run(env); eq(o.r.status, "loaded");

  // An existing project .dev.vars keeps the old behaviour and is not touched.
  writeFileSync(join(project, ".dev.vars"), "OPENAI_API_KEY=old");
  env = { ...baseEnv }; o = run(env);
  eq(o.r.status, "project_dev_vars"); ok(!("OPENAI_API_KEY" in env), "local file not mixed in"); eq(readFileSync(join(project, ".dev.vars"), "utf8"), "OPENAI_API_KEY=old");

  // vite.config wiring: dev only, names only, build untouched.
  const cfg = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "../../vite.config.ts"), "utf8");
  ok(/command === "serve" \? applyLocalDevSecrets/.test(cfg), "only `serve` reads the file");
  ok(/secrets: \{ required: localSecrets\.loaded \}/.test(cfg) && !/vars:\s*\{/.test(cfg), "declared as hidden secrets, never as printed vars");
  ok(!existsSync(join(local, ".possible-selves", ".dev.vars")));

  console.log(JSON.stringify({ passed: true, checks, realProviderCalls: 0, scope: "Local dev secrets: default %LOCALAPPDATA% path, template created once and never overwritten, values never printed, only OPENAI_API_KEY/OPENAI_MODEL/GITHUB_PUBLISH_TOKEN accepted, project/OneDrive locations refused, existing .dev.vars precedence, dev-only wiring." }));
} finally { rmSync(tmp, { recursive: true, force: true }); }
