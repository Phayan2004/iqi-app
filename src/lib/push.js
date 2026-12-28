import webpush from "web-push";
import { getSupabaseAdmin } from "@/lib/supabase";

let vapidConfigured = false;

function ensureVapidConfigured() {
  if (vapidConfigured) return true;
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  if (!publicKey || !privateKey) {
    return false;
  }
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT || "mailto:admin@iqi-app.com",
    publicKey,
    privateKey
  );
  vapidConfigured = true;
  return true;
}

export async function upsertPropertyRecord(property) {
  if (!property?.property_code) {
    throw new Error("Missing property_code for upsert");
  }

  const supabase = getSupabaseAdmin();
  const payload = {
    property_code: property.property_code,
    updated_at: new Date().toISOString(),
  };

  const directFields = [
    "status",
    "project_name",
    "property_type",
    "zone",
    "specs_summary",
    "owner_name",
    "owner_phone",
    "source_url",
    "ddproperty_check_status",
    "ai_score_reason",
    "raw_post_text",
    "drive_root_id",
    "drive_raw_id",
    "drive_final_id",
    "drive_folder_url",
    "final_video_url",
    "storyboard_plan",
    "storyboard_updated_at",
  ];

  for (const field of directFields) {
    if (property[field] !== undefined) {
      payload[field] = property[field];
    }
  }

  if (property.price_thb !== undefined) {
    payload.price_thb = Number(property.price_thb) || 0;
  }
  if (property.ai_score !== undefined) {
    payload.ai_score = Number(property.ai_score) || 0;
  }
  if (Array.isArray(property.image_urls)) {
    payload.image_urls = property.image_urls.filter(Boolean);
  }

  // PostgreSQL evaluates NOT NULL constraints (like project_name) BEFORE checking ON CONFLICT.
  // When project_name is omitted (partial updates in Team B Setup, Render, Storyboard, Team C),
  // use UPDATE by property_code instead of UPSERT to avoid error 23502.
  if (!payload.project_name) {
    const { property_code: targetCode, ...updateFields } = payload;
    const { data, error } = await supabase
      .from("properties")
      .update(updateFields)
      .eq("property_code", targetCode)
      .select()
      .single();

    if (error) throw error;
    return data;
  }

  const { data, error } = await supabase
    .from("properties")
    .upsert(payload, { onConflict: "property_code" })
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function sendPushNotification({
  role = "team_a",
  title = "IQI: แจ้งเตือนใหม่",
  message = "มีอัปเดตใหม่ในระบบ IQI AI Hub",
  url = "/",
}) {
  if (!ensureVapidConfigured()) {
    return { ok: false, skipped: true, reason: "Missing VAPID keys", sent: 0, total_devices: 0 };
  }

  const supabase = getSupabaseAdmin();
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
    await supabase
      .from("push_subscriptions")
      .delete()
      .eq("role", role)
      .in("endpoint", expiredEndpoints);
  }

  return {
    ok: true,
    sent,
    total_devices: (subs || []).length,
    expired_removed: expiredEndpoints.length,
  };
}
