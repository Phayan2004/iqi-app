import { getSupabaseAdmin } from "@/lib/supabase";
import { updatePipelineRowByCode } from "@/lib/google";
import { callGemini } from "@/lib/gemini";
import { upsertPropertyRecord, sendPushNotification } from "@/lib/push";

async function generateDistributionKit(property) {
  const priceFormatted = Number(property.price_thb || 0).toLocaleString("th-TH");

  const prompt = `คุณคือผู้เชี่ยวชาญการตลาดอสังหาริมทรัพย์ออนไลน์ (Team C) ของ IQI Thailand
สร้างชุดแคปชันพร้อมคัดลอกโพสต์ทันที (Thai Distribution Kit) สำหรับทรัพย์นี้:

- รหัสทรัพย์: ${property.property_code}
- โครงการ: ${property.project_name}
- ประเภท: ${property.property_type || "อสังหาริมทรัพย์"}
- ทำเล/โซน: ${property.zone || "กรุงเทพฯ และปริมณฑล"}
- ราคาขาย: ${priceFormatted} บาท
- สเปกสรุป: ${property.specs_summary || "ไม่ระบุ"}
- ข้อมูลเพิ่มเติม: ${(property.raw_post_text || "").slice(0, 1000)}

จัดรูปแบบเป็น 3 ส่วนชัดเจน ให้ทีม C กดคัดลอกใช้งานได้ทันที:

1. 📘 Facebook Page & Reels Caption + Hashtags
- หัวข้อดึงดูดสายตา + จุดเด่นสั้นๆ แบบ bullet + ราคา + Call-to-Action นัดชม/ทักแชท + แฮชแท็กภาษาไทย/อังกฤษที่เกี่ยวข้อง 6–10 คำ

2. 🎵 TikTok & YouTube Shorts Caption + Hashtags
- แคปชันสั้น กระชับ ปิดการขายไว (2–4 บรรทัด) + แฮชแท็กสายอสังหาฯ และทำเล 5–8 คำ

3. 👥 Safe Manual Facebook Group Copy + กลุ่มแนะนำตามทำเล
- ข้อความโพสต์ลงกลุ่ม Facebook แบบเป็นธรรมชาติ อ่านเหมือนคนโพสต์จริง ไม่สแปม ไม่ใส่อีโมจิเยอะเกินไป ไม่มีลิงก์เสี่ยงโดนแบน
- แนะนำชื่อกลุ่ม Facebook ที่เหมาะสมกับทำเล "${property.zone || property.project_name}" และประเภท "${property.property_type || "อสังหาฯ"}" จำนวน 3–5 กลุ่ม`;

  return callGemini({
    prompt,
    temperature: 0.5,
    maxOutputTokens: 2048,
  });
}

export async function runTeamCCaptions(propertyCode) {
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

  const distributionKit = await generateDistributionKit(property);
  const nowIso = new Date().toISOString();

  // Update Google Sheet
  await updatePipelineRowByCode(property.property_code, {
    Status: "08_Approved_To_Post",
    Post_Caption: distributionKit,
    Updated_At: nowIso,
  });

  // Update Supabase
  const updatedProperty = await upsertPropertyRecord({
    property_code: property.property_code,
    status: "08_Approved_To_Post",
    ai_score_reason: distributionKit,
  });

  // Send Web Push to Team C
  await sendPushNotification({
    role: "team_c",
    title: `ทีม C พร้อมโพสต์ขาย: ${property.property_code}`,
    message: `คลิป 9:16 + แคปชัน 3 ช่องทางสำหรับ ${property.project_name} พร้อมใช้งานแล้ว`,
    url: "/",
  }).catch((pushErr) => {
    console.warn(`[Team C] Push warning for ${propertyCode}:`, pushErr.message);
  });

  return {
    ok: true,
    property: updatedProperty,
    post_caption: distributionKit,
  };
}
