import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import {
  createDriveResumableUploadSession,
  findPipelineRowByCode,
  pickRowField,
} from "@/lib/google";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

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
    const body = await request.json().catch(() => ({}));
    const propertyCode = String(body?.property_code || "").trim();
    const shotNumber = Number(body?.shot_number);
    const slotKey = String(body?.slot_key || "").trim();
    const fileName = String(body?.file_name || "clip.mp4").trim();
    const mimeType = String(body?.mime_type || "video/mp4").trim().toLowerCase();
    const fileSize = Number(body?.file_size || 0);

    if (!propertyCode || !Number.isFinite(shotNumber) || shotNumber < 1) {
      return NextResponse.json(
        { ok: false, error: "Missing or invalid property_code / shot_number" },
        { status: 400 }
      );
    }

    if (!mimeType.startsWith("video/") && !mimeType.startsWith("image/")) {
      return NextResponse.json(
        { ok: false, error: "กรุณาอัปโหลดเฉพาะไฟล์วิดีโอหรือรูปภาพเท่านั้น" },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdmin();
    const { data: property, error } = await supabase
      .from("properties")
      .select("property_code, drive_raw_id")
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
        try {
          await supabase
            .from("properties")
            .update({
              drive_raw_id: driveRawId,
              drive_root_id: pickRowField(row, ["Drive_Root_ID"]) || undefined,
              drive_final_id: pickRowField(row, ["Drive_Final_ID"]) || undefined,
              drive_folder_url: pickRowField(row, ["Drive_Folder_URL"]) || undefined,
            })
            .eq("property_code", propertyCode);
        } catch {
          // Non-fatal backfill
        }
      }
    }

    if (!driveRawId) {
      return NextResponse.json(
        { ok: false, error: "ยังไม่พบโฟลเดอร์ 01_Raw_Clips ใน Google Drive สำหรับทรัพย์นี้" },
        { status: 400 }
      );
    }

    const targetFileName = buildDeterministicFilename(shotNumber, slotKey, fileName, mimeType);
    const origin =
      request.headers.get("origin") ||
      (request.headers.get("host") ? `https://${request.headers.get("host")}` : "");

    const { uploadUrl } = await createDriveResumableUploadSession({
      name: targetFileName,
      mimeType,
      fileSize,
      parentId: driveRawId,
      origin,
    });

    return NextResponse.json({
      ok: true,
      upload_url: uploadUrl,
      file_name: targetFileName,
      drive_raw_id: driveRawId,
    });
  } catch (err) {
    console.error("[API /properties/upload-shot/init]", err);
    return NextResponse.json({ ok: false, error: err.message }, { status: 500 });
  }
}
