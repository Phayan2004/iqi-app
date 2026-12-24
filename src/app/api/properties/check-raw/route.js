import { NextResponse } from "next/server";

export async function POST(request) {
  try {
    const { property_code } = await request.json();
    if (!property_code) {
      return NextResponse.json({ has_files: false, count: 0 }, { status: 400 });
    }
    if (!process.env.N8N_CHECK_RAW_WEBHOOK_URL) {
      return NextResponse.json({ has_files: false, count: 0, error: "Missing N8N_CHECK_RAW_WEBHOOK_URL" });
    }

    const res = await fetch(process.env.N8N_CHECK_RAW_WEBHOOK_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ property_code }),
      cache: "no-store",
    });

    const data = await res.json().catch(() => ({}));
    return NextResponse.json({
      has_files: Boolean(data.has_files),
      count: Number(data.count) || 0,
    });
  } catch (err) {
    return NextResponse.json({ has_files: false, count: 0, error: err.message });
  }
}
