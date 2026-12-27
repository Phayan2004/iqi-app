import { NextResponse, after } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import { updatePipelineRowByCode } from "@/lib/google";
import { runTeamBSetup } from "@/lib/pipeline/team-b-setup";
import { runTeamBRender } from "@/lib/pipeline/team-b-render";
import { runTeamCCaptions } from "@/lib/pipeline/team-c";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(request) {
  try {
    const { property_code, status } = await request.json();
    if (!property_code || !status) {
      return NextResponse.json({ error: "Missing property_code or status" }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();
    const nowIso = new Date().toISOString();

    // 1. Atomic duplicate guard for Team A -> Team B Production Setup (Drive + Multimodal Storyboard)
    if (status === "03_TeamA_Approved") {
      const { data: updatedRows, error: updateErr } = await supabase
        .from("properties")
        .update({ status: "03_TeamA_Approved", updated_at: nowIso })
        .eq("property_code", property_code)
        .eq("status", "01_New_Lead")
        .select();

      if (updateErr) throw updateErr;

      if (!updatedRows || updatedRows.length === 0) {
        const { data: existing } = await supabase
          .from("properties")
          .select("*")
          .eq("property_code", property_code)
          .single();

        return NextResponse.json({
          ok: true,
          duplicate_ignored: true,
          property: existing || null,
        });
      }

      const property = updatedRows[0];

      after(async () => {
        try {
          await updatePipelineRowByCode(property_code, {
            Status: "03_TeamA_Approved",
            Updated_At: nowIso,
          }).catch(() => {});
          await runTeamBSetup(property_code);
        } catch (err) {
          console.error(`[Status -> Team B Setup] Failed for ${property_code}:`, err);
          const { data: latest } = await supabase
            .from("properties")
            .select("status, drive_root_id")
            .eq("property_code", property_code)
            .single();
          if (latest && latest.status === "03_TeamA_Approved" && !latest.drive_root_id) {
            await supabase
              .from("properties")
              .update({ status: "01_New_Lead", updated_at: new Date().toISOString() })
              .eq("property_code", property_code);
          }
        }
      });

      return NextResponse.json({ ok: true, property });
    }

    // 2. Atomic duplicate guard for Team B Step 1 -> Step 2 Auto Rough Cut 9:16 (stops at 07_Review_Video for Step 3 review)
    if (status === "05_Raw_Uploaded") {
      const { data: updatedRows, error: updateErr } = await supabase
        .from("properties")
        .update({ status: "05_Raw_Uploaded", updated_at: nowIso })
        .eq("property_code", property_code)
        .eq("status", "04_Ready_To_Shoot")
        .select();

      if (updateErr) throw updateErr;

      if (!updatedRows || updatedRows.length === 0) {
        const { data: existing } = await supabase
          .from("properties")
          .select("*")
          .eq("property_code", property_code)
          .single();

        return NextResponse.json({
          ok: true,
          duplicate_ignored: true,
          property: existing || null,
        });
      }

      const property = updatedRows[0];

      after(async () => {
        try {
          await updatePipelineRowByCode(property_code, {
            Status: "05_Raw_Uploaded",
            Updated_At: nowIso,
          }).catch(() => {});
          await runTeamBRender(property_code, { force: true, triggerTeamC: false });
        } catch (err) {
          console.error(`[Status -> Team B Render] Failed for ${property_code}:`, err);
          const { data: latest } = await supabase
            .from("properties")
            .select("status")
            .eq("property_code", property_code)
            .single();
          if (latest && latest.status === "05_Raw_Uploaded") {
            await supabase
              .from("properties")
              .update({ status: "04_Ready_To_Shoot", updated_at: new Date().toISOString() })
              .eq("property_code", property_code);
          }
        }
      });

      return NextResponse.json({ ok: true, property });
    }

    // 3. Atomic guard for Team B Step 3 Video Approval -> Team C Captions & Handoff
    if (status === "08_Approved_To_Post") {
      const { data: updatedRows, error: updateErr } = await supabase
        .from("properties")
        .update({ status: "08_Approved_To_Post", updated_at: nowIso })
        .eq("property_code", property_code)
        .eq("status", "07_Review_Video")
        .select();

      if (updateErr) throw updateErr;

      if (!updatedRows || updatedRows.length === 0) {
        const { data: existing } = await supabase
          .from("properties")
          .select("*")
          .eq("property_code", property_code)
          .single();

        return NextResponse.json({
          ok: true,
          duplicate_ignored: true,
          property: existing || null,
        });
      }

      const property = updatedRows[0];

      after(async () => {
        try {
          await runTeamCCaptions(property_code);
        } catch (err) {
          console.error(`[Status -> Team C Captions] Failed for ${property_code}:`, err);
        }
      });

      return NextResponse.json({ ok: true, property });
    }

    // 4. Standard status updates (02_TeamA_Rejected, 04_Ready_To_Shoot re-shoot return, 09_Published)
    const { data, error } = await supabase
      .from("properties")
      .update({ status, updated_at: nowIso })
      .eq("property_code", property_code)
      .select()
      .single();

    if (error) throw error;

    after(async () => {
      await updatePipelineRowByCode(property_code, {
        Status: status,
        Updated_At: nowIso,
      }).catch((err) => {
        console.warn(`[Status -> Sheet Sync] Warning for ${property_code}:`, err.message);
      });
    });

    return NextResponse.json({ ok: true, property: data });
  } catch (err) {
    console.error("[API /properties/status]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
