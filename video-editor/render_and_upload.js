import fs from "fs";
import path from "path";
import { execFileSync } from "child_process";
import { fileURLToPath } from "url";
import webpush from "web-push";
import {
  EDITOR_ROOT,
  ensureDir,
  getOutDir,
  getSupabaseAdmin,
  getWorkDir,
  loadLocalEnv,
  parseCliArgs,
  updatePipelineRowByCode,
  uploadFileToDrive,
} from "./lib/env.js";

const FPS = 30;

function trimVideoClip(inputPath, outputPath, trimStart, duration, hasAudio) {
  const vf =
    "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,fps=30,format=yuv420p";
  const args = [
    "-y",
    "-v",
    "error",
    "-ss",
    String(trimStart),
    "-i",
    inputPath,
    "-t",
    String(duration),
    "-vf",
    vf,
    "-c:v",
    "libx264",
    "-preset",
    "medium",
    "-crf",
    "18",
    "-movflags",
    "+faststart",
  ];

  if (hasAudio) {
    args.push("-af", "loudnorm=I=-16:TP=-1.5:LRA=11", "-c:a", "aac", "-ar", "48000", "-b:a", "192k");
  } else {
    args.push("-an");
  }

  args.push(outputPath);
  execFileSync("ffmpeg", args, { stdio: "inherit" });
}

function prepareImageClip(inputPath, outputPath) {
  const vf = "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920";
  execFileSync(
    "ffmpeg",
    ["-y", "-v", "error", "-i", inputPath, "-vf", vf, "-q:v", "2", outputPath],
    { stdio: "inherit" }
  );
}

function normalizeAudioTrack(inputPath, outputPath) {
  execFileSync(
    "ffmpeg",
    [
      "-y",
      "-v",
      "error",
      "-i",
      inputPath,
      "-af",
      "loudnorm=I=-14:TP=-1.5:LRA=11",
      "-c:a",
      "libmp3lame",
      "-ar",
      "48000",
      "-b:a",
      "192k",
      outputPath,
    ],
    { stdio: "inherit" }
  );
}

function extractClosingBackdropStill(firstClipPath, isVideo, outPath) {
  try {
    if (isVideo) {
      execFileSync(
        "ffmpeg",
        ["-y", "-v", "error", "-ss", "0.5", "-i", firstClipPath, "-frames:v", "1", "-q:v", "3", outPath],
        { stdio: "pipe" }
      );
    } else {
      fs.copyFileSync(firstClipPath, outPath);
    }
    return fs.existsSync(outPath);
  } catch {
    return false;
  }
}

function extractPreviewPngs(mp4Path, previewsDir, footageSec, totalSec) {
  ensureDir(previewsDir);
  for (const old of fs.readdirSync(previewsDir)) {
    fs.unlinkSync(path.join(previewsDir, old));
  }

  const shots = [
    { name: "01_hook_0.8s.png", ts: Math.min(0.85, Math.max(0.2, footageSec * 0.15)) },
    { name: "02_transit_4.0s.png", ts: Math.min(footageSec - 0.6, Math.max(3.6, footageSec * 0.3)) },
    { name: "03_mid_callout.png", ts: Math.min(footageSec - 0.5, footageSec * 0.56) },
    { name: "04_late_shot.png", ts: Math.min(footageSec - 0.4, footageSec * 0.82) },
    { name: "05_end_card.png", ts: Math.max(footageSec + 0.8, totalSec - 1.1) },
  ];

  const created = [];
  for (const s of shots) {
    const outPath = path.join(previewsDir, s.name);
    const clampedTs = Math.max(0, Math.min(totalSec - 0.1, Math.round(s.ts * 100) / 100));
    try {
      execFileSync(
        "ffmpeg",
        ["-y", "-v", "error", "-ss", String(clampedTs), "-i", mp4Path, "-frames:v", "1", outPath],
        { stdio: "pipe" }
      );
      if (fs.existsSync(outPath)) {
        created.push({ name: s.name, ts: clampedTs, path: outPath });
      }
    } catch {
      // Skip unreadable timestamp
    }
  }
  return created;
}

function runRemotionRender(propsFilePath, outputMp4Path) {
  const remotionCliJs = path.join(
    EDITOR_ROOT,
    "node_modules",
    "@remotion",
    "cli",
    "remotion-cli.js"
  );

  if (!fs.existsSync(remotionCliJs)) {
    throw new Error(
      `Remotion CLI not installed yet in video-editor/. Run:\n  cd video-editor && npm install`
    );
  }

  const remotionArgs = [
    remotionCliJs,
    "render",
    "remotion/index.js",
    "PropertyReel",
    outputMp4Path,
    `--props=${propsFilePath}`,
    "--codec=h264",
    "--crf=18",
    "--pixel-format=yuv420p",
    "--overwrite",
  ];

  console.log(`\n  🎬 Running Remotion CLI render -> ${outputMp4Path}`);
  execFileSync(process.execPath, remotionArgs, {
    cwd: EDITOR_ROOT,
    stdio: "inherit",
  });
}

async function notifyTeamBVideoReady(property, finalVideoUrl) {
  loadLocalEnv();
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const priv = process.env.VAPID_PRIVATE_KEY?.trim();
  if (!pub || !priv) return;

  try {
    webpush.setVapidDetails(process.env.VAPID_SUBJECT || "mailto:admin@iqi-app.com", pub, priv);
    const supabase = getSupabaseAdmin();
    const { data: subs } = await supabase
      .from("push_subscriptions")
      .select("*")
      .eq("role", "team_b");

    await Promise.all(
      (subs || []).map((sub) =>
        webpush
          .sendNotification(
            { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
            JSON.stringify({
              title: `คลิป 9:16 ไร้ลายน้ำเสร็จแล้ว: ${property.property_code}`,
              body: `${property.project_name} พร้อมตรวจใน Step 3 และส่งต่อทีม C แล้ว`,
              url: "/",
              videoUrl: finalVideoUrl,
            })
          )
          .catch(() => {})
      )
    );
  } catch (err) {
    console.warn("  ! Web Push warning (non-fatal):", err.message);
  }
}

export async function renderAndUpload(propertyCode, { skipUpload = false } = {}) {
  if (!propertyCode) {
    throw new Error("Missing --code <PROPERTY_CODE>");
  }

  console.log(
    `\n[Step 3 & 4/4] Trimming clips, rendering luxury 9:16 Remotion MP4, extracting previews for ${propertyCode}...`
  );

  const workDir = getWorkDir(propertyCode);
  const manifestPath = path.join(workDir, "manifest.json");
  const editPlanPath = path.join(workDir, "edit_plan.json");

  if (!fs.existsSync(manifestPath)) {
    throw new Error(`manifest.json not found for ${propertyCode}. Run pull_assets first.`);
  }
  if (!fs.existsSync(editPlanPath)) {
    throw new Error(`edit_plan.json not found for ${propertyCode}. Run analyze_clips first.`);
  }

  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const editPlan = JSON.parse(fs.readFileSync(editPlanPath, "utf8"));

  const trimmedDir = ensureDir(path.join(workDir, "trimmed"));
  const publicCurrentDir = ensureDir(path.join(EDITOR_ROOT, "public", "current"));
  const outDir = ensureDir(getOutDir());

  for (const f of fs.readdirSync(publicCurrentDir)) {
    fs.unlinkSync(path.join(publicCurrentDir, f));
  }

  const rawMap = new Map(manifest.visual_files.map((f) => [f.file_name, f]));
  const clipPlanMap = new Map((editPlan.clips || []).map((c) => [c.file_name, c]));

  const orderedNames =
    Array.isArray(editPlan.best_order) && editPlan.best_order.length > 0
      ? editPlan.best_order
      : (editPlan.clips || []).map((c) => c.file_name);

  const remotionClips = [];
  let firstTrimmedPath = null;
  let firstIsVideo = false;
  let totalFootageSec = 0;

  for (let i = 0; i < orderedNames.length; i++) {
    const fileName = orderedNames[i];
    const rawInfo = rawMap.get(fileName);
    const clipPlan = clipPlanMap.get(fileName);
    if (!rawInfo || !clipPlan) continue;

    const seqPrefix = String(i + 1).padStart(2, "0");
    const durationSec = Math.max(
      1.8,
      Math.round(
        (Number(clipPlan.duration_sec) ||
          Number(clipPlan.trim_end_sec - clipPlan.trim_start_sec) ||
          3.0) * 100
      ) / 100
    );
    const durationInFrames = Math.max(45, Math.round(durationSec * FPS));
    totalFootageSec += durationSec;

    if (rawInfo.media_type === "video") {
      const trimmedFileName = `${seqPrefix}_clip.mp4`;
      const trimmedPath = path.join(trimmedDir, trimmedFileName);
      console.log(
        `  ✂️  [${i + 1}/${orderedNames.length}] Trimming ${fileName} (${clipPlan.trim_start_sec}s -> ${clipPlan.trim_end_sec}s, ${durationSec}s)...`
      );
      trimVideoClip(
        rawInfo.local_path,
        trimmedPath,
        Number(clipPlan.trim_start_sec) || 0,
        durationSec,
        Boolean(clipPlan.has_audio)
      );
      fs.copyFileSync(trimmedPath, path.join(publicCurrentDir, trimmedFileName));

      if (!firstTrimmedPath) {
        firstTrimmedPath = trimmedPath;
        firstIsVideo = true;
      }

      remotionClips.push({
        id: `${seqPrefix}_${fileName}`,
        src: `current/${trimmedFileName}`,
        mediaType: "video",
        durationInFrames,
        hasAudio: Boolean(clipPlan.has_audio),
        zoneTag: clipPlan.zone_tag || "",
        subtitleText: clipPlan.subtitle_text || "",
        highlightWords: Array.isArray(clipPlan.highlight_words) ? clipPlan.highlight_words : [],
        specBadges: Array.isArray(clipPlan.spec_badges) ? clipPlan.spec_badges : [],
      });
    } else {
      const trimmedFileName = `${seqPrefix}_photo.jpg`;
      const trimmedPath = path.join(trimmedDir, trimmedFileName);
      console.log(`  🖼️  [${i + 1}/${orderedNames.length}] Preparing photo ${fileName} (${durationSec}s)...`);
      prepareImageClip(rawInfo.local_path, trimmedPath);
      fs.copyFileSync(trimmedPath, path.join(publicCurrentDir, trimmedFileName));

      if (!firstTrimmedPath) {
        firstTrimmedPath = trimmedPath;
        firstIsVideo = false;
      }

      remotionClips.push({
        id: `${seqPrefix}_${fileName}`,
        src: `current/${trimmedFileName}`,
        mediaType: "image",
        durationInFrames,
        hasAudio: false,
        zoneTag: clipPlan.zone_tag || "",
        subtitleText: clipPlan.subtitle_text || "",
        highlightWords: Array.isArray(clipPlan.highlight_words) ? clipPlan.highlight_words : [],
        specBadges: Array.isArray(clipPlan.spec_badges) ? clipPlan.spec_badges : [],
      });
    }
  }

  if (remotionClips.length === 0) {
    throw new Error("No valid clips found in edit_plan.json to render.");
  }

  // Extract blurred closing CTA backdrop still from the best Hook clip
  let closingBackdropFile = null;
  let closingBackdropType = "none";
  if (firstTrimmedPath) {
    const backdropOut = path.join(publicCurrentDir, "closing_backdrop.jpg");
    if (extractClosingBackdropStill(firstTrimmedPath, firstIsVideo, backdropOut)) {
      closingBackdropFile = "current/closing_backdrop.jpg";
      closingBackdropType = "image";
    }
  }

  // Optional normalized Voiceover track (if found in 01_Raw_Clips)
  let voiceoverFile = null;
  if (manifest.voiceover_file?.local_path && fs.existsSync(manifest.voiceover_file.local_path)) {
    const voOut = path.join(publicCurrentDir, "voiceover.mp3");
    console.log(`  🎙️  Normalizing voiceover track (${manifest.voiceover_file.file_name})...`);
    normalizeAudioTrack(manifest.voiceover_file.local_path, voOut);
    voiceoverFile = "current/voiceover.mp3";
  }

  // Optional auto-ducked BGM (video-editor/assets/bgm.mp3)
  let bgmFile = null;
  const bgmAssetPath = path.join(EDITOR_ROOT, "assets", "bgm.mp3");
  if (fs.existsSync(bgmAssetPath)) {
    fs.copyFileSync(bgmAssetPath, path.join(publicCurrentDir, "bgm.mp3"));
    bgmFile = "current/bgm.mp3";
    console.log("  🎵 Loaded optional background music (video-editor/assets/bgm.mp3)");
  }

  // Optional subtle SFX (video-editor/assets/sfx/whoosh.mp3 & pop.mp3)
  let sfxWhooshFile = null;
  let sfxPopFile = null;
  const whooshPath = path.join(EDITOR_ROOT, "assets", "sfx", "whoosh.mp3");
  const popPath = path.join(EDITOR_ROOT, "assets", "sfx", "pop.mp3");
  if (fs.existsSync(whooshPath)) {
    fs.copyFileSync(whooshPath, path.join(publicCurrentDir, "whoosh.mp3"));
    sfxWhooshFile = "current/whoosh.mp3";
    console.log("  🔊 Loaded optional whoosh SFX (assets/sfx/whoosh.mp3)");
  }
  if (fs.existsSync(popPath)) {
    fs.copyFileSync(popPath, path.join(publicCurrentDir, "pop.mp3"));
    sfxPopFile = "current/pop.mp3";
    console.log("  🔊 Loaded optional pop SFX (assets/sfx/pop.mp3)");
  }

  const closingDurationSec = Number(editPlan.closing_duration_sec) || 3.0;
  const remotionProps = {
    propertyCode: editPlan.property_code || propertyCode,
    projectName: editPlan.project_name || manifest.property?.project_name || propertyCode,
    hookHeadline: editPlan.hook_headline || "",
    priceLabel: editPlan.price_label || "",
    areaLabel: editPlan.area_label || "",
    floorLabel: editPlan.floor_label || "",
    locationLabel: editPlan.location_label || "",
    ownerPhone: editPlan.owner_phone || manifest.property?.owner_phone || "",
    highlights: Array.isArray(editPlan.highlights) ? editPlan.highlights : [],
    transitStops: Array.isArray(editPlan.transit_stops) ? editPlan.transit_stops : [],
    ctaContact: editPlan.cta_contact || `ทักแชทนัดชม · รหัส ${propertyCode}`,
    closingDurationSec,
    voiceoverFile,
    bgmFile,
    sfxWhooshFile,
    sfxPopFile,
    closingBackdropFile,
    closingBackdropType,
    clips: remotionClips,
  };

  const propsFilePath = path.join(workDir, "remotion_props.json");
  fs.writeFileSync(propsFilePath, JSON.stringify(remotionProps, null, 2), "utf8");

  const finalFileName = `${propertyCode}_final_9x16.mp4`;
  const outputMp4Path = path.join(outDir, finalFileName);

  runRemotionRender(propsFilePath, outputMp4Path);

  if (!fs.existsSync(outputMp4Path)) {
    throw new Error(`Expected rendered MP4 not found at ${outputMp4Path}`);
  }

  const sizeMb = (fs.statSync(outputMp4Path).size / (1024 * 1024)).toFixed(2);
  console.log(`\n  ✅ Rendered watermark-free MP4: ${outputMp4Path} (${sizeMb} MB)`);

  // Extract 5 preview PNG still frames for visual inspection
  const previewsDir = path.join(workDir, "previews");
  const previews = extractPreviewPngs(
    outputMp4Path,
    previewsDir,
    totalFootageSec,
    totalFootageSec + closingDurationSec
  );
  console.log(`  📸 Extracted ${previews.length} preview PNG frames to ${previewsDir}:`);
  previews.forEach((p) => console.log(`      - ${p.name} (t=${p.ts}s)`));

  if (skipUpload) {
    console.log("  ⏭️  --skip-upload set: skipped Google Drive upload & Supabase update.");
    return { ok: true, output_path: outputMp4Path, previews, uploaded: false };
  }

  if (!manifest.drive_final_id) {
    throw new Error(
      `Missing drive_final_id (02_Final_Video) for ${propertyCode}. Cannot upload to Google Drive.`
    );
  }

  console.log(`  ☁️  Uploading ${finalFileName} to Google Drive 02_Final_Video...`);
  const uploaded = await uploadFileToDrive({
    filePath: outputMp4Path,
    name: finalFileName,
    mimeType: "video/mp4",
    parentId: manifest.drive_final_id,
  });
  console.log(`  ✓ Uploaded to Drive: ${uploaded.webViewLink}`);

  const nowIso = new Date().toISOString();
  const supabase = getSupabaseAdmin();
  const { error: supaErr } = await supabase
    .from("properties")
    .update({
      status: "07_Review_Video",
      final_video_url: uploaded.webViewLink,
      updated_at: nowIso,
    })
    .eq("property_code", propertyCode);

  if (supaErr) {
    throw new Error(`Supabase status update failed: ${supaErr.message}`);
  }
  console.log("  ✓ Updated Supabase properties.status -> 07_Review_Video");

  await updatePipelineRowByCode(propertyCode, {
    Status: "07_Review_Video",
    Final_Video_URL: uploaded.webViewLink,
    Status_Updated_At: nowIso,
    Updated_At: nowIso,
  }).catch((err) => {
    console.warn("  ! Google Sheet sync warning (non-fatal):", err.message);
  });

  await notifyTeamBVideoReady(manifest.property, uploaded.webViewLink);

  console.log(
    `\n🎉 Done! Team B can now preview ${propertyCode} in Step 3 of the IQI PWA and click "ผ่าน → ส่งต่อทีม C".`
  );
  return {
    ok: true,
    output_path: outputMp4Path,
    previews,
    uploaded: true,
    final_video_url: uploaded.webViewLink,
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = parseCliArgs();
  renderAndUpload(args.code, { skipUpload: Boolean(args["skip-upload"]) }).catch((err) => {
    console.error("Render & upload failed:", err.message);
    process.exit(1);
  });
}
