import { NextResponse } from "next/server";
import { isAuthorizedPipelineRequest } from "@/lib/auth";
import { runTeamASource } from "@/lib/pipeline/team-a";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

async function handleTeamA(request) {
  try {
    const auth = isAuthorizedPipelineRequest(request);
    if (!auth.ok) {
      return NextResponse.json({ ok: false, error: `Unauthorized: ${auth.reason}` }, { status: 401 });
    }

    let options = {};
    if (request.method === "POST") {
      const body = await request.json().catch(() => ({}));
      if (body?.resultsLimit) options.resultsLimit = Number(body.resultsLimit);
      if (body?.maxPostsToEvaluate) options.maxPostsToEvaluate = Number(body.maxPostsToEvaluate);
    }

    const summary = await runTeamASource(options);
    return NextResponse.json(summary);
  } catch (err) {
    console.error("[API /pipeline/team-a-source]", err);
    return NextResponse.json({ ok: false, error: err.message }, { status: 500 });
  }
}

// Vercel Cron invokes GET with Authorization: Bearer <CRON_SECRET>
export async function GET(request) {
  return handleTeamA(request);
}

// Manual admin trigger & external schedulers invoke POST
export async function POST(request) {
  return handleTeamA(request);
}
