import { getSupabaseAdmin } from "@/lib/supabase";
import {
  deleteDriveFile,
  listMediaFilesInFolder,
  ensureFilePublicReadable,
  uploadBufferToDrive,
  findPipelineRowByCode,
  pickRowField,
  updatePipelineRowByCode,
} from "@/lib/google";
import { upsertPropertyRecord, sendPushNotification } from "@/lib/push";
import { runTeamCCaptions } from "@/lib/pipeline/team-c";

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function escapeHtml(str = "") {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function extractFilenamePrefixNumber(name = "") {
  const match = String(name).trim().match(/^(\d{1,2})[_\-\s.]/);
  return match ? parseInt(match[1], 10) : Number.MAX_SAFE_INTEGER;
}

function sortRawMediaFiles(files = []) {
  return [...files].sort((a, b) => {
    const numA = extractFilenamePrefixNumber(a.name);
    const numB = extractFilenamePrefixNumber(b.name);
    if (numA !== numB) return numA - numB;
    return String(a.name || "").localeCompare(String(b.name || ""), "en", { numeric: true });
  });
}

function matchShotForFile(file, shots = []) {
  if (!Array.isArray(shots) || shots.length === 0) return null;

  // 1. Exact drive_file_id match
  const byId = shots.find((s) => s?.drive_file_id && s.drive_file_id === file.id);
  if (byId) return byId;

  // 2. Slot key prefix match (e.g. "01_hook.mp4" matches slot_key "01_hook")
  const lowerName = String(file.name || "").toLowerCase();
  const bySlot = shots.find(
    (s) => s?.slot_key && lowerName.startsWith(String(s.slot_key).toLowerCase())
  );
  if (bySlot) return bySlot;

  // 3. Numeric filename prefix match ("01_" -> shot_number 1)
  const prefixNum = extractFilenamePrefixNumber(file.name);
  if (prefixNum !== Number.MAX_SAFE_INTEGER) {
    const byNum = shots.find((s) => Number(s?.shot_number) === prefixNum);
    if (byNum) return byNum;
  }

  return null;
}

const FONT_IMPORT_CSS = `@import url('https://fonts.googleapis.com/css2?family=Noto+Sans+Thai:wght@500;700;800&display=swap');
* { box-sizing: border-box; margin: 0; padding: 0; }
body { width: 1080px; height: 1920px; background: transparent; font-family: 'Noto Sans Thai', sans-serif; }`;

// Full-bleed floating top HUD: clean semi-transparent IQI badge + compact top spec pill
function buildTopHudHtml(property) {
  const project = escapeHtml(property.project_name || property.property_code);
  const zone = escapeHtml(property.zone || property.property_type || "Thailand");
  const price = `฿${Number(property.price_thb || 0).toLocaleString("th-TH")}`;
  const code = escapeHtml(property.property_code || "");

  return `
<div class="hud">
  <div class="badge-row">
    <div class="iqi-pill">IQI · ${code}</div>
  </div>
  <div class="spec-pill">
    <span class="spec-title">${project}</span>
    <span class="spec-meta">${zone} · <strong class="spec-price">${price}</strong></span>
  </div>
</div>`;
}

const TOP_HUD_CSS = `${FONT_IMPORT_CSS}
.hud {
  width: 1080px;
  height: 1920px;
  padding: 86px 48px 0 48px;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 16px;
}
.iqi-pill {
  background: rgba(15, 23, 42, 0.62);
  border: 1.5px solid rgba(52, 211, 153, 0.72);
  color: #6ee7b7;
  font-size: 26px;
  font-weight: 700;
  padding: 10px 24px;
  border-radius: 999px;
  letter-spacing: 0.5px;
}
.spec-pill {
  max-width: 960px;
  background: rgba(2, 6, 23, 0.58);
  border: 1px solid rgba(255, 255, 255, 0.18);
  border-radius: 22px;
  padding: 16px 26px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.spec-title {
  color: #ffffff;
  font-size: 36px;
  font-weight: 800;
  line-height: 1.25;
  text-shadow: 0 2px 10px rgba(0,0,0,0.45);
}
.spec-meta {
  color: #e2e8f0;
  font-size: 28px;
  font-weight: 500;
}
.spec-price {
  color: #34d399;
  font-weight: 800;
}`;

// Per-shot readable Thai subtitle aligned near bottom safe zone
function buildSubtitleHtml(line) {
  return `
<div class="sub-wrap">
  <div class="sub-box">${escapeHtml(line)}</div>
</div>`;
}

const SUBTITLE_CSS = `${FONT_IMPORT_CSS}
.sub-wrap {
  width: 1080px;
  height: 1920px;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  padding: 0 56px 270px 56px;
}
.sub-box {
  max-width: 940px;
  background: rgba(2, 6, 23, 0.72);
  border: 1.5px solid rgba(255, 255, 255, 0.14);
  border-radius: 24px;
  padding: 22px 34px;
  text-align: center;
  color: #ffffff;
  font-size: 40px;
  font-weight: 700;
  line-height: 1.4;
  text-shadow: 0 2px 8px rgba(0, 0, 0, 0.7);
}`;

// Clean 2.5s closing CTA card
function buildClosingCtaHtml(property) {
  const project = escapeHtml(property.project_name || property.property_code);
  const zone = escapeHtml(property.zone || property.property_type || "Thailand");
  const price = `฿${Number(property.price_thb || 0).toLocaleString("th-TH")}`;
  const code = escapeHtml(property.property_code || "");

  return `
<div class="cta-canvas">
  <div class="cta-brand">IQI THAILAND</div>
  <div class="cta-project">${project}</div>
  <div class="cta-zone">${zone}</div>
  <div class="cta-price">${price}</div>
  <div class="cta-btn">สนใจนัดชม · ทักแชทแจ้งรหัส ${code}</div>
</div>`;
}

const CLOSING_CTA_CSS = `${FONT_IMPORT_CSS}
.cta-canvas {
  width: 1080px;
  height: 1920px;
  background: radial-gradient(circle at 50% 35%, #0f172a 0%, #020617 100%);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: 80px;
  gap: 24px;
}
.cta-brand {
  color: #34d399;
  font-size: 32px;
  font-weight: 800;
  letter-spacing: 4px;
  border: 2px solid rgba(52, 211, 153, 0.5);
  border-radius: 999px;
  padding: 12px 34px;
}
.cta-project {
  margin-top: 12px;
  color: #ffffff;
  font-size: 62px;
  font-weight: 800;
  line-height: 1.25;
}
.cta-zone {
  color: #cbd5e1;
  font-size: 38px;
  font-weight: 500;
}
.cta-price {
  color: #34d399;
  font-size: 74px;
  font-weight: 800;
  margin-top: 8px;
}
.cta-btn {
  margin-top: 28px;
  background: #10b981;
  color: #020617;
  font-size: 36px;
  font-weight: 800;
  padding: 24px 48px;
  border-radius: 999px;
}`;

async function submitAndPollShotstack(editPayload) {
  const apiKey = process.env.SHOTSTACK_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("Missing SHOTSTACK_API_KEY environment variable");
  }

  const stage = (process.env.SHOTSTACK_ENV || "v1").trim();
  const baseUrl = `https://api.shotstack.io/edit/${stage}`;

  const submitRes = await fetch(`${baseUrl}/render`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
    },
    body: JSON.stringify(editPayload),
    cache: "no-store",
  });

  if (!submitRes.ok) {
    const errText = await submitRes.text().catch(() => "");
    throw new Error(`Shotstack submit HTTP ${submitRes.status}: ${errText.slice(0, 400)}`);
  }

  const submitData = await submitRes.json();
  const renderId = submitData?.response?.id;
  if (!renderId) {
    throw new Error("Shotstack did not return a render id");
  }

  const maxAttempts = 60;
  for (let i = 0; i < maxAttempts; i++) {
    await sleep(4000);

    const pollRes = await fetch(`${baseUrl}/render/${encodeURIComponent(renderId)}`, {
      method: "GET",
      headers: { "x-api-key": apiKey },
      cache: "no-store",
    });

    if (!pollRes.ok) {
      continue;
    }

    const pollData = await pollRes.json();
    const status = pollData?.response?.status;
    if (status === "done" && pollData?.response?.url) {
      return {
        renderId,
        videoUrl: pollData.response.url,
      };
    }
    if (status === "failed") {
      throw new Error(
        `Shotstack render failed: ${pollData?.response?.error || "Unknown Shotstack error"}`
      );
    }
  }

  throw new Error(`Shotstack render timed out after polling (renderId=${renderId})`);
}

export async function runTeamBRender(propertyCode, { force = false, triggerTeamC = false } = {}) {
  if (!propertyCode) {
    throw new Error("Missing property_code");
  }

  const supabase = getSupabaseAdmin();
  const { data: property, error } = await supabase
    .from("properties")
    .select("*")
    .eq("property_code", propertyCode)
    .single();

  if (error || !property) {
    throw new Error(`Property ${propertyCode} not found in Supabase`);
  }

  if (
    !force &&
    property.final_video_url &&
    ["07_Review_Video", "08_Approved_To_Post", "09_Published"].includes(property.status)
  ) {
    return {
      ok: true,
      skipped: true,
      reason: "video_already_rendered",
      property,
    };
  }

  let driveRawId = property.drive_raw_id;
  let driveFinalId = property.drive_final_id;

  if (!driveRawId || !driveFinalId) {
    const { row } = await findPipelineRowByCode(propertyCode);
    driveRawId = driveRawId || pickRowField(row, ["Drive_Raw_ID"]);
    driveFinalId = driveFinalId || pickRowField(row, ["Drive_Final_ID"]);
  }

  if (!driveRawId || !driveFinalId) {
    throw new Error(`Missing Drive folder IDs (01_Raw_Clips / 02_Final_Video) for ${propertyCode}`);
  }

  const rawFiles = await listMediaFilesInFolder(driveRawId);
  if (rawFiles.length === 0) {
    throw new Error(`No image or video files found in 01_Raw_Clips for ${propertyCode}`);
  }

  // Sort clips strictly by filename prefix (01_, 02_, ...)
  const sortedFiles = sortRawMediaFiles(rawFiles).slice(0, 15);
  const storyboardShots = Array.isArray(property.storyboard_plan?.shots)
    ? property.storyboard_plan.shots
    : [];

  const mediaClips = [];
  const subtitleClips = [];
  let cursor = 0;

  for (let idx = 0; idx < sortedFiles.length; idx++) {
    const file = sortedFiles[idx];
    const directUrl = await ensureFilePublicReadable(file.id);
    const isVideo = String(file.mimeType || "").startsWith("video/");
    const matchedShot = matchShotForFile(file, storyboardShots);

    const parsedShotDur = Number(matchedShot?.duration_sec);
    const length =
      Number.isFinite(parsedShotDur) && parsedShotDur >= 1.5
        ? Math.min(8.0, Math.round(parsedShotDur * 10) / 10)
        : isVideo
        ? 4.0
        : 3.0;

    // Crisp Hard Cut — no white flash / fade transition between shots
    const clip = {
      asset: isVideo
        ? { type: "video", src: directUrl, volume: 0.45 }
        : { type: "image", src: directUrl },
      start: cursor,
      length,
      fit: "cover",
    };

    if (!isVideo) {
      clip.effect = idx % 2 === 0 ? "zoomIn" : "zoomOut";
    }

    mediaClips.push(clip);

    // Align Thai subtitle overlay with matching shot's voiceover_line
    const voiceoverLine = String(matchedShot?.voiceover_line || "").trim();
    if (voiceoverLine) {
      subtitleClips.push({
        asset: {
          type: "html",
          html: buildSubtitleHtml(voiceoverLine),
          css: SUBTITLE_CSS,
          width: 1080,
          height: 1920,
          background: "transparent",
        },
        start: cursor,
        length,
      });
    }

    cursor += length;
  }

  const footageDuration = Math.max(3, Math.round(cursor * 10) / 10);
  const closingCtaDuration = 2.5;
  const totalDuration = footageDuration + closingCtaDuration;

  // Track 1: Floating full-bleed top HUD (spans footage only, disappears cleanly on closing CTA card)
  const topHudTrack = {
    clips: [
      {
        asset: {
          type: "html",
          html: buildTopHudHtml(property),
          css: TOP_HUD_CSS,
          width: 1080,
          height: 1920,
          background: "transparent",
        },
        start: 0,
        length: footageDuration,
      },
    ],
  };

  // Track 2: Timed per-shot Thai subtitles + clean closing CTA card
  const subtitleAndCtaTrack = {
    clips: [
      ...subtitleClips,
      {
        asset: {
          type: "html",
          html: buildClosingCtaHtml(property),
          css: CLOSING_CTA_CSS,
          width: 1080,
          height: 1920,
          background: "#020617",
        },
        start: footageDuration,
        length: closingCtaDuration,
      },
    ],
  };

  const editPayload = {
    timeline: {
      background: "#020617",
      tracks: [topHudTrack, subtitleAndCtaTrack, { clips: mediaClips }],
    },
    output: {
      format: "mp4",
      fps: 30,
      size: {
        width: 1080,
        height: 1920,
      },
    },
  };

  // Submit & poll Shotstack
  const { renderId, videoUrl: shotstackVideoUrl } = await submitAndPollShotstack(editPayload);

  // Download MP4
  const mp4Res = await fetch(shotstackVideoUrl, { cache: "no-store" });
  if (!mp4Res.ok) {
    throw new Error(`Failed to download rendered MP4 from Shotstack (HTTP ${mp4Res.status})`);
  }
  const mp4Buffer = Buffer.from(await mp4Res.arrayBuffer());

  // Replace previous rough cut of the same name in 02_Final_Video (keeps re-edits clean)
  const fileName = `${property.property_code}_RoughCut_9x16.mp4`;
  const existingFinalFiles = await listMediaFilesInFolder(driveFinalId);
  const duplicates = existingFinalFiles.filter(
    (f) => String(f.name || "").toLowerCase() === fileName.toLowerCase()
  );
  if (duplicates.length > 0) {
    await Promise.all(duplicates.map((f) => deleteDriveFile(f.id)));
  }

  // Upload fresh rough cut to 02_Final_Video
  const uploaded = await uploadBufferToDrive({
    name: fileName,
    mimeType: "video/mp4",
    parentId: driveFinalId,
    buffer: mp4Buffer,
  });

  const nowIso = new Date().toISOString();

  // Update Google Sheet & Supabase to 07_Review_Video + Final_Video_URL
  await updatePipelineRowByCode(property.property_code, {
    Status: "07_Review_Video",
    Final_Video_URL: uploaded.webViewLink,
    Updated_At: nowIso,
  });

  const updatedProperty = await upsertPropertyRecord({
    property_code: property.property_code,
    status: "07_Review_Video",
    drive_raw_id: driveRawId,
    drive_final_id: driveFinalId,
    final_video_url: uploaded.webViewLink,
  });

  let teamCResult = null;
  if (triggerTeamC) {
    teamCResult = await runTeamCCaptions(property.property_code);
  } else {
    // Notify Team B that rough cut 9:16 is ready for Step 3 in-app review
    await sendPushNotification({
      role: "team_b",
      title: `คลิป 9:16 เสร็จแล้ว: ${property.property_code}`,
      message: `${property.project_name} พร้อมตรวจคลิปและส่งต่อทีม C ในแอปแล้ว`,
      url: "/",
    }).catch((pushErr) => {
      console.warn(`[Team B Render] Push warning for ${propertyCode}:`, pushErr.message);
    });
  }

  return {
    ok: true,
    skipped: false,
    render_id: renderId,
    clips_used: sortedFiles.length,
    subtitles_aligned: subtitleClips.length,
    duration_seconds: totalDuration,
    final_video_url: uploaded.webViewLink,
    property: teamCResult?.property || updatedProperty,
    team_c: teamCResult,
  };
}
