import { NextResponse } from "next/server";
import webpush from "web-push";
import { getSupabaseAdmin } from "@/lib/supabase";

export async function POST(request) {
  try {
    const secret = request.headers.get("x-api-secret");
    if (!process.env.N8N_API_SECRET || secret !== process.env.N8N_API_SECRET) {
      return NextResponse.json({ error: "Unauthorized: invalid x-api-secret" }, { status: 401 });
    }

    webpush.setVapidDetails(
      process.env.VAPID_SUBJECT || "mailto:admin@iqi-app.com",
      process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY,
      process.env.VAPID_PRIVATE_KEY
    );

    const body = await request.json();
    const {
      role = "team_a",
      title = "IQI: พบทรัพย์ใหม่รออนุมัติ",
      message = "มีทรัพย์ใหม่ไม่พบบน DDproperty เข้าระบบแล้ว",
      url = "/",
      property = null,
    } = body;

    const supabase = getSupabaseAdmin();

    if (property?.property_code && property?.project_name) {
      const payload = {
        property_code: property.property_code,
        status: property.status || "01_New_Lead",
        project_name: property.project_name,
        property_type: property.property_type || "คอนโด",
        zone: property.zone || "",
        price_thb: Number(property.price_thb) || 0,
        specs_summary: property.specs_summary || "",
        owner_name: property.owner_name || "",
        owner_phone: property.owner_phone || "",
        source_url: property.source_url || "",
        ddproperty_check_status: property.ddproperty_check_status || "ไม่พบบน DDproperty (รออนุมัติ)",
        ai_score: Number(property.ai_score) || 0,
        ai_score_reason: property.ai_score_reason || "",
        updated_at: new Date().toISOString(),
      };

      if (Array.isArray(property.image_urls) && property.image_urls.length > 0) {
        payload.image_urls = property.image_urls;
      }
      if (property.raw_post_text) {
        payload.raw_post_text = property.raw_post_text;
      }

      await supabase.from("properties").upsert(payload, { onConflict: "property_code" });
    }

    const { data: subs, error } = await supabase
      .from("push_subscriptions")
      .select("*")
      .eq("role", role);

    if (error) throw error;

    let sent = 0;
    const expiredEndpoints = [];

    await Promise.all(
      (subs || []).map(async (sub) => {
        try {
          await webpush.sendNotification(
            { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
            JSON.stringify({ title, body: message, url })
          );
          sent += 1;
        } catch (err) {
          if (err.statusCode === 404 || err.statusCode === 410) {
            expiredEndpoints.push(sub.endpoint);
          }
        }
      })
    );

    if (expiredEndpoints.length > 0) {
      await supabase.from("push_subscriptions").delete().in("endpoint", expiredEndpoints);
    }

    return NextResponse.json({ ok: true, sent, total_devices: (subs || []).length });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
