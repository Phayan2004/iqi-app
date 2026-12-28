import { callGeminiJson } from "@/lib/gemini";
import { CAMERA_MOVES, CAMERA_MOVE_IDS } from "@/lib/cameraMoves";

const VALID_MOVE_SET = new Set(CAMERA_MOVE_IDS);
const MAX_INLINE_IMAGES = 6;
const MAX_IMAGE_BYTES = 4 * 1024 * 1024; // 4 MB safety cap per image

function parseImageUrls(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw.filter((u) => typeof u === "string" && /^https?:\/\//i.test(u));
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((u) => typeof u === "string" && /^https?:\/\//i.test(u))
      : [];
  } catch {
    return [];
  }
}

async function fetchImageAsInlineData(url) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch(url, {
      method: "GET",
      signal: controller.signal,
      redirect: "follow",
      cache: "no-store",
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; IQI-PropFlow/2.0)",
      },
    });
    if (!res.ok) return null;

    const contentType = (res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (!contentType.startsWith("image/")) return null;

    const arrayBuf = await res.arrayBuffer();
    if (!arrayBuf || arrayBuf.byteLength === 0 || arrayBuf.byteLength > MAX_IMAGE_BYTES) {
      return null;
    }

    return {
      mimeType: contentType,
      data: Buffer.from(arrayBuf).toString("base64"),
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timeoutId);
  }
}

async function fetchPropertyInlineImages(property) {
  const urls = parseImageUrls(property?.image_urls).slice(0, MAX_INLINE_IMAGES);
  if (urls.length === 0) return [];

  const results = await Promise.all(urls.map(fetchImageAsInlineData));
  return results.filter(Boolean);
}

function sanitizeSlotSlug(raw = "", index = 0) {
  const prefix = String(index + 1).padStart(2, "0");
  const stripped = String(raw || "")
    .toLowerCase()
    .replace(/^\d+[_-]?/, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 24);
  return `${prefix}_${stripped || (index === 0 ? "hook" : `shot${index + 1}`)}`;
}

function normalizeMoveId(moveId) {
  const clean = String(moveId || "").trim().toLowerCase();
  if (VALID_MOVE_SET.has(clean)) return clean;
  return "push";
}

function normalizeStoryboardPlan(rawPlan, existingPlan = null, preserveUploads = true) {
  const rawShots = Array.isArray(rawPlan?.shots) ? rawPlan.shots : [];
  const clippedShots = rawShots.slice(0, 8);

  const existingByNumber = new Map();
  const existingBySlot = new Map();
  if (preserveUploads && Array.isArray(existingPlan?.shots)) {
    for (const oldShot of existingPlan.shots) {
      if (oldShot?.status === "uploaded" && oldShot?.drive_file_id) {
        existingByNumber.set(Number(oldShot.shot_number), oldShot);
        if (oldShot.slot_key) existingBySlot.set(oldShot.slot_key, oldShot);
      }
    }
  }

  const normalizedShots = clippedShots.map((shot, idx) => {
    const shotNumber = idx + 1;
    const slotKey = sanitizeSlotSlug(shot?.slot_key || shot?.title, idx);
    const recommendedMove = normalizeMoveId(shot?.recommended_move || shot?.selected_move);
    const parsedDur = Number(shot?.duration_sec);
    const durationSec = Number.isFinite(parsedDur)
      ? Math.round(Math.max(2.0, Math.min(6.0, parsedDur)) * 10) / 10
      : idx === 0
      ? 3.0
      : 3.5;

    const prev = existingBySlot.get(slotKey) || existingByNumber.get(shotNumber) || null;

    return {
      shot_number: shotNumber,
      slot_key: slotKey,
      title: String(shot?.title || `ช็อตที่ ${shotNumber}`).trim(),
      subject_label: String(shot?.subject_label || shot?.title || "จุดเด่นของทรัพย์")
        .trim()
        .slice(0, 40),
      recommended_move: recommendedMove,
      selected_move: prev?.selected_move && VALID_MOVE_SET.has(prev.selected_move)
        ? prev.selected_move
        : recommendedMove,
      duration_sec: durationSec,
      voiceover_line: String(shot?.voiceover_line || "").trim(),
      shooting_tip: String(shot?.shooting_tip || "ถือกล้องนิ่งระดับอก เคลื่อนช้าๆ สม่ำเสมอ").trim(),
      warning_tip: String(shot?.warning_tip || "").trim(),
      status: prev ? "uploaded" : "pending",
      drive_file_id: prev?.drive_file_id || null,
      drive_file_name: prev?.drive_file_name || null,
    };
  });

  // Guarantee at least 5 shots even if model returned fewer
  const fallbackTemplates = [
    { slot: "hook", title: "Hook เปิดคลิปจุดขายหลัก", subject: "จุดขายเด่นของทรัพย์", move: "push" },
    { slot: "living", title: "พื้นที่ห้องนั่งเล่น / โถงหลัก", subject: "ห้องนั่งเล่น", move: "truck_lr" },
    { slot: "kitchen", title: "โซนครัวและพื้นที่ใช้สอย", subject: "เคาน์เตอร์ครัว", move: "diag" },
    { slot: "bedroom", title: "ห้องนอนหลัก", subject: "ห้องนอน", move: "reveal" },
    { slot: "closing", title: "มุมกว้างสรุปพร้อมปิดการขาย", subject: "ภาพรวมห้อง", move: "pull" },
  ];

  while (normalizedShots.length < 5) {
    const idx = normalizedShots.length;
    const tpl = fallbackTemplates[idx] || fallbackTemplates[fallbackTemplates.length - 1];
    normalizedShots.push({
      shot_number: idx + 1,
      slot_key: sanitizeSlotSlug(tpl.slot, idx),
      title: tpl.title,
      subject_label: tpl.subject,
      recommended_move: tpl.move,
      selected_move: tpl.move,
      duration_sec: 3.0,
      voiceover_line: `มาชม${tpl.subject}ของทรัพย์นี้กันครับ`,
      shooting_tip: "เคลื่อนกล้องช้าๆ นิ่งๆ เปิดไฟให้สว่างทั่วห้อง",
      warning_tip: "เช็กความเรียบร้อยก่อนกดอัด",
      status: "pending",
      drive_file_id: null,
      drive_file_name: null,
    });
  }

  const aiWarnings = Array.isArray(rawPlan?.ai_warnings)
    ? rawPlan.ai_warnings.map((w) => String(w || "").trim()).filter(Boolean).slice(0, 8)
    : [];

  return {
    hook_summary: String(
      rawPlan?.hook_summary || "เปิดด้วยจุดขายที่โดดเด่นที่สุดของทรัพย์ภายใน 2–3 วินาทีแรก"
    ).trim(),
    ai_warnings: aiWarnings,
    shots: normalizedShots,
  };
}

export function formatStoryboardPlainText(plan, property) {
  if (!plan) return "";
  const lines = [];
  lines.push(`🎯 HOOK หลัก: ${plan.hook_summary}`);
  if (Array.isArray(plan.ai_warnings) && plan.ai_warnings.length > 0) {
    lines.push("");
    lines.push("⚠️ ข้อควรระวังก่อนถ่าย (AI ตรวจจากรูป):");
    plan.ai_warnings.forEach((w) => lines.push(`- ${w}`));
  }
  lines.push("");
  lines.push(`🎬 SHOT LIST แนวตั้ง 9:16 (${plan.shots.length} ช็อต):`);
  for (const s of plan.shots) {
    lines.push(
      `ช็อต ${s.shot_number} [${s.slot_key}] (${s.duration_sec}s · ท่า ${s.selected_move}): ${s.title}`
    );
    lines.push(`  • เป้าหมาย: ${s.subject_label}`);
    lines.push(`  • เสียงพากย์: "${s.voiceover_line}"`);
    lines.push(`  • เทคนิค: ${s.shooting_tip}`);
    if (s.warning_tip) lines.push(`  • ระวัง: ${s.warning_tip}`);
  }
  lines.push("");
  lines.push("📋 เช็กลิสต์ PDPA ก่อนถ่ายทำ:");
  lines.push(`- ยืนยันเจ้าของทรัพย์ (${property?.owner_name || "เจ้าของ"}) ยินยอมให้ถ่ายและเผยแพร่บนสื่อ IQI`);
  lines.push("- หลีกเลี่ยงการถ่ายติดทะเบียนรถ ใบหน้าบุคคล ภาพครอบครัว หรือเอกสารส่วนตัว");
  lines.push("- ตรวจสอบราคาและเงื่อนไขการขายให้ตรงก่อนเผยแพร่");
  return lines.join("\n");
}

export async function generateSmartStoryboard(property, { preserveUploads = true } = {}) {
  const inlineImages = await fetchPropertyInlineImages(property);
  const priceFormatted = Number(property.price_thb || 0).toLocaleString("th-TH");

  const moveCatalogText = CAMERA_MOVES.map(
    (m) => `- "${m.id}" (${m.name} / ${m.thaiName})`
  ).join("\n");

  const prompt = `คุณคือผู้กำกับคอนเทนต์วิดีโออสังหาริมทรัพย์แนวตั้ง 9:16 ระดับมืออาชีพของ IQI Thailand
${
  inlineImages.length > 0
    ? `คุณได้รับรูปภาพจริงของทรัพย์นี้จำนวน ${inlineImages.length} รูปแนบมาพร้อมข้อความประกาศ กรุณาวิเคราะห์จาก "รูปภาพจริง + ข้อมูลประกาศ" ร่วมกันอย่างละเอียด`
    : "วิเคราะห์จากข้อมูลประกาศต่อไปนี้ (ไม่พบรูปที่โหลดได้ ให้วางแผนตามประเภททรัพย์และข้อความประกาศ)"
}

ข้อมูลทรัพย์:
- รหัสทรัพย์: ${property.property_code}
- โครงการ: ${property.project_name}
- ประเภท: ${property.property_type || "คอนโด"}
- ทำเล/โซน: ${property.zone || "ไม่ระบุ"}
- ราคาขาย: ${priceFormatted} บาท
${property.area_sqm ? `- พื้นที่ใช้สอย: ${property.area_sqm} ตร.ม.` : ""}
${property.floor ? `- ชั้น: ${property.floor}` : ""}
- สเปกสรุป: ${property.specs_summary || "ไม่ระบุ"}
- ข้อความโพสต์ต้นฉบับ:
"""
${String(property.raw_post_text || "").slice(0, 2500)}
"""

กฎเหล็กการออกแบบ Storyboard:
1. วิเคราะห์รูปจริงเพื่อหา "Hook ที่ดึงดูดสายตาที่สุด" สำหรับ 2–3 วินาทีแรก (เช่น วิวชั้นสูง ระเบียงโล่ง ทำเล 0 ม. BTS อินทีเรียหรู) ห้ามเปิดด้วยเพดานว่างหรือของรก
2. ตรวจหา "คำเตือนหน้างาน (ai_warnings)" จากรูปจริงและ PDPA เช่น ไม้ถูพื้น/ราวตากผ้าที่ระเบียง ของรกบนเคาน์เตอร์ แสงมืด กรวยจราจร ป้ายทะเบียนรถ รูปครอบครัว หรือใบหน้าคน
3. สร้าง Storyboard แบบ Dynamic จำนวน 5–8 ช็อต (เลือกจำนวนที่เหมาะกับประเภททรัพย์ ไม่ต้องตายตัวที่ 6 ช็อต)
4. กฎ Audio-Visual Sync (สำคัญมาก): "voiceover_line" ของแต่ละช็อตต้องพูดถึงเฉพาะสิ่งที่กล้องกำลังถ่ายในช็อตนั้นจริงๆ เท่านั้น ห้ามพูดถึงทีวี ตู้เย็น หรือสิ่งของอื่นถ้าช็อตนั้นไม่ได้ถ่ายสิ่งนั้น
5. "subject_label" ต้องเป็นชื่อเป้าหมายสั้นๆ ที่กล้องกำลังถ่ายในช็อตนั้น (ภาษาไทยไม่เกิน 25 ตัวอักษร เช่น "วิวเมืองชั้น 29", "เคาน์เตอร์ครัว", "ป้ายหน้าโครงการ", "Digital Door Lock")
6. "recommended_move" และ "selected_move" ต้องเลือกจาก 21 move IDs มาตรฐานต่อไปนี้เท่านั้น:
${moveCatalogText}
7. "slot_key" ต้องเป็นภาษาอังกฤษตัวพิมพ์เล็กแบบมีเลขลำดับนำหน้า เช่น "01_hook", "02_living", "03_kitchen", "04_bedroom", "05_view", "06_closing"

ตอบกลับเป็น JSON เท่านั้นตามสคีม่านี้:
{
  "hook_summary": "สรุป Hook เปิดคลิป 2-3 วินาทีแรก",
  "ai_warnings": ["คำเตือนหน้างานข้อ 1", "คำเตือนหน้างานข้อ 2"],
  "shots": [
    {
      "shot_number": 1,
      "slot_key": "01_hook",
      "title": "Hook เปิดคลิปจุดขายหลัก",
      "subject_label": "วิวเมืองชั้น 29",
      "recommended_move": "push",
      "selected_move": "push",
      "duration_sec": 3.0,
      "voiceover_line": "คอนโด 0 เมตร ติด BTS วิวเมืองชั้น 29 โล่งๆ แบบนี้เลยครับ",
      "shooting_tip": "เดินตรงช้าๆ เข้าหากระจกวิว ถือกล้องนิ่งระดับอก",
      "warning_tip": "เปิดม่านให้สุดก่อนกดอัด",
      "status": "pending",
      "drive_file_id": null,
      "drive_file_name": null
    }
  ]
}`;

  const rawPlan = await callGeminiJson({
    prompt,
    inlineImages,
    models: ["gemini-3.5-flash", "gemini-3.5-flash-lite"],
    temperature: 0.35,
    maxOutputTokens: 3072,
    maxRetries: 3,
  });

  const storyboardPlan = normalizeStoryboardPlan(
    rawPlan,
    property?.storyboard_plan || null,
    preserveUploads
  );

  return {
    storyboardPlan,
    imagesAnalyzed: inlineImages.length,
    plainTextSummary: formatStoryboardPlainText(storyboardPlan, property),
  };
}
