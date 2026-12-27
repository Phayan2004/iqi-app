import { NextResponse } from "next/server";
import { isAuthorizedPipelineRequest } from "@/lib/auth";
import { upsertPropertyRecord, sendPushNotification } from "@/lib/push";

export const dynamic = "force-dynamic";

export async function POST(request) {
  try {
    const auth = isAuthorizedPipelineRequest(request);
    if (!auth.ok) {
      return NextResponse.json({ error: `Unauthorized: ${auth.reason}` }, { status: 401 });
    }

    const body = await request.json();
    const {
      role = "team_a",
      title = "IQI: พบทรัพย์ใหม่รออนุมัติ",
      message = "มีทรัพย์ใหม่ไม่พบบน DDproperty เข้าระบบแล้ว",
      url = "/",
      property = null,
    } = body;

    if (property?.property_code && property?.project_name) {
      await upsertPropertyRecord({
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
        image_urls: Array.isArray(property.image_urls) ? property.image_urls : undefined,
        raw_post_text: property.raw_post_text || undefined,
        drive_root_id: property.drive_root_id || undefined,
        drive_raw_id: property.drive_raw_id || undefined,
        drive_final_id: property.drive_final_id || undefined,
        drive_folder_url: property.drive_folder_url || undefined,
        final_video_url: property.final_video_url || undefined,
      });
    }

    const pushResult = await sendPushNotification({ role, title, message, url });
    return NextResponse.json({
      ok: true,
      sent: pushResult.sent || 0,
      total_devices: pushResult.total_devices || 0,
    });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
