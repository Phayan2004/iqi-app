import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import { updatePipelineRowByCode } from "@/lib/google";
import { generateSmartStoryboard } from "@/lib/pipeline/storyboard";
import { upsertPropertyRecord } from "@/lib/push";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}));
    const propertyCode = String(body?.property_code || "").trim();
    const preserveUploads = body?.preserve_uploads !== false;

    if (!propertyCode) {
      return NextResponse.json({ ok: false, error: "Missing property_code" }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();
    const { data: property, error } = await supabase
      .from("properties")
      .select("*")
      .eq("property_code", propertyCode)
      .single();

    if (error || !property) {
      return NextResponse.json(
        { ok: false, error: `Property ${propertyCode} not found` },
        { status: 404 }
      );
    }

    const { storyboardPlan, imagesAnalyzed, plainTextSummary } = await generateSmartStoryboard(
      property,
      { preserveUploads }
    );

    const nowIso = new Date().toISOString();

    const updatedProperty = await upsertPropertyRecord({
      property_code: propertyCode,
      storyboard_plan: storyboardPlan,
      storyboard_updated_at: nowIso,
      ai_score_reason: plainTextSummary,
    });

    // Non-blocking sync to Master Google Sheet
    await updatePipelineRowByCode(propertyCode, {
      Voiceover_Script: plainTextSummary,
      Updated_At: nowIso,
    }).catch((err) => {
      console.warn(`[Storyboard Generate] Sheet sync warning for ${propertyCode}:`, err.message);
    });

    return NextResponse.json({
      ok: true,
      images_analyzed: imagesAnalyzed,
      storyboard_plan: storyboardPlan,
      property: updatedProperty,
    });
  } catch (err) {
    console.error("[API /properties/storyboard/generate]", err);
    return NextResponse.json({ ok: false, error: err.message }, { status: 500 });
  }
}
