import { getSupabaseAdmin } from "@/lib/supabase";
import {
  getTargetFbGroups,
  getAiFilterRules,
  getPipelineState,
  normalizeSourceUrl,
  extractCodeNumber,
  formatPropertyCode,
  appendPipelineRow,
} from "@/lib/google";
import { callGeminiJson } from "@/lib/gemini";
import { upsertPropertyRecord, sendPushNotification } from "@/lib/push";

function extractImageUrlsFromPost(post) {
  const urls = new Set();

  const addIfImageUrl = (candidate) => {
    if (typeof candidate !== "string") return;
    const trimmed = candidate.trim();
    if (/^https?:\/\//i.test(trimmed)) {
      urls.add(trimmed);
    }
  };

  if (Array.isArray(post?.image_urls)) {
    post.image_urls.forEach(addIfImageUrl);
  }
  if (Array.isArray(post?.images)) {
    post.images.forEach((img) => {
      if (typeof img === "string") addIfImageUrl(img);
      else addIfImageUrl(img?.url || img?.uri || img?.src);
    });
  }
  addIfImageUrl(post?.photoUrl);
  addIfImageUrl(post?.thumbnailUrl);

  const collections = [
    ...(Array.isArray(post?.attachments) ? post.attachments : []),
    ...(Array.isArray(post?.media) ? post.media : []),
  ];

  for (const item of collections) {
    if (!item || typeof item !== "object") continue;
    addIfImageUrl(item.thumbnail);
    addIfImageUrl(item.photo_image?.uri);
    addIfImageUrl(item.image?.uri);
    addIfImageUrl(item.image?.src);
    addIfImageUrl(item.mediaset_token ? null : item.url && /\.(jpe?g|png|webp)(\?|$)/i.test(item.url) ? item.url : null);
    if (Array.isArray(item.subattachments)) {
      for (const sub of item.subattachments) {
        addIfImageUrl(sub?.media?.image?.src);
        addIfImageUrl(sub?.photo_image?.uri);
        addIfImageUrl(sub?.thumbnail);
      }
    }
  }

  return Array.from(urls).slice(0, 12);
}

async function fetchApifyFacebookGroupPosts(groups, { resultsLimit } = {}) {
  const token = process.env.APIFY_API_TOKEN?.trim();
  if (!token) {
    throw new Error("Missing APIFY_API_TOKEN environment variable");
  }

  const actorId = (process.env.APIFY_FB_GROUPS_ACTOR_ID || "apify~facebook-groups-scraper").trim();
  const limit = Number(resultsLimit || process.env.APIFY_RESULTS_LIMIT || 15);
  const timeoutSec = Number(process.env.APIFY_TIMEOUT_SECONDS || 180);

  const endpoint = `https://api.apify.com/v2/acts/${encodeURIComponent(
    actorId
  )}/run-sync-get-dataset-items?token=${encodeURIComponent(token)}&timeout=${timeoutSec}`;

  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      startUrls: groups.map((g) => ({ url: g.url })),
      resultsLimit: limit,
      viewOption: "CHRONOLOGICAL",
    }),
    cache: "no-store",
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Apify API HTTP ${res.status}: ${errText.slice(0, 400)}`);
  }

  const items = await res.json();
  if (!Array.isArray(items)) return [];

  return items.map((post) => ({
    text: String(post?.text || post?.message || post?.caption || "").trim(),
    url: String(post?.url || post?.postUrl || post?.facebookUrl || post?.topLevelUrl || "").trim(),
    author_name: String(
      post?.user?.name || post?.authorName || post?.ownerName || post?.userName || ""
    ).trim(),
    image_urls: extractImageUrlsFromPost(post),
  }));
}

async function evaluatePostWithGemini(post, rules) {
  const minPrice = rules.minPriceThb;
  const prompt = `คุณคือ AI คัดกรองทรัพย์อสังหาริมทรัพย์สำหรับขาย (Team A) ของ IQI Thailand
วิเคราะห์โพสต์ Facebook ต่อไปนี้และตอบกลับเป็น JSON เท่านั้น

กฎเหล็ก (ห้ามละเมิดเด็ดขาด):
1. รับเฉพาะประกาศ "ขาย" (SALE) เท่านั้น — ปฏิเสธประกาศเช่าทุกชนิด (ปล่อยเช่า, ให้เช่า, เช่ารายเดือน, rent, lease, เซ้ง) รวมถึงประกาศขายพร้อมเช่าที่เน้นปล่อยเช่า
2. ปฏิเสธประกาศจากนายหน้า / เอเจนท์ / Co-agent / บริษัทอสังหาฯ / รับฝากขาย / ทรัพย์ธนาคาร (NPA) — รับเฉพาะเจ้าของขายเอง หรือโพสต์ที่มีลักษณะเจ้าของทรัพย์โดยตรง
3. ราคาขาย (price_thb) ต้องมากกว่าหรือเท่ากับ ${minPrice.toLocaleString("en-US")} บาท (เป็นตัวเลขบาท เช่น 3500000) หากไม่ระบุราคาหรือราคาต่ำกว่าเกณฑ์ ให้ปฏิเสธ
4. กฎเพิ่มเติมจากชีต AI_Filter_Rules:
${rules.rulesText || "- ใช้เกณฑ์มาตรฐาน IQI (ขายเท่านั้น, ไม่รับนายหน้า, ราคา >= 2,000,000 บาท)"}

ข้อมูลโพสต์:
- ผู้โพสต์: ${post.author_name || "ไม่ระบุ"}
- ลิงก์: ${post.url || "ไม่ระบุ"}
- เนื้อหาโพสต์:
"""
${post.text.slice(0, 4000)}
"""

ตอบกลับเป็น JSON ตามสคีม่านี้เท่านั้น:
{
  "is_qualified": boolean,
  "is_rental": boolean,
  "is_agent": boolean,
  "reject_reason": string,
  "project_name": string,
  "property_type": "คอนโด" | "บ้านเดี่ยว" | "ทาวน์โฮม" | "บ้านแฝด" | "ที่ดิน" | "อาคารพาณิชย์" | "อื่นๆ",
  "zone": string,
  "price_thb": number,
  "specs_summary": string,
  "owner_name": string,
  "owner_phone": string,
  "ai_score": number,
  "ai_score_reason": string
}`;

  const result = await callGeminiJson({
    prompt,
    temperature: 0.1,
    maxOutputTokens: 1024,
  });

  const priceThb = Number(String(result?.price_thb ?? 0).replace(/[^\d.]/g, "")) || 0;
  const isRental = Boolean(result?.is_rental);
  const isAgent = Boolean(result?.is_agent);
  const projectName = String(result?.project_name || "").trim();
  const isQualified =
    Boolean(result?.is_qualified) &&
    !isRental &&
    !isAgent &&
    priceThb >= minPrice &&
    projectName.length >= 2;

  return {
    is_qualified: isQualified,
    is_rental: isRental,
    is_agent: isAgent,
    reject_reason: String(result?.reject_reason || ""),
    project_name: projectName,
    property_type: String(result?.property_type || "คอนโด").trim(),
    zone: String(result?.zone || "").trim(),
    price_thb: priceThb,
    specs_summary: String(result?.specs_summary || "").trim(),
    owner_name: String(result?.owner_name || post.author_name || "").trim(),
    owner_phone: String(result?.owner_phone || "").trim(),
    ai_score: Math.max(0, Math.min(100, Number(result?.ai_score) || 0)),
    ai_score_reason: String(result?.ai_score_reason || "").trim(),
  };
}

async function crossCheckDDproperty(extracted) {
  const serperKey = process.env.SERPER_API_KEY?.trim();
  if (!serperKey) {
    throw new Error("Missing SERPER_API_KEY environment variable (mandatory for DDproperty check)");
  }

  const query = `site:ddproperty.com "${extracted.project_name}" ${extracted.zone || ""}`.trim();

  const res = await fetch("https://google.serper.dev/search", {
    method: "POST",
    headers: {
      "X-API-KEY": serperKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      q: query,
      gl: "th",
      hl: "th",
      num: 10,
    }),
    cache: "no-store",
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Serper API HTTP ${res.status}: ${errText.slice(0, 300)}`);
  }

  const serperData = await res.json();
  const organic = Array.isArray(serperData?.organic) ? serperData.organic : [];

  if (organic.length === 0) {
    return {
      found_on_ddproperty: false,
      reason: "ไม่พบผลลัพธ์โครงการ/ยูนิตนี้บน DDproperty",
      matched_url: "",
      query,
    };
  }

  const compactResults = organic.slice(0, 8).map((r, i) => ({
    rank: i + 1,
    title: r.title || "",
    link: r.link || "",
    snippet: r.snippet || "",
  }));

  const verifyPrompt = `คุณคือผู้ตรวจสอบความซ้ำซ้อนของประกาศอสังหาริมทรัพย์บน DDproperty
เปรียบเทียบทรัพย์จาก Facebook กับผลค้นหา Google บน ddproperty.com ด้านล่าง

ทรัพย์จาก Facebook:
- โครงการ: ${extracted.project_name}
- ประเภท: ${extracted.property_type}
- ทำเล: ${extracted.zone}
- ราคา: ${extracted.price_thb.toLocaleString("en-US")} บาท
- สเปก: ${extracted.specs_summary}

ผลค้นหาบน site:ddproperty.com (query: ${query}):
${JSON.stringify(compactResults, null, 2)}

เกณฑ์ตัดสิน:
- ตอบ found_on_ddproperty = true หากพบประกาศขายบน ddproperty.com ที่ตรงกับยูนิต/ทรัพย์เดียวกัน (โครงการเดียวกัน + ราคา/ขนาด/รายละเอียดสอดคล้องกันว่าเป็นทรัพย์เดียวกัน หรือมีประกาศขายของโครงการและช่วงราคาใกล้เคียงกันมากอย่างชัดเจน)
- ตอบ found_on_ddproperty = false หากไม่พบประกาศขายที่ตรงกัน (เช่น เป็นเพียงหน้าโครงการทั่วไป บทความ เช่า หรือคนละโครงการ/คนละราคาอย่างชัดเจน)

ตอบกลับเป็น JSON เท่านั้น:
{
  "found_on_ddproperty": boolean,
  "matched_url": string,
  "reason": string
}`;

  const verdict = await callGeminiJson({
    prompt: verifyPrompt,
    temperature: 0.1,
    maxOutputTokens: 512,
  });

  return {
    found_on_ddproperty: Boolean(verdict?.found_on_ddproperty),
    matched_url: String(verdict?.matched_url || ""),
    reason: String(verdict?.reason || ""),
    query,
  };
}

export async function runTeamASource({ resultsLimit, maxPostsToEvaluate = 30 } = {}) {
  const supabase = getSupabaseAdmin();

  // 1. Read Google Sheet config + existing pipeline state
  const [groups, rules, sheetState, supabaseRes] = await Promise.all([
    getTargetFbGroups(),
    getAiFilterRules(),
    getPipelineState(),
    supabase.from("properties").select("property_code, source_url"),
  ]);

  if (groups.length === 0) {
    return {
      ok: true,
      message: "No active Facebook groups found in Target_FB_Groups tab",
      groups_count: 0,
      scanned: 0,
      deduplicated: 0,
      qualified_before_ddp: 0,
      rejected_ddproperty: 0,
      created_count: 0,
      created_codes: [],
      errors: [],
    };
  }

  // Merge deduplication URLs and max RE-XXXX code from both Sheets and Supabase
  const existingUrls = new Set(sheetState.existingSourceUrls);
  let maxCodeNumber = sheetState.maxCodeNumber;

  for (const row of supabaseRes.data || []) {
    const norm = normalizeSourceUrl(row.source_url);
    if (norm) existingUrls.add(norm);
    const n = extractCodeNumber(row.property_code);
    if (n > maxCodeNumber) maxCodeNumber = n;
  }

  // 2. Scrape recent posts via Apify
  const posts = await fetchApifyFacebookGroupPosts(groups, { resultsLimit });

  // 3. Deduplicate against Sheets, Supabase, and within current batch
  const newPosts = [];
  let deduplicated = 0;

  for (const post of posts) {
    if (!post.text || post.text.length < 20) continue;
    const normUrl = normalizeSourceUrl(post.url);
    if (normUrl && existingUrls.has(normUrl)) {
      deduplicated += 1;
      continue;
    }
    if (normUrl) existingUrls.add(normUrl);
    newPosts.push(post);
  }

  const toProcess = newPosts.slice(0, maxPostsToEvaluate);
  let qualifiedBeforeDdp = 0;
  let rejectedByAi = 0;
  let rejectedDdproperty = 0;
  const createdCodes = [];
  const errors = [];

  // 4 & 5. Evaluate with Gemini + mandatory DDproperty cross-check
  for (const post of toProcess) {
    try {
      const extracted = await evaluatePostWithGemini(post, rules);
      if (!extracted.is_qualified) {
        rejectedByAi += 1;
        continue;
      }

      qualifiedBeforeDdp += 1;

      const ddpCheck = await crossCheckDDproperty(extracted);
      if (ddpCheck.found_on_ddproperty) {
        rejectedDdproperty += 1;
        continue;
      }

      // Generate next sequential RE-XXXX code
      maxCodeNumber += 1;
      const propertyCode = formatPropertyCode(maxCodeNumber);
      const nowIso = new Date().toISOString();
      const ddStatus = "ไม่พบบน DDproperty (รออนุมัติ)";

      const newLead = {
        property_code: propertyCode,
        status: "01_New_Lead",
        project_name: extracted.project_name,
        property_type: extracted.property_type,
        zone: extracted.zone,
        price_thb: extracted.price_thb,
        specs_summary: extracted.specs_summary,
        owner_name: extracted.owner_name,
        owner_phone: extracted.owner_phone,
        source_url: post.url,
        ddproperty_check_status: ddStatus,
        ai_score: extracted.ai_score,
        ai_score_reason: extracted.ai_score_reason,
        image_urls: post.image_urls,
        raw_post_text: post.text,
      };

      // Append to Master Google Sheet
      await appendPipelineRow({
        Property_Code: newLead.property_code,
        Status: newLead.status,
        Project_Name: newLead.project_name,
        Property_Type: newLead.property_type,
        Zone: newLead.zone,
        Price_THB: newLead.price_thb,
        Specs_Summary: newLead.specs_summary,
        Owner_Name: newLead.owner_name,
        Owner_Phone: newLead.owner_phone,
        Source_URL: newLead.source_url,
        DDproperty_Check_Status: newLead.ddproperty_check_status,
        AI_Score: newLead.ai_score,
        AI_Score_Reason: newLead.ai_score_reason,
        Updated_At: nowIso,
        Created_At: nowIso,
      });

      // Upsert into Supabase (with image_urls & raw_post_text)
      await upsertPropertyRecord(newLead);

      // Notify Team A via Web Push
      await sendPushNotification({
        role: "team_a",
        title: `IQI ทรัพย์ใหม่ ${propertyCode}: ${newLead.project_name}`,
        message: `${newLead.zone || newLead.property_type} · ฿${newLead.price_thb.toLocaleString("th-TH")} (ไม่พบบน DDproperty)`,
        url: "/",
      }).catch((pushErr) => {
        console.warn(`[Team A] Push warning for ${propertyCode}:`, pushErr.message);
      });

      createdCodes.push(propertyCode);
    } catch (err) {
      errors.push({ url: post.url || "(no url)", error: err.message });
    }
  }

  return {
    ok: true,
    groups_count: groups.length,
    min_price_thb: rules.minPriceThb,
    scanned: posts.length,
    deduplicated,
    evaluated: toProcess.length,
    rejected_by_ai: rejectedByAi,
    qualified_before_ddp: qualifiedBeforeDdp,
    rejected_ddproperty: rejectedDdproperty,
    created_count: createdCodes.length,
    created_codes: createdCodes,
    errors,
  };
}
