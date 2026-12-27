import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import {
  listMediaFilesInFolder,
  findPipelineRowByCode,
  pickRowField,
} from "@/lib/google";

export const dynamic = "force-dynamic";

export async function POST(request) {
  try {
    const { property_code } = await request.json();
    if (!property_code) {
      return NextResponse.json(
        { ok: false, has_files: false, count: 0, error: "Missing property_code" },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdmin();
    const { data: property, error } = await supabase
      .from("properties")
      .select("property_code, drive_raw_id")
      .eq("property_code", property_code)
      .single();

    if (error && error.code !== "PGRST116") {
      throw error;
    }

    let driveRawId = property?.drive_raw_id || "";

    // Fallback: look up Drive_Raw_ID in Master Google Sheet for legacy records
    if (!driveRawId) {
      const { row } = await findPipelineRowByCode(property_code);
      driveRawId = pickRowField(row, ["Drive_Raw_ID"]);

      if (driveRawId && property) {
        try {
          await supabase
            .from("properties")
            .update({
              drive_raw_id: driveRawId,
              drive_root_id: pickRowField(row, ["Drive_Root_ID"]) || undefined,
              drive_final_id: pickRowField(row, ["Drive_Final_ID"]) || undefined,
              drive_folder_url: pickRowField(row, ["Drive_Folder_URL"]) || undefined,
              updated_at: new Date().toISOString(),
            })
            .eq("property_code", property_code);
        } catch {
          // Non-fatal backfill error
        }
      }
    }

    if (!driveRawId) {
      return NextResponse.json({
        ok: true,
        has_files: false,
        count: 0,
      });
    }

    const files = await listMediaFilesInFolder(driveRawId);

    return NextResponse.json({
      ok: true,
      has_files: files.length > 0,
      count: files.length,
    });
  } catch (err) {
    console.error("[API /properties/check-raw]", err);
    return NextResponse.json({
      ok: false,
      has_files: false,
      count: 0,
      error: err.message,
    });
  }
}
