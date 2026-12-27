import { NextResponse } from "next/server";
import { isAuthorizedPipelineRequest } from "@/lib/auth";
import { runTeamCCaptions } from "@/lib/pipeline/team-c";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function POST(request) {
  try {
    const auth = isAuthorizedPipelineRequest(request);
    if (!auth.ok) {
      return NextResponse.json({ ok: false, error: `Unauthorized: ${auth.reason}` }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const propertyCode = body?.property_code?.trim();
    if (!propertyCode) {
      return NextResponse.json({ ok: false, error: "Missing property_code" }, { status: 400 });
    }

    const result = await runTeamCCaptions(propertyCode);
    return NextResponse.json(result);
  } catch (err) {
    console.error("[API /pipeline/team-c-captions]", err);
    return NextResponse.json({ ok: false, error: err.message }, { status: 500 });
  }
}
