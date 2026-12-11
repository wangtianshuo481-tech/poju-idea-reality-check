import { retainReleaseAssets } from "./retain-release-assets.mjs";
import { currentClientAssets } from "./current-client-assets.mjs";
import { writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { readExecutionProfile } from "./execution-profile.mjs";

const [command, ...args] = process.argv.slice(2);
if (!["dev", "build"].includes(command)) throw new Error("Expected dev or build.");
const managedLinux = readExecutionProfile() === "managed-linux";

if (managedLinux && command === "build") {
  const result = spawnSync("bash", [
    fileURLToPath(new URL("./build-verified.sh", import.meta.url)), ...args,
  ], { stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status === 0) {writeFileSync('dist/server/poju-current-client-assets.json',JSON.stringify(currentClientAssets('dist/client','dist/server'),null,2)+'\n');retainReleaseAssets(undefined,{compact:true});}
  process.exit(result.status ?? 1);
}

if (!managedLinux && command === "build") {
 const result=spawnSync(process.execPath,[fileURLToPath(new URL("../node_modules/vinext/dist/cli.js",import.meta.url)),"build",...args],{stdio:"inherit"});
 if(result.error)throw result.error;if(result.status===0){writeFileSync('dist/server/poju-current-client-assets.json',JSON.stringify(currentClientAssets('dist/client','dist/server'),null,2)+'\n');retainReleaseAssets(undefined,{compact:true});}process.exit(result.status??1);
}

// Import in this process so the preview owner retains its PID and signals.
const cli = new URL(managedLinux
  ? "../node_modules/vite/bin/vite.js"
  : "../node_modules/vinext/dist/cli.js", import.meta.url);
process.argv = [process.execPath, fileURLToPath(cli), command,
  ...(!managedLinux && command === "dev"
    ? (process.env.POSSIBLE_SELVES_PORT ? ["--port", process.env.POSSIBLE_SELVES_PORT, "--strictPort"] : ["--port", "5173"])
    : []), ...args];
await import(cli.href);
