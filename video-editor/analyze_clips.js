import fs from "fs";
import path from "path";
import { execFileSync } from "child_process";
import { fileURLToPath } from "url";
import { ensureDir, getWorkDir, loadLocalEnv, parseCliArgs } from "./lib/env.js";

const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504]);

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function probeMedia(filePath) {
  try {
    const out = execFileSync(
      "ffprobe",
      [
        "-v",
        "error",
        "-print_format",
        "json",
        "-show_format",
        "-show_streams",
        filePath,
      ],
      { encoding: "utf8", maxBuffer: 10 * 1024 * 1024 }
    );
    const data = JSON.parse(out);
    const videoStream = (data.streams || []).find((s) => s.codec_type === "video");
    const audioStream = (data.streams || []).find((s) => s.codec_type === "audio");
    const duration = Number(data.format?.duration || videoStream?.duration || 0);

    return {
      duration_sec: Number.isFinite(duration) ? Math.round(duration * 100) / 100 : 0,
      width: Number(videoStream?.width || 0),
      height: Number(videoStream?.height || 0),
      has_audio: Boolean(audioStream),
    };
  } catch (err) {
    console.warn(`  ! ffprobe warning for ${path.basename(filePath)}: ${err.message}`);
    return { duration_sec: 0, width: 0, height: 0, has_audio: false };
  }
}

function extractKeyframes(fileInfo, probe, framesDir) {
  const extracted = [];

  if (fileInfo.media_type === "image") {
    const outPath = path.join(framesDir, `${path.parse(fileInfo.file_name).name}_img.jpg`);
    execFileSync(
      "ffmpeg",
      [
        "-y",
        "-v",
        "error",
        "-i",
        fileInfo.local_path,
        "-vf",
        "scale=-2:'min(640,ih)'",
        "-q:v",
        "5",
        outPath,
      ],
      { stdio: "pipe" }
    );
    extracted.push({
      timestamp_sec: 0,
      mimeType: "image/jpeg",
      data: fs.readFileSync(outPath).toString("base64"),
    });
    return extracted;
  }

  const dur = Math.max(1, probe.duration_sec || 4);
  const sampleFractions = dur <= 3.5 ? [0.1, 0.45, 0.8] : [0.06, 0.24, 0.48, 0.72, 0.9];

  for (let i = 0; i < sampleFractions.length; i++) {
    const ts = Math.max(0, Math.min(dur - 0.1, Math.round(dur * sampleFractions[i] * 100) / 100));
    const outPath = path.join(framesDir, `${path.parse(fileInfo.file_name).name}_f${i}.jpg`);
    try {
      execFileSync(
        "ffmpeg",
        [
          "-y",
          "-v",
          "error",
          "-ss",
          String(ts),
          "-i",
          fileInfo.local_path,
          "-frames:v",
          "1",
          "-vf",
          "scale=-2:'min(540,ih)'",
          "-q:v",
          "6",
          outPath,
        ],
        { stdio: "pipe" }
      );
      if (fs.existsSync(outPath)) {
        extracted.push({
          timestamp_sec: ts,
          mimeType: "image/jpeg",
          data: fs.readFileSync(outPath).toString("base64"),
        });
      }
    } catch {
      // Skip unreadable frame timestamp
    }
  }

  return extracted;
}

function matchStoryboardShot(fileInfo, shots = []) {
  if (!Array.isArray(shots) || shots.length === 0) return null;
  const byId = shots.find((s) => s?.drive_file_id && s.drive_file_id === fileInfo.drive_file_id);
  if (byId) return byId;

  const lower = fileInfo.file_name.toLowerCase();
  const bySlot = shots.find((s) => s?.slot_key && lower.startsWith(String(s.slot_key).toLowerCase()));
  if (bySlot) return bySlot;

  const m = fileInfo.file_name.match(/^(\d{1,2})[_\-\s.]/);
  if (m) {
    const num = parseInt(m[1], 10);
    const byNum = shots.find((s) => Number(s?.shot_number) === num);
    if (byNum) return byNum;
  }
  return null;
}

async function callGeminiVisionJson(parts) {
  loadLocalEnv();
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("Missing GEMINI_API_KEY in .env.local");
  }

  const candidateModels = [
    process.env.GEMINI_VISION_MODEL?.trim(),
    "gemini-2.5-flash",
    "gemini-3.5-flash",
    "gemini-3.5-flash-lite",
    "gemini-2.5-flash-lite",
  ].filter((m, idx, arr) => Boolean(m) && arr.indexOf(m) === idx);

  let lastErr = null;

  for (const model of candidateModels) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;

    for (let attempt = 0; attempt <= 2; attempt++) {
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ role: "user", parts }],
            generationConfig: {
              temperature: 0.25,
              maxOutputTokens: 4096,
              responseMimeType: "application/json",
            },
          }),
        });

        if (!res.ok) {
          const errText = await res.text().catch(() => "");
          if (res.status === 404) {
            lastErr = new Error(`${model} unavailable (404)`);
            break;
          }
          if (RETRYABLE_STATUSES.has(res.status) && attempt < 2) {
            await sleep(1800 * Math.pow(2, attempt));
            continue;
          }
          throw new Error(`Gemini (${model}) HTTP ${res.status}: ${errText.slice(0, 300)}`);
        }

        const data = await res.json();
        const rawText =
          data?.candidates?.[0]?.content?.parts
            ?.map((p) => p.text || "")
            .join("")
            .trim() || "";

        const cleaned = rawText
          .replace(/^```(?:json)?\s*/i, "")
          .replace(/\s*```$/i, "")
          .trim();

        console.log(`  ✓ Gemini Vision analysis succeeded using ${model}`);
        return JSON.parse(cleaned);
      } catch (err) {
        lastErr = err;
        if (attempt < 2 && /429|503|502|504|fetch failed/i.test(err.message)) {
          await sleep(1800 * Math.pow(2, attempt));
          continue;
        }
        break;
      }
    }
  }

  throw lastErr || new Error("All Gemini Vision models failed");
}

function formatPriceShortThai(priceThb) {
  const num = Number(priceThb || 0);
  if (!num) return "สอบถามราคา";
  if (num >= 1_000_000) {
    const millions = Math.round((num / 1_000_000) * 100) / 100;
    return `${millions} ลบ.`;
  }
  return `฿${num.toLocaleString("th-TH")}`;
}

function inferZoneTagFallback(fileName = "", shot = null) {
  if (shot?.subject_label) return String(shot.subject_label).slice(0, 18);
  const lower = String(fileName).toLowerCase();
  if (/hook|view|balcony/.test(lower)) return "วิว & ไฮไลต์";
  if (/living|lounge/.test(lower)) return "ห้องนั่งเล่น";
  if (/bed/.test(lower)) return "ห้องนอน";
  if (/kitchen|pantry/.test(lower)) return "ครัว Built-in";
  if (/bath|toilet/.test(lower)) return "ห้องน้ำ";
  if (/pool|gym|facility|lobby/.test(lower)) return "ส่วนกลาง";
  return "ภาพรวมห้อง";
}

export async function analyzeClips(propertyCode) {
  if (!propertyCode) {
    throw new Error("Missing --code <PROPERTY_CODE>");
  }

  console.log(`\n[Step 2/4] Analyzing raw clips with FFprobe + Gemini Vision for ${propertyCode}...`);

  const workDir = getWorkDir(propertyCode);
  const manifestPath = path.join(workDir, "manifest.json");
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`manifest.json not found for ${propertyCode}. Run pull_assets first.`);
  }

  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const framesDir = ensureDir(path.join(workDir, "frames"));
  const storyboardShots = Array.isArray(manifest.property?.storyboard_plan?.shots)
    ? manifest.property.storyboard_plan.shots
    : [];

  const inspectedClips = [];
  const geminiParts = [];

  for (const fileInfo of manifest.visual_files) {
    const probe = probeMedia(fileInfo.local_path);
    const frames = extractKeyframes(fileInfo, probe, framesDir);
    const matchedShot = matchStoryboardShot(fileInfo, storyboardShots);

    console.log(
      `  • ${fileInfo.file_name} (${fileInfo.media_type}, ${probe.duration_sec}s, ${probe.width}x${probe.height}) -> ${frames.length} keyframe(s)`
    );

    inspectedClips.push({
      ...fileInfo,
      probe,
      matched_shot: matchedShot,
      frame_timestamps: frames.map((f) => f.timestamp_sec),
    });

    geminiParts.push({
      text: `=== CLIP: "${fileInfo.file_name}" | type=${fileInfo.media_type} | duration=${probe.duration_sec}s | storyboard_shot=${
        matchedShot ? `#${matchedShot.shot_number} "${matchedShot.title}" (planned VO: "${matchedShot.voiceover_line}")` : "none"
      } ===`,
    });

    for (const f of frames) {
      geminiParts.push({
        text: `[Frame of "${fileInfo.file_name}" at t=${f.timestamp_sec}s]`,
      });
      geminiParts.push({
        inlineData: {
          mimeType: f.mimeType,
          data: f.data,
        },
      });
    }
  }

  const prop = manifest.property;
  const priceLabelDefault = formatPriceShortThai(prop.price_thb);

  const instructionPrompt = `คุณคือ Creative Director & หัวหน้าทีมตัดต่อวิดีโออสังหาริมทรัพย์หรู 9:16 (Reels / TikTok / Shorts) ของ IQI Thailand
วิเคราะห์ภาพคีย์เฟรมจริงพร้อมเวลาที่แนบมาของทุกคลิปด้านบน ร่วมกับข้อมูลทรัพย์ต่อไปนี้:

- รหัสทรัพย์: ${prop.property_code}
- โครงการ: ${prop.project_name}
- ประเภท: ${prop.property_type || "คอนโด"}
- ทำเล/โซน: ${prop.zone || "ไม่ระบุ"}
- ราคา: ${Number(prop.price_thb || 0).toLocaleString("th-TH")} บาท (${priceLabelDefault})
- สเปกสรุป: ${prop.specs_summary || "ไม่ระบุ"}
- ข้อความโพสต์ต้นฉบับ: ${String(prop.raw_post_text || "").slice(0, 1500)}

คำสั่งการตัดต่อ Luxury Motion Graphics (สำคัญมาก):
1. กำหนด "trim_start_sec" และ "trim_end_sec" สำหรับแต่ละคลิปวิดีโอเพื่อตัดช่วงเพดานว่าง กล้องสั่นต้น/ท้าย แพนสั่น กรวยจราจร หรือมุมรก (เช่น ไม้ถูพื้น ราวตากผ้า) ออก ให้เหลือช่วงสวยและนิ่งที่สุด ความยาวคลิปละ 2.6–4.0 วินาที (รูปภาพใช้ trim_start_sec=0, trim_end_sec=3.0)
2. จัดลำดับ "best_order" (array ของ file_name ที่มีจริงเท่านั้น) โดยให้คลิปที่มี **Hook ภาพสวยและดึงดูดที่สุด** เปิดใน 2.8 วินาทีแรก
   กฎห้ามเด็ดขาดสำหรับคลิปเปิด (Hook): ห้ามเลือกคลิปที่เฟรมช่วงเปิดเป็นเพดานว่าง ผนังเปล่า ไฟดาวน์ไลท์ พื้น หรือภาพมืด/เบลอ/ภาพเอียงขึ้นเพดาน ให้เลือกคลิปที่เห็นพื้นที่ใช้สอยชัดเจน เช่น ห้องนอน ครัว เฟอร์นิเจอร์ วิวหน้าต่าง หรือภาพที่สว่างและมีองค์ประกอบน่าสนใจตั้งแต่เฟรมแรก
   ถ้าคลิปใดมีช่วงต้นเป็นเพดานว่าง ให้ตั้ง trim_start_sec ข้ามช่วงนั้นไปยังช่วงที่เห็นห้องชัดเจน และห้ามนำคลิปนั้นมาเปิดเป็นลำดับแรกเว้นแต่ไม่มีคลิปอื่นที่ดีกว่า
3. กฎ Audio-Visual Sync (ห้ามละเมิดเด็ดขาด): "subtitle_text", "zone_tag" และ "spec_badges" ของแต่ละคลิปต้องตรงกับสิ่งที่มองเห็นในเฟรมภาพของคลิปนั้นจริงๆ เท่านั้น ห้ามกล่าวถึงทีวี ตู้เย็น หรือสิ่งของอื่นถ้าไม่ปรากฏในภาพนั้น
4. สำหรับแต่ละคลิป ให้ระบุ:
   - "zone_tag": ป้ายโซนห้องสั้นๆ สำหรับมุมขวาบน (2–4 คำ เช่น "วิวเมือง", "ห้องนั่งเล่น", "ห้องนอน", "ครัว Built-in", "ห้องน้ำ", "ระเบียง", "หน้าโครงการ")
   - "subtitle_text": บทพากย์/ซับไตเติลสไตล์ Reels กระชับ 1–2 ประโยคสั้น อ่านจบใน 3 วิ
   - "highlight_words": คำสำคัญ/ตัวเลข/ราคาใน subtitle_text ที่ควรเน้นสีทอง/เขียวมรกต (1–3 คำ)
   - "spec_badges": ชิปจุดเด่นที่เห็นจริงในช็อตนั้น (1–2 ชิปสั้นๆ เช่น "Digital Door Lock", "ครัว Built-in + เตา", "เฟอร์นิเจอร์ครบ")
   - "quality_note" + "needs_reshoot"
5. สำหรับ Hook & End Card:
   - "hook_headline": พาดหัวสั้นทรงพลัง (ไม่เกิน 32 ตัวอักษร เช่น "คอนโดแต่งครบ ใกล้ BTS ตลาดพลู")
   - "price_label" (เช่น "7.4 ลบ." หรือ "฿12,000/ด."), "area_label" (เช่น "30 ตร.ม."), "floor_label" (เช่น "ชั้น 4"), "location_label"
   - "highlights": จุดขายเด่น 3 ข้อสั้นๆ สำหรับ End Card
   - "transit_stops": เส้นทางเดินทางสั้นๆ 3 จุดจากข้อมูลทำเลของทรัพย์นี้ (เช่น [{"label":"${prop.project_name}","sub":"โครงการ"},{"label":"BTS ตลาดพลู","sub":"ใกล้รถไฟฟ้า"},{"label":"สาทร / สีลม","sub":"เข้าเมืองไว"}]) ถ้าไม่มีข้อมูลทำเลชัดเจนให้ส่ง []
   - "cta_contact": ข้อความปิดท้ายสำหรับ End Card

ตอบกลับเป็น JSON ตามสคีม่านี้เท่านั้น:
{
  "hook_headline": "string",
  "price_label": "string",
  "area_label": "string",
  "floor_label": "string",
  "location_label": "string",
  "highlights": ["จุดเด่น 1", "จุดเด่น 2", "จุดเด่น 3"],
  "transit_stops": [
    { "label": "ชื่อโครงการ", "sub": "จุดเริ่มต้น" },
    { "label": "BTS สถานีใกล้เคียง", "sub": "ระยะ/เวลา" },
    { "label": "ย่านธุรกิจ/จุดเชื่อมต่อ", "sub": "เดินทางสะดวก" }
  ],
  "cta_contact": "string",
  "best_order": ["01_hook.mp4", "02_living.mp4"],
  "clips": [
    {
      "file_name": "01_hook.mp4",
      "zone_tag": "ห้องนั่งเล่น",
      "trim_start_sec": 0.4,
      "trim_end_sec": 3.4,
      "subtitle_text": "ห้องสวยแต่งครบ 30 ตร.ม. พร้อมเข้าอยู่ทันทีครับ",
      "highlight_words": ["30 ตร.ม.", "แต่งครบ"],
      "spec_badges": ["เฟอร์นิเจอร์ครบ", "แสงธรรมชาติสวย"],
      "quality_note": "ภาพนิ่ง คมชัด ใช้เปิด Hook ได้ดี",
      "needs_reshoot": false
    }
  ]
}`;

  geminiParts.push({ text: instructionPrompt });

  const aiPlan = await callGeminiVisionJson(geminiParts);

  const aiClipMap = new Map();
  for (const c of Array.isArray(aiPlan?.clips) ? aiPlan.clips : []) {
    if (c?.file_name) aiClipMap.set(c.file_name, c);
  }

  const normalizedClips = inspectedClips.map((info) => {
    const aiClip = aiClipMap.get(info.file_name) || {};
    const isImage = info.media_type === "image";
    const srcDur = isImage ? 3.0 : Math.max(1.5, info.probe.duration_sec || 4.0);

    let trimStart = isImage ? 0 : Math.max(0, Number(aiClip.trim_start_sec) || 0);
    let trimEnd = isImage
      ? Math.max(2.6, Math.min(4.0, Number(aiClip.trim_end_sec) || Number(info.matched_shot?.duration_sec) || 3.0))
      : Number(aiClip.trim_end_sec) || Math.min(srcDur, trimStart + 3.2);

    if (!isImage) {
      if (trimStart >= srcDur - 0.8) trimStart = 0;
      trimEnd = Math.min(srcDur, Math.max(trimStart + 1.8, trimEnd));
      if (trimEnd - trimStart > 5.0) {
        trimEnd = Math.round((trimStart + 4.0) * 100) / 100;
      }
    }

    const durationSec = Math.round((trimEnd - trimStart) * 100) / 100;

    return {
      file_name: info.file_name,
      drive_file_id: info.drive_file_id,
      media_type: info.media_type,
      source_duration_sec: srcDur,
      has_audio: info.probe.has_audio,
      zone_tag: String(aiClip.zone_tag || inferZoneTagFallback(info.file_name, info.matched_shot))
        .trim()
        .slice(0, 22),
      trim_start_sec: Math.round(trimStart * 100) / 100,
      trim_end_sec: Math.round(trimEnd * 100) / 100,
      duration_sec: durationSec,
      subtitle_text: String(
        aiClip.subtitle_text || info.matched_shot?.voiceover_line || ""
      ).trim(),
      highlight_words: Array.isArray(aiClip.highlight_words)
        ? aiClip.highlight_words.map((w) => String(w).trim()).filter(Boolean).slice(0, 4)
        : [],
      spec_badges: Array.isArray(aiClip.spec_badges)
        ? aiClip.spec_badges.map((b) => String(b).trim()).filter(Boolean).slice(0, 2)
        : [],
      quality_note: String(aiClip.quality_note || "ภาพพร้อมใช้งาน").trim(),
      needs_reshoot: Boolean(aiClip.needs_reshoot),
    };
  });

  const validNames = new Set(normalizedClips.map((c) => c.file_name));
  const bestOrder = [];
  for (const name of Array.isArray(aiPlan?.best_order) ? aiPlan.best_order : []) {
    if (validNames.has(name) && !bestOrder.includes(name)) {
      bestOrder.push(name);
    }
  }
  for (const clip of normalizedClips) {
    if (!bestOrder.includes(clip.file_name)) {
      bestOrder.push(clip.file_name);
    }
  }

  const transitStops = Array.isArray(aiPlan?.transit_stops)
    ? aiPlan.transit_stops
        .filter((s) => s?.label)
        .slice(0, 3)
        .map((s) => ({
          label: String(s.label).trim().slice(0, 22),
          sub: String(s.sub || "").trim().slice(0, 18),
        }))
    : [];

  const highlights = Array.isArray(aiPlan?.highlights)
    ? aiPlan.highlights.map((h) => String(h).trim()).filter(Boolean).slice(0, 3)
    : [];

  const editPlan = {
    property_code: prop.property_code,
    project_name: prop.project_name,
    property_type: prop.property_type || "คอนโด",
    analyzed_at: new Date().toISOString(),
    hook_headline: String(aiPlan?.hook_headline || prop.project_name).trim(),
    price_label: String(aiPlan?.price_label || priceLabelDefault).trim(),
    area_label: String(aiPlan?.area_label || "").trim(),
    floor_label: String(aiPlan?.floor_label || "").trim(),
    location_label: String(aiPlan?.location_label || prop.zone || "").trim(),
    owner_phone: String(prop.owner_phone || "").trim(),
    highlights,
    transit_stops: transitStops,
    cta_contact: String(
      aiPlan?.cta_contact || `สนใจนัดชม ทักแชท IQI Thailand · ${prop.property_code}`
    ).trim(),
    closing_duration_sec: 3.0,
    best_order: bestOrder,
    clips: normalizedClips,
  };

  const editPlanPath = path.join(workDir, "edit_plan.json");
  fs.writeFileSync(editPlanPath, JSON.stringify(editPlan, null, 2), "utf8");
  console.log(`  ✓ Saved Gemini Vision edit plan to ${editPlanPath}`);

  const reshootFlags = normalizedClips.filter((c) => c.needs_reshoot);
  if (reshootFlags.length > 0) {
    console.log("  ⚠️  Shots flagged by Gemini for potential reshoot:");
    reshootFlags.forEach((c) => console.log(`      - ${c.file_name}: ${c.quality_note}`));
  }

  return editPlan;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = parseCliArgs();
  analyzeClips(args.code).catch((err) => {
    console.error("Analyze clips failed:", err.message);
    process.exit(1);
  });
}
