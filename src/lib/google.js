import { Readable } from "stream";
import { google } from "googleapis";

// Master IQI Google Sheet ID — strictly locked so no other spreadsheet is ever modified
export const MASTER_SPREADSHEET_ID = "14w-t5PPKViqENGrCdE_FsDEJQKXzwNpp4gVtMYaRURs";

export const SHEET_TABS = {
  TARGET_GROUPS: "Target_FB_Groups",
  AI_FILTER_RULES: "AI_Filter_Rules",
  PIPELINE: "Properties_Pipeline",
};

const CANONICAL_PIPELINE_HEADERS = [
  "Property_Code",
  "Status",
  "Project_Name",
  "Property_Type",
  "Zone",
  "Price_THB",
  "Specs_Summary",
  "Owner_Name",
  "Owner_Phone",
  "Source_URL",
  "DDproperty_Check_Status",
  "AI_Score",
  "AI_Score_Reason",
  "Drive_Root_ID",
  "Drive_Raw_ID",
  "Drive_Final_ID",
  "Drive_Folder_URL",
  "Voiceover_Script",
  "Final_Video_URL",
  "Post_Caption",
  "Updated_At",
  "Created_At",
];

function normalizeKey(key = "") {
  return String(key).trim().toLowerCase().replace(/[^a-z0-9]/g, "");
}

function getSpreadsheetId() {
  const configured = process.env.GOOGLE_SHEET_ID?.trim();
  if (configured && configured !== MASTER_SPREADSHEET_ID) {
    throw new Error(
      `Refusing to access spreadsheet "${configured}". Only Master Pipeline spreadsheet "${MASTER_SPREADSHEET_ID}" is allowed.`
    );
  }
  return MASTER_SPREADSHEET_ID;
}

function parseServiceAccountJson(raw) {
  const trimmed = raw.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const decoded = Buffer.from(trimmed, "base64").toString("utf8");
    return JSON.parse(decoded);
  }
}

export function getGoogleAuth() {
  // Mode 1: OAuth2 Refresh Token (recommended for personal My Drive storage quota)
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

  // Mode 2: Service Account JSON (raw or base64)
  const scopes = [
    "https://www.googleapis.com/auth/spreadsheets",
    "https://www.googleapis.com/auth/drive",
  ];

  if (process.env.GOOGLE_SERVICE_ACCOUNT_JSON) {
    const creds = parseServiceAccountJson(process.env.GOOGLE_SERVICE_ACCOUNT_JSON);
    return new google.auth.JWT({
      email: creds.client_email,
      key: String(creds.private_key || "").replace(/\\n/g, "\n"),
      scopes,
    });
  }

  // Mode 3: Service Account email + private key env vars
  if (process.env.GOOGLE_CLIENT_EMAIL && process.env.GOOGLE_PRIVATE_KEY) {
    return new google.auth.JWT({
      email: process.env.GOOGLE_CLIENT_EMAIL.trim(),
      key: process.env.GOOGLE_PRIVATE_KEY.replace(/\\n/g, "\n"),
      scopes,
    });
  }

  throw new Error(
    "Missing Google credentials. Configure GOOGLE_OAUTH_* refresh token or GOOGLE_SERVICE_ACCOUNT_JSON / GOOGLE_CLIENT_EMAIL + GOOGLE_PRIVATE_KEY."
  );
}

export function getSheetsClient() {
  return google.sheets({ version: "v4", auth: getGoogleAuth() });
}

export function getDriveClient() {
  return google.drive({ version: "v3", auth: getGoogleAuth() });
}

function columnIndexToLetter(indexZeroBased) {
  let num = indexZeroBased + 1;
  let letters = "";
  while (num > 0) {
    const rem = (num - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    num = Math.floor((num - 1) / 26);
  }
  return letters;
}

export function pickRowField(row, candidateNames = []) {
  if (!row || typeof row !== "object") return "";
  const normMap = new Map();
  for (const [k, v] of Object.entries(row)) {
    if (k === "_rowNumber") continue;
    normMap.set(normalizeKey(k), v);
  }
  for (const name of candidateNames) {
    const val = normMap.get(normalizeKey(name));
    if (val !== undefined && val !== null && String(val).trim() !== "") {
      return String(val).trim();
    }
  }
  return "";
}

export async function readSheetTab(tabName) {
  const sheets = getSheetsClient();
  const spreadsheetId = getSpreadsheetId();
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: `'${tabName}'!A:ZZ`,
    valueRenderOption: "UNFORMATTED_VALUE",
  });

  const values = res.data.values || [];
  if (values.length === 0) {
    return { headers: [], rows: [] };
  }

  const headers = values[0].map((h) => String(h || "").trim());
  const rows = [];

  for (let i = 1; i < values.length; i++) {
    const line = values[i] || [];
    const hasContent = line.some((cell) => String(cell ?? "").trim() !== "");
    if (!hasContent) continue;

    const obj = { _rowNumber: i + 1 };
    headers.forEach((header, idx) => {
      if (header) {
        obj[header] = line[idx] !== undefined && line[idx] !== null ? String(line[idx]).trim() : "";
      }
    });
    rows.push(obj);
  }

  return { headers, rows };
}

export function normalizeSourceUrl(url = "") {
  const trimmed = String(url || "").trim();
  if (!trimmed) return "";
  try {
    const u = new URL(trimmed);
    const keepParams = new URLSearchParams();
    for (const [k, v] of u.searchParams.entries()) {
      const lower = k.toLowerCase();
      if (
        lower === "story_fbid" ||
        lower === "id" ||
        lower === "multi_permalinks" ||
        lower === "v" ||
        lower === "fbid"
      ) {
        keepParams.set(k, v);
      }
    }
    const cleanPath = u.pathname.replace(/\/+$/, "");
    const qs = keepParams.toString();
    return `${u.hostname.toLowerCase().replace(/^www\./, "")}${cleanPath}${qs ? `?${qs}` : ""}`;
  } catch {
    return trimmed.toLowerCase().replace(/\/+$/, "");
  }
}

export async function getTargetFbGroups() {
  const { rows } = await readSheetTab(SHEET_TABS.TARGET_GROUPS);
  const groups = [];

  for (const row of rows) {
    const activeVal = pickRowField(row, ["Active", "Enabled", "Status", "Is_Active"]).toLowerCase();
    if (["false", "no", "0", "inactive", "disabled", "off", "ปิด"].includes(activeVal)) {
      continue;
    }

    let url = pickRowField(row, ["Group_URL", "FB_Group_URL", "URL", "Link", "Facebook_Group_URL"]);
    if (!url) {
      // Fallback: inspect any cell that looks like a Facebook URL
      const found = Object.values(row).find(
        (v) => typeof v === "string" && /^https?:\/\/(www\.|m\.|web\.)?facebook\.com\//i.test(v.trim())
      );
      if (found) url = found.trim();
    }

    if (url && /^https?:\/\//i.test(url)) {
      groups.push({
        url,
        name: pickRowField(row, ["Group_Name", "Name", "Label"]) || url,
        zone: pickRowField(row, ["Zone", "Area", "Location"]),
      });
    }
  }

  return groups;
}

export async function getAiFilterRules() {
  const { rows } = await readSheetTab(SHEET_TABS.AI_FILTER_RULES);
  let minPriceThb = 2000000;
  const rulesText = [];

  for (const row of rows) {
    const activeVal = pickRowField(row, ["Active", "Enabled", "Status", "Is_Active"]).toLowerCase();
    if (["false", "no", "0", "inactive", "disabled", "off", "ปิด"].includes(activeVal)) {
      continue;
    }

    const key = pickRowField(row, ["Rule_Key", "Rule_Name", "Rule", "Key", "Category", "Field"]);
    const value = pickRowField(row, ["Rule_Value", "Value", "Description", "Detail", "Prompt_Rule", "Criteria"]);
    const notes = pickRowField(row, ["Notes", "Note", "Remark"]);

    const combined = [key, value, notes].filter(Boolean).join(" : ");
    if (combined) {
      rulesText.push(`- ${combined}`);
    }

    // Parse min price if specified in rules (always keep floor >= 2,000,000 THB)
    if (/min.?price|price.?min|ราคาขั้นต่ำ/i.test(combined)) {
      const digits = (value || combined).replace(/,/g, "").match(/\d{6,}/);
      if (digits) {
        const parsed = Number(digits[0]);
        if (Number.isFinite(parsed) && parsed > minPriceThb) {
          minPriceThb = parsed;
        }
      }
    }
  }

  return {
    minPriceThb: Math.max(2000000, minPriceThb),
    rulesText: rulesText.join("\n"),
    rawRows: rows,
  };
}

export function extractCodeNumber(code = "") {
  const match = String(code || "").trim().match(/RE-(\d+)/i);
  return match ? parseInt(match[1], 10) : 0;
}

export function formatPropertyCode(num) {
  return `RE-${String(num).padStart(4, "0")}`;
}

export async function getPipelineState() {
  const { headers, rows } = await readSheetTab(SHEET_TABS.PIPELINE);
  const existingSourceUrls = new Set();
  let maxCodeNumber = 0;

  for (const row of rows) {
    const code = pickRowField(row, ["Property_Code", "Code"]);
    const n = extractCodeNumber(code);
    if (n > maxCodeNumber) maxCodeNumber = n;

    const sourceUrl = pickRowField(row, ["Source_URL", "SourceUrl", "Post_URL", "FB_URL"]);
    const norm = normalizeSourceUrl(sourceUrl);
    if (norm) existingSourceUrls.add(norm);
  }

  return {
    headers: headers.length > 0 ? headers : CANONICAL_PIPELINE_HEADERS,
    rows,
    existingSourceUrls,
    maxCodeNumber,
  };
}

export async function findPipelineRowByCode(propertyCode) {
  const { headers, rows } = await readSheetTab(SHEET_TABS.PIPELINE);
  const target = String(propertyCode || "").trim().toUpperCase();
  const row = rows.find(
    (r) => pickRowField(r, ["Property_Code", "Code"]).toUpperCase() === target
  );
  return { headers, row: row || null };
}

export async function appendPipelineRow(record) {
  const sheets = getSheetsClient();
  const spreadsheetId = getSpreadsheetId();
  const { headers } = await readSheetTab(SHEET_TABS.PIPELINE);
  const targetHeaders = headers.length > 0 ? headers : CANONICAL_PIPELINE_HEADERS;

  const normRecord = new Map();
  for (const [k, v] of Object.entries(record || {})) {
    normRecord.set(normalizeKey(k), v);
  }

  const rowValues = targetHeaders.map((header) => {
    const val = normRecord.get(normalizeKey(header));
    return val === undefined || val === null ? "" : val;
  });

  await sheets.spreadsheets.values.append({
    spreadsheetId,
    range: `'${SHEET_TABS.PIPELINE}'!A1`,
    valueInputOption: "USER_ENTERED",
    insertDataOption: "INSERT_ROWS",
    requestBody: {
      values: [rowValues],
    },
  });
}

export async function updatePipelineRowByCode(propertyCode, updates) {
  const sheets = getSheetsClient();
  const spreadsheetId = getSpreadsheetId();
  const { headers, row } = await findPipelineRowByCode(propertyCode);

  if (!row) {
    return { updated: false, reason: "row_not_found" };
  }

  const normUpdates = new Map();
  for (const [k, v] of Object.entries(updates || {})) {
    if (v !== undefined) {
      normUpdates.set(normalizeKey(k), v);
    }
  }

  const data = [];
  headers.forEach((header, colIdx) => {
    const normH = normalizeKey(header);
    if (normUpdates.has(normH)) {
      const colLetter = columnIndexToLetter(colIdx);
      data.push({
        range: `'${SHEET_TABS.PIPELINE}'!${colLetter}${row._rowNumber}`,
        values: [[normUpdates.get(normH) ?? ""]],
      });
    }
  });

  if (data.length === 0) {
    return { updated: false, reason: "no_matching_columns" };
  }

  await sheets.spreadsheets.values.batchUpdate({
    spreadsheetId,
    requestBody: {
      valueInputOption: "USER_ENTERED",
      data,
    },
  });

  return { updated: true, rowNumber: row._rowNumber, cellsUpdated: data.length };
}

export async function createDriveFolder(name, parentId = null) {
  const drive = getDriveClient();
  const requestBody = {
    name,
    mimeType: "application/vnd.google-apps.folder",
  };
  if (parentId) {
    requestBody.parents = [parentId];
  }

  const res = await drive.files.create({
    requestBody,
    fields: "id, name, webViewLink",
    supportsAllDrives: true,
  });

  const folder = res.data;
  return {
    id: folder.id,
    name: folder.name,
    webViewLink:
      folder.webViewLink || `https://drive.google.com/drive/folders/${folder.id}`,
  };
}

export async function listMediaFilesInFolder(folderId) {
  if (!folderId) return [];
  const drive = getDriveClient();

  const res = await drive.files.list({
    q: `'${folderId}' in parents and trashed = false and (mimeType contains 'image/' or mimeType contains 'video/')`,
    fields: "files(id, name, mimeType, size, webViewLink, webContentLink, createdTime)",
    orderBy: "name asc",
    pageSize: 100,
    supportsAllDrives: true,
    includeItemsFromAllDrives: true,
  });

  return res.data.files || [];
}

export async function ensureFilePublicReadable(fileId) {
  const drive = getDriveClient();
  try {
    await drive.permissions.create({
      fileId,
      supportsAllDrives: true,
      requestBody: {
        role: "reader",
        type: "anyone",
      },
    });
  } catch (err) {
    // Ignore if already shared or restricted by domain policy; caller will still attempt direct URL
    console.warn(`[Google Drive] Permission warning for ${fileId}:`, err.message);
  }

  return `https://drive.usercontent.google.com/download?id=${fileId}&export=download&confirm=t`;
}

export async function uploadBufferToDrive({ name, mimeType, parentId, buffer }) {
  const drive = getDriveClient();
  const requestBody = { name };
  if (parentId) {
    requestBody.parents = [parentId];
  }

  const res = await drive.files.create({
    requestBody,
    media: {
      mimeType,
      body: Readable.from(buffer),
    },
    fields: "id, name, webViewLink, webContentLink",
    supportsAllDrives: true,
  });

  const file = res.data;
  await ensureFilePublicReadable(file.id);

  return {
    id: file.id,
    name: file.name,
    webViewLink: file.webViewLink || `https://drive.google.com/file/d/${file.id}/view`,
    webContentLink: file.webContentLink || "",
  };
}

export async function deleteDriveFile(fileId) {
  if (!fileId) return;
  const drive = getDriveClient();
  try {
    await drive.files.delete({
      fileId,
      supportsAllDrives: true,
    });
  } catch (err) {
    // Ignore 404 or already deleted files
    console.warn(`[Google Drive] Delete warning for ${fileId}:`, err.message);
  }
}

export async function createDriveResumableUploadSession({
  name,
  mimeType,
  fileSize,
  parentId,
  origin,
}) {
  const auth = getGoogleAuth();
  const tokenRes = await auth.getAccessToken();
  const accessToken = typeof tokenRes === "string" ? tokenRes : tokenRes?.token;
  if (!accessToken) {
    throw new Error("Failed to obtain Google OAuth access token for resumable upload");
  }

  const headers = {
    Authorization: `Bearer ${accessToken}`,
    "Content-Type": "application/json; charset=UTF-8",
    "X-Upload-Content-Type": mimeType || "application/octet-stream",
  };
  if (Number.isFinite(Number(fileSize)) && Number(fileSize) > 0) {
    headers["X-Upload-Content-Length"] = String(Math.round(Number(fileSize)));
  }
  // Crucial for browser direct PUT CORS: bind Drive's resumable session to caller Origin
  if (origin) {
    headers.Origin = origin;
  }

  const metadata = { name };
  if (parentId) {
    metadata.parents = [parentId];
  }

  const res = await fetch(
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true&fields=id,name,webViewLink",
    {
      method: "POST",
      headers,
      body: JSON.stringify(metadata),
      cache: "no-store",
    }
  );

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Google Drive resumable init HTTP ${res.status}: ${errText.slice(0, 400)}`);
  }

  const uploadUrl = res.headers.get("location");
  if (!uploadUrl) {
    throw new Error("Google Drive did not return a resumable upload Location URL");
  }

  return { uploadUrl, name };
}
