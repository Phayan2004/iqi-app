import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import {
  deleteDriveFile,
  findPipelineRowByCode,
  listMediaFilesInFolder,
  pickRowField,
  uploadBufferToDrive,
} from "@/lib/google";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

function inferExtension(fileName = "", mimeType = "") {
  const fromName = String(fileName).toLowerCase().match(/\.([a-z0-9]{2,5})$/);
  if (fromName) return fromName[1];

  const mimeMap = {
    "video/mp4": "mp4",
    "video/quicktime": "mov",
    "video/webm": "webm",
    "video/x-m4v": "m4v",
    "image/jpeg": "jpg",
    "image/jpg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/heic": "heic",
    "image/heif": "heif",
  };
  return mimeMap[String(mimeType).toLowerCase()] || "mp4";
}

function buildDeterministicFilename(shotNumber, slotKey, fileName, mimeType) {
  const prefix = String(shotNumber).padStart(2, "0");
  const cleanSlot = String(slotKey || "")
    .toLowerCase()
    .replace(/^\d+[_-]?/, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 28);
  const ext = inferExtension(fileName, mimeType);
  return `${prefix}_${cleanSlot || `shot${shotNumber}`}.${ext}`;
}

export async function POST(request) {
  try {
    const formData = await request.formData();
    const propertyCode = String(formData.get("property_code") || "").trim();
    const shotNumber = Number(formData.get("shot_number"));
    const slotKey = String(formData.get("slot_key") || "").trim();
    const file = formData.get("file");

    if (!propertyCode || !Number.isFinite(shotNumber) || shotNumber < 1) {
      return NextResponse.json(
        { ok: false, error: "Missing or invalid property_code / shot_number" },
        { status: 400 }
      );
    }

    if (!file || typeof file === "string" || typeof file.arrayBuffer !== "function") {
      return NextResponse.json({ ok: false, error: "Missing media file" }, { status: 400 });
    }

    const mimeType = String(file.type || "application/octet-stream").toLowerCase();
    if (!mimeType.startsWith("video/") && !mimeType.startsWith("image/")) {
      return NextResponse.json(
        { ok: false, error: "กรุณาอัปโหลดเฉพาะไฟล์วิดีโอหรือรูปภาพเท่านั้น" },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdmin();
    const { data: property, error } = await supabase
      .from("properties")
      .select("property_code, drive_raw_id, storyboard_plan")
      .eq("property_code", propertyCode)
      .single();

    if (error || !property) {
      return NextResponse.json(
        { ok: false, error: `Property ${propertyCode} not found` },
        { status: 404 }
      );
    }

    let driveRawId = property.drive_raw_id || "";
    if (!driveRawId) {
      const { row } = await findPipelineRowByCode(propertyCode);
      driveRawId = pickRowField(row, ["Drive_Raw_ID"]);
      if (driveRawId) {
        await supabase
          .from("properties")
          .update({
            drive_raw_id: driveRawId,
            drive_root_id: pickRowField(row, ["Drive_Root_ID"]) || undefined,
            drive_final_id: pickRowField(row, ["Drive_Final_ID"]) || undefined,
            drive_folder_url: pickRowField(row, ["Drive_Folder_URL"]) || undefined,
          })
          .eq("property_code", propertyCode);
      }
    }

    if (!driveRawId) {
      return NextResponse.json(
        { ok: false, error: "ยังไม่พบโฟลเดอร์ 01_Raw_Clips ใน Google Drive สำหรับทรัพย์นี้" },
        { status: 400 }
      );
    }

    const prefix = String(shotNumber).padStart(2, "0");
    const targetFileName = buildDeterministicFilename(shotNumber, slotKey, file.name, mimeType);

    // Replace any previous file uploaded for this same slot in 01_Raw_Clips
    const idsToDelete = new Set();
    const existingShot = Array.isArray(property.storyboard_plan?.shots)
      ? property.storyboard_plan.shots.find((s) => Number(s.shot_number) === shotNumber)
      : null;

    if (existingShot?.drive_file_id) {
      idsToDelete.add(existingShot.drive_file_id);
    }

    const existingDriveFiles = await listMediaFilesInFolder(driveRawId);
    for (const f of existingDriveFiles) {
      const lower = String(f.name || "").toLowerCase();
      if (
        lower.startsWith(`${prefix}_`) ||
        (slotKey && lower.startsWith(`${slotKey.toLowerCase()}.`))
      ) {
        idsToDelete.add(f.id);
      }
    }

    if (idsToDelete.size > 0) {
      await Promise.all(Array.from(idsToDelete).map((id) => deleteDriveFile(id)));
    }

    // Upload new media buffer to Google Drive 01_Raw_Clips
    const buffer = Buffer.from(await file.arrayBuffer());
    const uploaded = await uploadBufferToDrive({
      name: targetFileName,
      mimeType,
      parentId: driveRawId,
      buffer,
    });

    // Update storyboard_plan.shots in Supabase
    let updatedPlan = property.storyboard_plan;
    let updatedShot = null;

    if (updatedPlan && Array.isArray(updatedPlan.shots)) {
      const nextShots = updatedPlan.shots.map((shot) => {
        if (Number(shot.shot_number) === shotNumber) {
          updatedShot = {
            ...shot,
            status: "uploaded",
            drive_file_id: uploaded.id,
            drive_file_name: targetFileName,
          };
          return updatedShot;
        }
        return shot;
      });
      updatedPlan = { ...updatedPlan, shots: nextShots };
    }

    const nowIso = new Date().toISOString();
    const { error: saveErr } = await supabase
      .from("properties")
      .update({
        storyboard_plan: updatedPlan,
        storyboard_updated_at: nowIso,
        updated_at: nowIso,
      })
      .eq("property_code", propertyCode);

    if (saveErr) throw saveErr;

    return NextResponse.json({
      ok: true,
      shot: updatedShot,
      drive_file_id: uploaded.id,
      drive_file_name: targetFileName,
      storyboard_plan: updatedPlan,
    });
  } catch (err) {
    console.error("[API /properties/upload-shot]", err);
    return NextResponse.json({ ok: false, error: err.message }, { status: 500 });
  }
}
