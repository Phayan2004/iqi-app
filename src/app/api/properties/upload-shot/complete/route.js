import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import {
  deleteDriveFile,
  ensureFilePublicReadable,
  listMediaFilesInFolder,
} from "@/lib/google";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}));
    const propertyCode = String(body?.property_code || "").trim();
    const shotNumber = Number(body?.shot_number);
    const slotKey = String(body?.slot_key || "").trim();
    const driveFileId = String(body?.drive_file_id || "").trim();
    const driveFileName = String(body?.drive_file_name || "").trim();

    if (!propertyCode || !Number.isFinite(shotNumber) || shotNumber < 1 || !driveFileId) {
      return NextResponse.json(
        { ok: false, error: "Missing property_code, shot_number, or drive_file_id" },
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

    // 1. Ensure newly uploaded file is readable by Shotstack ingest workers
    await ensureFilePublicReadable(driveFileId);

    // 2. Clean up older takes for this exact shot slot (never deleting the new file)
    const idsToDelete = new Set();
    const prefix = String(shotNumber).padStart(2, "0");

    const existingShot = Array.isArray(property.storyboard_plan?.shots)
      ? property.storyboard_plan.shots.find((s) => Number(s.shot_number) === shotNumber)
      : null;

    if (existingShot?.drive_file_id && existingShot.drive_file_id !== driveFileId) {
      idsToDelete.add(existingShot.drive_file_id);
    }

    if (property.drive_raw_id) {
      const folderFiles = await listMediaFilesInFolder(property.drive_raw_id).catch(() => []);
      for (const f of folderFiles) {
        if (!f?.id || f.id === driveFileId) continue;
        const lower = String(f.name || "").toLowerCase();
        if (
          lower.startsWith(`${prefix}_`) ||
          (slotKey && lower.startsWith(`${slotKey.toLowerCase()}.`))
        ) {
          idsToDelete.add(f.id);
        }
      }
    }

    if (idsToDelete.size > 0) {
      await Promise.all(Array.from(idsToDelete).map((id) => deleteDriveFile(id)));
    }

    // 3. Persist uploaded shot state inside storyboard_plan
    let updatedPlan = property.storyboard_plan;
    let updatedShot = null;

    if (updatedPlan && Array.isArray(updatedPlan.shots)) {
      const nextShots = updatedPlan.shots.map((shot) => {
        if (Number(shot.shot_number) === shotNumber) {
          updatedShot = {
            ...shot,
            status: "uploaded",
            drive_file_id: driveFileId,
            drive_file_name: driveFileName || shot.drive_file_name || `${prefix}_clip.mp4`,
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
      drive_file_id: driveFileId,
      drive_file_name: driveFileName,
      storyboard_plan: updatedPlan,
    });
  } catch (err) {
    console.error("[API /properties/upload-shot/complete]", err);
    return NextResponse.json({ ok: false, error: err.message }, { status: 500 });
  }
}
