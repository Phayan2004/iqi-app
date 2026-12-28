import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import {
  ensureDir,
  findPipelineRowByCode,
  getDriveClient,
  getSupabaseAdmin,
  getWorkDir,
  parseCliArgs,
} from "./lib/env.js";

function extractPrefixNumber(name = "") {
  const m = String(name).trim().match(/^(\d{1,2})[_\-\s.]/);
  return m ? parseInt(m[1], 10) : Number.MAX_SAFE_INTEGER;
}

function sortBySlotPrefix(files = []) {
  return [...files].sort((a, b) => {
    const na = extractPrefixNumber(a.name);
    const nb = extractPrefixNumber(b.name);
    if (na !== nb) return na - nb;
    return String(a.name || "").localeCompare(String(b.name || ""), "en", { numeric: true });
  });
}

function sanitizeFilename(name = "clip.mp4") {
  return String(name)
    .replace(/[\\/:*?"<>|]+/g, "_")
    .replace(/\s+/g, "_")
    .trim();
}

async function downloadDriveFile(drive, fileId, destPath) {
  const res = await drive.files.get(
    { fileId, alt: "media", supportsAllDrives: true },
    { responseType: "stream" }
  );

  await new Promise((resolve, reject) => {
    const out = fs.createWriteStream(destPath);
    res.data.on("error", reject);
    out.on("error", reject);
    out.on("finish", resolve);
    res.data.pipe(out);
  });
}

export async function pullAssets(propertyCode) {
  if (!propertyCode) {
    throw new Error("Missing --code <PROPERTY_CODE>");
  }

  console.log(`\n[Step 1/4] Pulling assets for ${propertyCode}...`);

  const supabase = getSupabaseAdmin();
  const { data: property, error } = await supabase
    .from("properties")
    .select("*")
    .eq("property_code", propertyCode)
    .single();

  if (error || !property) {
    throw new Error(`Property "${propertyCode}" not found in Supabase: ${error?.message || "no row"}`);
  }

  let driveRawId = property.drive_raw_id || "";
  let driveFinalId = property.drive_final_id || "";
  let driveFolderUrl = property.drive_folder_url || "";

  if (!driveRawId || !driveFinalId) {
    const { row } = await findPipelineRowByCode(propertyCode);
    if (row) {
      driveRawId = driveRawId || row.Drive_Raw_ID || "";
      driveFinalId = driveFinalId || row.Drive_Final_ID || "";
      driveFolderUrl = driveFolderUrl || row.Drive_Folder_URL || "";
    }
  }

  if (!driveRawId) {
    throw new Error(
      `Property ${propertyCode} has no Drive_Raw_ID (01_Raw_Clips). Make sure Team B setup ran first.`
    );
  }

  const drive = getDriveClient();
  const listRes = await drive.files.list({
    q: `'${driveRawId}' in parents and trashed = false and (mimeType contains 'video/' or mimeType contains 'image/' or mimeType contains 'audio/')`,
    fields: "files(id, name, mimeType, size, createdTime)",
    pageSize: 100,
    supportsAllDrives: true,
    includeItemsFromAllDrives: true,
  });

  const allFiles = listRes.data.files || [];
  if (allFiles.length === 0) {
    throw new Error(`No media files found in Google Drive 01_Raw_Clips (${driveRawId}) for ${propertyCode}.`);
  }

  const visualFiles = sortBySlotPrefix(
    allFiles.filter((f) => String(f.mimeType).startsWith("video/") || String(f.mimeType).startsWith("image/"))
  );
  const audioFiles = sortBySlotPrefix(
    allFiles.filter((f) => String(f.mimeType).startsWith("audio/"))
  );

  if (visualFiles.length === 0) {
    throw new Error(`No image or video files found in 01_Raw_Clips for ${propertyCode}.`);
  }

  const workDir = ensureDir(getWorkDir(propertyCode));
  const rawDir = ensureDir(path.join(workDir, "raw"));

  // Clean old raw files from previous runs so stale clips don't leak in
  for (const existing of fs.readdirSync(rawDir)) {
    fs.unlinkSync(path.join(rawDir, existing));
  }

  const downloadedVisuals = [];
  for (let i = 0; i < visualFiles.length; i++) {
    const file = visualFiles[i];
    const safeName = sanitizeFilename(file.name);
    const localPath = path.join(rawDir, safeName);
    console.log(`  ↓ [${i + 1}/${visualFiles.length}] Downloading ${safeName} (${file.mimeType})...`);
    await downloadDriveFile(drive, file.id, localPath);

    downloadedVisuals.push({
      drive_file_id: file.id,
      original_name: file.name,
      file_name: safeName,
      mime_type: file.mimeType,
      media_type: String(file.mimeType).startsWith("video/") ? "video" : "image",
      size_bytes: Number(file.size || fs.statSync(localPath).size),
      local_path: localPath,
    });
  }

  let downloadedVoiceover = null;
  if (audioFiles.length > 0) {
    const vo = audioFiles[0];
    const safeName = sanitizeFilename(vo.name);
    const localPath = path.join(rawDir, safeName);
    console.log(`  ↓ Downloading voiceover track: ${safeName}...`);
    await downloadDriveFile(drive, vo.id, localPath);
    downloadedVoiceover = {
      drive_file_id: vo.id,
      file_name: safeName,
      mime_type: vo.mimeType,
      local_path: localPath,
    };
  }

  const manifest = {
    property_code: propertyCode,
    pulled_at: new Date().toISOString(),
    drive_raw_id: driveRawId,
    drive_final_id: driveFinalId,
    drive_folder_url: driveFolderUrl,
    property: {
      property_code: property.property_code,
      project_name: property.project_name,
      property_type: property.property_type,
      zone: property.zone,
      price_thb: property.price_thb,
      specs_summary: property.specs_summary,
      owner_name: property.owner_name,
      owner_phone: property.owner_phone,
      raw_post_text: property.raw_post_text,
      storyboard_plan: property.storyboard_plan || null,
    },
    visual_files: downloadedVisuals,
    voiceover_file: downloadedVoiceover,
  };

  const manifestPath = path.join(workDir, "manifest.json");
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), "utf8");
  console.log(`  ✓ Saved ${downloadedVisuals.length} visual clip(s) to ${rawDir}`);

  return manifest;
}

// Allow standalone CLI execution: node video-editor/pull_assets.js --code RE-0525
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = parseCliArgs();
  pullAssets(args.code).catch((err) => {
    console.error("Pull assets failed:", err.message);
    process.exit(1);
  });
}
