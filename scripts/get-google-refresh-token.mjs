/**
 * Local helper script to obtain GOOGLE_OAUTH_REFRESH_TOKEN for Google Drive + Sheets.
 *
 * Usage:
 *   1. Put GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET into .env.local
 *      (and make sure http://127.0.0.1:42813/oauth2callback is listed in Authorized Redirect URIs
 *       in Google Cloud Console, OR use a Desktop App OAuth client).
 *   2. Run: npm run google-auth
 *   3. Click Sign In -> Allow in your browser.
 *   4. Refresh token is automatically saved into .env.local!
 */

import fs from "fs";
import path from "path";
import http from "http";
import { exec } from "child_process";
import { google } from "googleapis";

const PORT = 42813;
const REDIRECT_URI = `http://127.0.0.1:${PORT}/oauth2callback`;
const ENV_PATH = path.resolve(process.cwd(), ".env.local");

function loadEnvFile(filePath) {
  const vars = {};
  if (!fs.existsSync(filePath)) return vars;
  const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const k = trimmed.slice(0, eq).trim();
    const v = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    vars[k] = v;
  }
  return vars;
}

function upsertEnvVar(filePath, key, value) {
  let content = fs.existsSync(filePath) ? fs.readFileSync(filePath, "utf8") : "";
  const regex = new RegExp(`^${key}=.*$`, "m");
  if (regex.test(content)) {
    content = content.replace(regex, `${key}=${value}`);
  } else {
    if (content && !content.endsWith("\n")) content += "\n";
    content += `${key}=${value}\n`;
  }
  fs.writeFileSync(filePath, content, "utf8");
}

function openBrowser(url) {
  const cmd =
    process.platform === "win32"
      ? `start "" "${url}"`
      : process.platform === "darwin"
      ? `open "${url}"`
      : `xdg-open "${url}"`;
  exec(cmd, () => {});
}

async function main() {
  const fileEnv = loadEnvFile(ENV_PATH);
  const clientId = (process.env.GOOGLE_OAUTH_CLIENT_ID || fileEnv.GOOGLE_OAUTH_CLIENT_ID || "").trim();
  const clientSecret = (
    process.env.GOOGLE_OAUTH_CLIENT_SECRET ||
    fileEnv.GOOGLE_OAUTH_CLIENT_SECRET ||
    ""
  ).trim();

  if (!clientId || !clientSecret) {
    console.error("Missing GOOGLE_OAUTH_CLIENT_ID or GOOGLE_OAUTH_CLIENT_SECRET in .env.local or environment.");
    console.error(`Add them to ${ENV_PATH} and re-run: npm run google-auth`);
    process.exit(1);
  }

  const oauth2Client = new google.auth.OAuth2(clientId, clientSecret, REDIRECT_URI);
  const authUrl = oauth2Client.generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    scope: [
      "https://www.googleapis.com/auth/drive",
      "https://www.googleapis.com/auth/spreadsheets",
    ],
  });

  const server = http.createServer(async (req, res) => {
    try {
      const urlObj = new URL(req.url, `http://127.0.0.1:${PORT}`);
      if (urlObj.pathname !== "/oauth2callback") {
        res.writeHead(404);
        res.end("Not found");
        return;
      }

      const code = urlObj.searchParams.get("code");
      const err = urlObj.searchParams.get("error");

      if (err || !code) {
        res.writeHead(400, { "Content-Type": "text/html; charset=utf-8" });
        res.end(`<h2>Authorization failed: ${err || "missing code"}</h2>`);
        server.close();
        process.exit(1);
      }

      const { tokens } = await oauth2Client.getToken(code);
      if (!tokens.refresh_token) {
        res.writeHead(400, { "Content-Type": "text/html; charset=utf-8" });
        res.end(
          "<h2>No refresh_token returned.</h2><p>Go to myaccount.google.com/permissions, revoke previous access for this app, and run npm run google-auth again.</p>"
        );
        server.close();
        process.exit(1);
      }

      upsertEnvVar(ENV_PATH, "GOOGLE_OAUTH_REFRESH_TOKEN", tokens.refresh_token);

      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(
        "<h2 style='font-family:sans-serif;color:#10b981'>✅ Success! GOOGLE_OAUTH_REFRESH_TOKEN has been saved to .env.local.</h2><p style='font-family:sans-serif'>You can close this tab now.</p>"
      );

      console.log("\n✅ GOOGLE_OAUTH_REFRESH_TOKEN saved to .env.local!");
      server.close();
      process.exit(0);
    } catch (error) {
      res.writeHead(500, { "Content-Type": "text/plain" });
      res.end(`Error: ${error.message}`);
      console.error("OAuth exchange failed:", error.message);
      server.close();
      process.exit(1);
    }
  });

  server.listen(PORT, "127.0.0.1", () => {
    console.log(`\nListening on ${REDIRECT_URI}`);
    console.log("Opening Google consent screen in your browser...\n");
    console.log("If it does not open automatically, paste this URL in your browser:\n");
    console.log(authUrl + "\n");
    openBrowser(authUrl);
  });
}

main();
