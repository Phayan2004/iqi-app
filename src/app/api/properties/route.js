import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";

export async function POST(request) {
  try {
    const { property_code, status } = await request.json();
    if (!property_code || !status) {
      return NextResponse.json({ error: "Missing property_code or status" }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();

    // ตรวจสอบสถานะปัจจุบันก่อน เพื่อป้องกันการกดซ้ำแล้วยิง Webhook เบิ้ล
    const { data: current } = await supabase
      .from("properties")
      .select("*")
      .eq("property_code", property_code)
      .single();

    if (
      status === "03_TeamA_Approved" &&
      ["03_TeamA_Approved", "04_Ready_To_Shoot", "05_Raw_Uploaded", "07_Review_Video"].includes(current?.status)
    ) {
      return NextResponse.json({ ok: true, skipped: true, property: current });
    }

    if (
      status === "05_Raw_Uploaded" &&
      ["05_Raw_Uploaded", "07_Review_Video", "08_Approved_To_Post", "09_Published"].includes(current?.status)
    ) {
      return NextResponse.json({ ok: true, skipped: true, property: current });
    }

    const { data, error } = await supabase
      .from("properties")
      .update({ status, updated_at: new Date().toISOString() })
      .eq("property_code", property_code)
      .select()
      .single();

    if (error) throw error;

    if (status === "03_TeamA_Approved" && process.env.N8N_TEAM_B_WEBHOOK_URL) {
      await fetch(process.env.N8N_TEAM_B_WEBHOOK_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      }).catch(() => {});
    }

    if (status === "05_Raw_Uploaded" && process.env.N8N_TEAM_B_EDIT_WEBHOOK_URL) {
      await fetch(process.env.N8N_TEAM_B_EDIT_WEBHOOK_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      }).catch(() => {});
    }

    return NextResponse.json({ ok: true, property: data });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
