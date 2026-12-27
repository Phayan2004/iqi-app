import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import { CAMERA_MOVE_IDS } from "@/lib/cameraMoves";

export const dynamic = "force-dynamic";

const VALID_MOVE_SET = new Set(CAMERA_MOVE_IDS);

export async function PATCH(request) {
  try {
    const body = await request.json().catch(() => ({}));
    const propertyCode = String(body?.property_code || "").trim();
    const shotNumber = Number(body?.shot_number);
    const selectedMove = String(body?.selected_move || "").trim().toLowerCase();

    if (!propertyCode || !Number.isFinite(shotNumber) || shotNumber < 1) {
      return NextResponse.json(
        { ok: false, error: "Missing or invalid property_code / shot_number" },
        { status: 400 }
      );
    }

    if (!VALID_MOVE_SET.has(selectedMove)) {
      return NextResponse.json(
        { ok: false, error: `Invalid selected_move "${selectedMove}"` },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdmin();
    const { data: property, error } = await supabase
      .from("properties")
      .select("property_code, storyboard_plan")
      .eq("property_code", propertyCode)
      .single();

    if (error || !property) {
      return NextResponse.json(
        { ok: false, error: `Property ${propertyCode} not found` },
        { status: 404 }
      );
    }

    const plan = property.storyboard_plan;
    if (!plan || !Array.isArray(plan.shots)) {
      return NextResponse.json(
        { ok: false, error: "Property does not have a storyboard_plan yet" },
        { status: 400 }
      );
    }

    let found = false;
    const updatedShots = plan.shots.map((shot) => {
      if (Number(shot.shot_number) === shotNumber) {
        found = true;
        return { ...shot, selected_move: selectedMove };
      }
      return shot;
    });

    if (!found) {
      return NextResponse.json(
        { ok: false, error: `Shot ${shotNumber} not found in storyboard_plan` },
        { status: 404 }
      );
    }

    const updatedPlan = { ...plan, shots: updatedShots };
    const nowIso = new Date().toISOString();

    const { error: updateErr } = await supabase
      .from("properties")
      .update({
        storyboard_plan: updatedPlan,
        storyboard_updated_at: nowIso,
        updated_at: nowIso,
      })
      .eq("property_code", propertyCode);

    if (updateErr) throw updateErr;

    return NextResponse.json({
      ok: true,
      storyboard_plan: updatedPlan,
    });
  } catch (err) {
    console.error("[API /properties/storyboard/shot]", err);
    return NextResponse.json({ ok: false, error: err.message }, { status: 500 });
  }
}
