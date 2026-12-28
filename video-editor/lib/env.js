import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { Readable } from "stream";
import { createClient } from "@supabase/supabase-js";
import { google } from "googleapis";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const EDITOR_ROOT = path.resolve(__dirname, "..");
export const REPO_ROOT = path.resolve(EDITOR_ROOT, "..");
export const MASTER_SPREADSHEET_ID = "14w-t5PPKViqENGrCdE_FsDEJQKXzwNpp4gVtMYaRURs";

let envLoaded = false;

export function loadLocalEnv() {
  if (envLoaded) return;
  const candidates = [
    path.join(REPO_ROOT, ".env.local"),
    path.join(REPO_ROOT, ".env"),
  ];

  for (const filePath of candidates) {
    if (!fs.existsSync(filePath)) continue;
    const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/);
    for (const raw of lines) {
      const line = raw.trim();
      if (!line || line.startsWith("#")) continue;
      const eq = line.indexOf("=");
      if (eq === -1) continue;
      const key = line.slice(0, eq).trim();
      const val = line.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
      if (key && !(key in process.env)) {
        process.env[key] = val;
      }
    }
  }
  envLoaded = true;
}

export function getSupabaseAdmin() {
  loadLocalEnv();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) {
    throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local");
  }
  return createClient(url, key, { auth: { persistSession: false } });
}

export function getGoogleAuth() {
  loadLocalEnv();

  if (
    process.env.GOOGLE_OAUTH_CLIENT_ID &&
    process.env.GOOGLE_OAUTH_CLIENT_SECRET &&
    process.env.GOOGLE_OAUTH_REFRESH_TOKEN
  ) {
    const oauth2Client = new google.auth.OAuth2(
      process.env.GOOGLE_OAUTH_CLIENT_ID.trim(),
      process.env.GOOGLE_OAUTH_CLIENT_SECRET.trim()
    );
    oauth2Client.setCredentials({
      refresh_token: process.env.GOOGLE_OAUTH_REFRESH_TOKEN.trim(),
    });
    return oauth2Client;
  }

  const scopes = [
    "https://www.googleapis.com/auth/spreadsheets",
    "https://www.googleapis.com/auth/drive",
  ];

  if (process.env.GOOGLE_SERVICE_ACCOUNT_JSON) {
    const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON.trim();
    const creds = raw.startsWith("{")
      ? JSON.parse(raw)
      : JSON.parse(Buffer.from(raw, "base64").toString("utf8"));
    return new google.auth.JWT({
      email: creds.client_email,
      key: String(creds.private_key || "").replace(/\\n/g, "\n"),
      scopes,
    });
  }

  if (process.env.GOOGLE_CLIENT_EMAIL && process.env.GOOGLE_PRIVATE_KEY) {
    return new google.auth.JWT({
      email: process.env.GOOGLE_CLIENT_EMAIL.trim(),
      key: process.env.GOOGLE_PRIVATE_KEY.replace(/\\n/g, "\n"),
      scopes,
    });
  }

  throw new Error("Missing Google OAuth2 / Service Account credentials in .env.local");
}

export function getDriveClient() {
  return google.drive({ version: "v3", auth: getGoogleAuth() });
}

export function getSheetsClient() {
  return google.sheets({ version: "v4", auth: getGoogleAuth() });
}

function normalizeKey(k = "") {
  return String(k).trim().toLowerCase().replace(/[^a-z0-9]/g, "");
}

function colIndexToLetter(indexZeroBased) {
  let num = indexZeroBased + 1;
  let letters = "";
  while (num > 0) {
    const rem = (num - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    num = Math.floor((num - 1) / 26);
  }
  return letters;
}

export async function findPipelineRowByCode(propertyCode) {
  const sheets = getSheetsClient();
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: MASTER_SPREADSHEET_ID,
    range: "'Properties_Pipeline'!A:ZZ",
    valueRenderOption: "UNFORMATTED_VALUE",
  });
  const values = res.data.values || [];
  if (values.length < 2) return { headers: [], row: null };

  const headers = values[0].map((h) => String(h || "").trim());
  const codeIdx = headers.findIndex((h) => normalizeKey(h) === "propertycode");
  if (codeIdx === -1) return { headers, row: null };

  const target = String(propertyCode).trim().toUpperCase();
  for (let i = 1; i < values.length; i++) {
    const line = values[i] || [];
    if (String(line[codeIdx] || "").trim().toUpperCase() === target) {
      const obj = { _rowNumber: i + 1 };
      headers.forEach((h, idx) => {
        if (h) obj[h] = line[idx] !== undefined && line[idx] !== null ? String(line[idx]).trim() : "";
      });
      return { headers, row: obj };
    }
  }
  return { headers, row: null };
}

export async function updatePipelineRowByCode(propertyCode, updates) {
  const sheets = getSheetsClient();
  const { headers, row } = await findPipelineRowByCode(propertyCode);
  if (!row) return { updated: false };

  const normUpdates = new Map();
  for (const [k, v] of Object.entries(updates || {})) {
    if (v !== undefined) normUpdates.set(normalizeKey(k), v);
  }

  const data = [];
  headers.forEach((h, idx) => {
    const nk = normalizeKey(h);
    if (normUpdates.has(nk)) {
      data.push({
        range: `'Properties_Pipeline'!${colIndexToLetter(idx)}${row._rowNumber}`,
        values: [[normUpdates.get(nk) ?? ""]],
      });
    }
  });

  if (data.length === 0) return { updated: false };

  await sheets.spreadsheets.values.batchUpdate({
    spreadsheetId: MASTER_SPREADSHEET_ID,
    requestBody: { valueInputOption: "USER_ENTERED", data },
  });
  return { updated: true, cells: data.length };
}

export async function uploadFileToDrive({ filePath, name, mimeType, parentId }) {
  const drive = getDriveClient();

  // Replace previous file with identical name in target folder
  const existing = await drive.files.list({
    q: `'${parentId}' in parents and trashed = false and name = '${name.replace(/'/g, "\\'")}'`,
    fields: "files(id, name)",
    supportsAllDrives: true,
    includeItemsFromAllDrives: true,
  });

  for (const oldFile of existing.data.files || []) {
    try {
      await drive.files.delete({ fileId: oldFile.id, supportsAllDrives: true });
    } catch {
      // Ignore deletion errors
    }
  }

  const res = await drive.files.create({
    requestBody: { name, parents: [parentId] },
    media: {
      mimeType,
      body: fs.createReadStream(filePath),
    },
    fields: "id, name, webViewLink, webContentLink",
    supportsAllDrives: true,
  });

  const file = res.data;
  try {
    await drive.permissions.create({
      fileId: file.id,
      supportsAllDrives: true,
      requestBody: { role: "reader", type: "anyone" },
    });
  } catch {
    // Non-fatal if inherited or restricted
  }

  return {
    id: file.id,
    name: file.name,
    webViewLink: file.webViewLink || `https://drive.google.com/file/d/${file.id}/view`,
  };
}

export function getWorkDir(propertyCode) {
  return path.join(EDITOR_ROOT, "work", String(propertyCode).trim());
}

export function getOutDir() {
  return path.join(EDITOR_ROOT, "out");
}

export function parseCliArgs(argv = process.argv.slice(2)) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token.startsWith("--")) {
      const key = token.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith("--")) {
        args[key] = true;
      } else {
        args[key] = next;
        i += 1;
      }
    }
  }
  return args;
}

export function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
  return dirPath;
}
