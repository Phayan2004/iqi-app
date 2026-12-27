import { getSupabaseAdmin } from "@/lib/supabase";
import {
  createDriveFolder,
  findPipelineRowByCode,
  pickRowField,
  updatePipelineRowByCode,
} from "@/lib/google";
import { generateSmartStoryboard } from "@/lib/pipeline/storyboard";
import { upsertPropertyRecord, sendPushNotification } from "@/lib/push";

function sanitizeFolderPart(text = "") {
  return String(text)
    .replace(/[\\/:*?"<>|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
}

export async function runTeamBSetup(propertyCode, { force = false } = {}) {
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

  // Server-side duplicate guard: never create duplicate Drive folders
  if (!force) {
    if (property.drive_root_id || property.drive_folder_url) {
      // If folders exist but storyboard_plan hasn't been generated yet, generate it once without recreating folders
      if (!property.storyboard_plan) {
        const { storyboardPlan, plainTextSummary } = await generateSmartStoryboard(property);
        const nowIso = new Date().toISOString();
        const synced = await upsertPropertyRecord({
          property_code: propertyCode,
          status: property.status === "03_TeamA_Approved" ? "04_Ready_To_Shoot" : property.status,
          storyboard_plan: storyboardPlan,
          storyboard_updated_at: nowIso,
          ai_score_reason: plainTextSummary,
        });
        await updatePipelineRowByCode(propertyCode, {
          Status: synced.status,
          Voiceover_Script: plainTextSummary,
          Updated_At: nowIso,
        }).catch(() => {});
        return {
          ok: true,
          skipped: false,
          reason: "generated_storyboard_for_existing_drive",
          property: synced,
        };
      }

      return {
        ok: true,
        skipped: true,
        reason: "drive_folder_already_exists_in_supabase",
        property,
      };
    }

    const { row: sheetRow } = await findPipelineRowByCode(propertyCode);
    const existingSheetRootId = pickRowField(sheetRow, ["Drive_Root_ID"]);
    const existingSheetFolderUrl = pickRowField(sheetRow, ["Drive_Folder_URL"]);
    if (existingSheetRootId || existingSheetFolderUrl) {
      const nowIso = new Date().toISOString();
      const { storyboardPlan, plainTextSummary } = property.storyboard_plan
        ? { storyboardPlan: property.storyboard_plan, plainTextSummary: property.ai_score_reason }
        : await generateSmartStoryboard(property);

      const synced = await upsertPropertyRecord({
        property_code: propertyCode,
        status: "04_Ready_To_Shoot",
        drive_root_id: existingSheetRootId || null,
        drive_raw_id: pickRowField(sheetRow, ["Drive_Raw_ID"]) || null,
        drive_final_id: pickRowField(sheetRow, ["Drive_Final_ID"]) || null,
        drive_folder_url: existingSheetFolderUrl || null,
        storyboard_plan: storyboardPlan,
        storyboard_updated_at: nowIso,
        ai_score_reason: plainTextSummary || property.ai_score_reason,
      });
      return {
        ok: true,
        skipped: true,
        reason: "drive_folder_already_exists_in_sheet",
        property: synced,
      };
    }
  }

  const parentFolderId = process.env.GOOGLE_DRIVE_PARENT_FOLDER_ID?.trim() || null;
  const folderName = `${property.property_code} - ${sanitizeFolderPart(property.project_name)}`;

  // Create Drive root folder + subfolders AND generate multimodal Smart Storyboard in parallel
  const [rootFolder, storyboardResult] = await Promise.all([
    createDriveFolder(folderName, parentFolderId),
    generateSmartStoryboard(property, { preserveUploads: true }),
  ]);

  const [rawFolder, finalFolder] = await Promise.all([
    createDriveFolder("01_Raw_Clips", rootFolder.id),
    createDriveFolder("02_Final_Video", rootFolder.id),
  ]);

  const { storyboardPlan, plainTextSummary, imagesAnalyzed } = storyboardResult;
  const nowIso = new Date().toISOString();

  // Update Master Google Sheet
  await updatePipelineRowByCode(property.property_code, {
    Status: "04_Ready_To_Shoot",
    Drive_Root_ID: rootFolder.id,
    Drive_Raw_ID: rawFolder.id,
    Drive_Final_ID: finalFolder.id,
    Drive_Folder_URL: rootFolder.webViewLink,
    Voiceover_Script: plainTextSummary,
    Updated_At: nowIso,
  });

  // Update Supabase with Drive IDs + Smart Storyboard JSON
  const updatedProperty = await upsertPropertyRecord({
    property_code: property.property_code,
    status: "04_Ready_To_Shoot",
    drive_root_id: rootFolder.id,
    drive_raw_id: rawFolder.id,
    drive_final_id: finalFolder.id,
    drive_folder_url: rootFolder.webViewLink,
    storyboard_plan: storyboardPlan,
    storyboard_updated_at: nowIso,
    ai_score_reason: plainTextSummary,
  });

  // Send Web Push to Team B
  await sendPushNotification({
    role: "team_b",
    title: `ทีม B พร้อมถ่ายทำ: ${property.property_code}`,
    message: `${property.project_name} · AI สร้าง Storyboard ${storyboardPlan.shots.length} ช็อต + โฟลเดอร์ Drive แล้ว`,
    url: "/",
  }).catch((pushErr) => {
    console.warn(`[Team B Setup] Push warning for ${propertyCode}:`, pushErr.message);
  });

  return {
    ok: true,
    skipped: false,
    images_analyzed: imagesAnalyzed,
    property: updatedProperty,
    storyboard_plan: storyboardPlan,
    drive: {
      root_id: rootFolder.id,
      raw_id: rawFolder.id,
      final_id: finalFolder.id,
      folder_url: rootFolder.webViewLink,
    },
  };
}
