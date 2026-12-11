import {existsSync} from "node:fs";
import vinext from "vinext";
import { defineConfig } from "vite";
import hostingConfig from "./.openai/hosting.json";
import { readExecutionProfile } from "./scripts/execution-profile.mjs";
import { configureToolEnvironment } from "./scripts/tool-environment.mjs";
import { sites, TEST_ACCOUNTS, testAccountNames } from "./scripts/vite/sites-vite-plugin";
import { connectorPreview } from "./scripts/vite/connector-preview-plugin.mjs";
import { applyLocalDevSecrets } from "./scripts/local-dev-secrets.mjs";

const SITE_CREATOR_PLACEHOLDER_DATABASE_ID =
  "00000000-0000-4000-8000-000000000000";

const { d1, r2 } = hostingConfig;

// macOS Seatbelt blocks FSEvents, so Codex previews need polling for HMR.
const isCodexSeatbeltSandbox = process.env.CODEX_SANDBOX === "seatbelt";
const managedLinux = readExecutionProfile() === "managed-linux";

const localBindingConfig = {
  main: "./worker/index.ts",
  compatibility_flags: ["nodejs_compat"],
  // Background jobs of the unified workspace (2026-11-12): the platform calls worker/index.ts `scheduled` every minute.
  // Locally scripts/job-ticker.mjs does the same through the loopback trigger endpoint.
  triggers: { crons: ["* * * * *"] },
  d1_databases: d1
    ? [
        {
          binding: d1,
          database_name: "site-creator-d1",
          database_id: SITE_CREATOR_PLACEHOLDER_DATABASE_ID,
        },
      ]
    : [],
  r2_buckets: r2
    ? [
        {
          binding: r2,
          bucket_name: "site-creator-r2",
        },
      ]
    : [],
};

export default defineConfig(async ({ command }) => {
  configureToolEnvironment(process.cwd());

  // Dev only: secrets come from %USERPROFILE%\.possible-selves\dev-secrets.env
  // (outside OneDrive and the project). Only the filled key names are declared,
  // so the Worker sees them as hidden secrets; build/deploy never read the file.
  const localSecrets =
    command === "serve" ? applyLocalDevSecrets({ projectRoot: process.cwd() }) : null;
  // An isolated instance may add a test learner account (2026-11-16): both local accounts go on the gate's own allow list.
  // 2026-11-17: or several fixed test accounts (POSSIBLE_SELVES_TEST_ACCOUNTS=learner,student,learner2); only names known
  // to the sites plugin count, and the allow list gets exactly those.
  const testAccounts = command === "serve"
    ? testAccountNames([process.env.POSSIBLE_SELVES_TEST_ACCOUNTS, process.env.POSSIBLE_SELVES_TEST_LEARNER === "1" ? "learner" : ""].filter(Boolean).join(","))
    : [];
  if (testAccounts.length && localSecrets) {
    process.env.ISLAND_ALLOWED_ACCOUNTS = ["local_seedy", ...testAccounts.map((n) => TEST_ACCOUNTS[n].id)].join(",");
    localSecrets.loaded.push("ISLAND_ALLOWED_ACCOUNTS");
  }
  const devSecrets = localSecrets?.loaded.length
    ? { secrets: { required: localSecrets.loaded } }
    : {};

  // Wrangler snapshots its log path while the Cloudflare plugin is imported.
  const { cloudflare } = await import("@cloudflare/vite-plugin");

  return {
    server: {
      ...(managedLinux
        ? { host: "0.0.0.0", allowedHosts: ["terminal.local"] }
        : {}),
      ...(isCodexSeatbeltSandbox
        ? { watch: { useFsEvents: false, usePolling: true } }
        : {}),
    },
    plugins: [
      vinext(),
      sites({ mockAuth: !managedLinux || command === "serve" && existsSync(".sites-runtime/local-qa-sign-in"), testAccounts: managedLinux ? [] : testAccounts }),
      connectorPreview(),
      cloudflare({
        viteEnvironment: { name: "rsc", childEnvironments: ["ssr"] },
        // Optional: keep this app's local data somewhere else (the owner's everyday copy, outside the project and
        // OneDrive). Unset, data stays in .wrangler/state as before.
        ...(process.env.POSSIBLE_SELVES_DATA_DIR
          ? { persistState: { path: process.env.POSSIBLE_SELVES_DATA_DIR } }
          : {}),
        inspectorPort: false,
        config: {
          ...localBindingConfig,
          ...(command === "serve"
            ? {
                ...devSecrets,
                services: [
                  {
                    binding: "CONNECTORS",
                    service: "sites-connector-preview",
                    entrypoint: "ConnectorPreview",
                  },
                ],
              }
            : {}),
        },
        ...(command === "serve"
          ? {
              auxiliaryWorkers: [
                {
                  config: {
                    name: "sites-connector-preview",
                    main: "./scripts/connector-preview/worker.mjs",
                    compatibility_date: "2026-05-15",
                  },
                },
              ],
            }
          : {}),
      }),
    ],
  };
});
