/**
 * Syncs non-empty environment variables from .env.local to Vercel Production
 * for project iqi-app-e2nx (requires `npx vercel login` & `npx vercel link` once).
 *
 * Usage: npm run vercel-sync
 */

import fs from "fs";
import path from "path";
import { execFileSync } from "child_process";

const ENV_PATH = path.resolve(process.cwd(), ".env.local");
const TARGET_KEYS = [
  "PIPELINE_ADMIN_SECRET",
  "CRON_SECRET",
  "GOOGLE_SHEET_ID",
  "GOOGLE_DRIVE_PARENT_FOLDER_ID",
  "GOOGLE_OAUTH_CLIENT_ID",
  "GOOGLE_OAUTH_CLIENT_SECRET",
  "GOOGLE_OAUTH_REFRESH_TOKEN",
  "GEMINI_API_KEY",
  "GEMINI_MODEL",
  "APIFY_API_TOKEN",
  "SERPER_API_KEY",
  "SHOTSTACK_API_KEY",
  "SHOTSTACK_ENV",
];

function parseEnv(filePath) {
  const map = {};
  if (!fs.existsSync(filePath)) return map;
  for (const rawLine of fs.readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const k = line.slice(0, eq).trim();
    const v = line.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    if (v) map[k] = v;
  }
  return map;
}

function runVercel(args, input = undefined) {
  const isWin = process.platform === "win32";
  const bin = isWin ? "cmd.exe" : "npx";
  const fullArgs = isWin ? ["/c", "npx", "vercel", ...args] : ["vercel", ...args];
  return execFileSync(bin, fullArgs, {
    encoding: "utf8",
    input,
    stdio: ["pipe", "pipe", "pipe"],
  });
}

function main() {
  const envMap = parseEnv(ENV_PATH);
  const presentKeys = TARGET_KEYS.filter((k) => Boolean(envMap[k]));
  const missingKeys = TARGET_KEYS.filter((k) => !envMap[k]);

  if (presentKeys.length === 0) {
    console.error("No populated target keys found in .env.local");
    process.exit(1);
  }

  console.log(`Syncing ${presentKeys.length} Production env vars to Vercel...`);
  if (missingKeys.length > 0) {
    console.log(`Skipping empty keys in .env.local: ${missingKeys.join(", ")}`);
  }

  for (const key of presentKeys) {
    try {
      // Remove existing Production entry if present so add is idempotent
      try {
        runVercel(["env", "rm", key, "production", "--yes"]);
      } catch {
        // Ignore if variable did not exist yet
      }
      runVercel(["env", "add", key, "production"], `${envMap[key]}\n`);
      console.log(`  ✓ ${key}`);
    } catch (err) {
      console.error(`  ✗ ${key}: ${err.stderr || err.message}`);
      process.exit(1);
    }
  }

  console.log("\n✅ All populated Production env vars synced to Vercel!");
  console.log("Triggering Production redeploy (`npx vercel --prod --yes`)...");
  const deployOut = runVercel(["--prod", "--yes"]);
  console.log(deployOut);
}

main();
