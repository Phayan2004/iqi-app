#!/usr/bin/env node
import { loadLocalEnv, parseCliArgs } from "./lib/env.js";
import { pullAssets } from "./pull_assets.js";
import { analyzeClips } from "./analyze_clips.js";
import { renderAndUpload } from "./render_and_upload.js";

function printHelp() {
  console.log(`
IQI Local Watermark-Free Hybrid Video Editor (Gemini Vision + Remotion + FFmpeg)

Usage:
  npm run auto-edit -- --code <PROPERTY_CODE> [options]

Options:
  --code <CODE>    Property code in Supabase / Google Sheet (e.g., RE-0525)
  --analyze-only   Run Step 1 (Pull) + Step 2 (Gemini Vision) only, then stop so you
                   can inspect or tweak video-editor/work/<CODE>/edit_plan.json
  --reuse-plan     Skip Step 1 & Step 2 and render directly from existing edit_plan.json
  --skip-upload    Render local MP4 to video-editor/out/ without uploading to Drive or
                   updating Supabase status
  --help           Show this help message

Examples:
  npm run auto-edit -- --code RE-0525
  npm run auto-edit -- --code RE-0525 --analyze-only
  npm run auto-edit -- --code RE-0525 --reuse-plan
`);
}

async function main() {
  loadLocalEnv();
  const args = parseCliArgs();

  if (args.help || args.h || !args.code) {
    printHelp();
    process.exit(args.help || args.h ? 0 : 1);
  }

  const propertyCode = String(args.code).trim();
  const reusePlan = Boolean(args["reuse-plan"]);
  const analyzeOnly = Boolean(args["analyze-only"]);
  const skipUpload = Boolean(args["skip-upload"]);

  console.log("==================================================================");
  console.log(` IQI Hybrid Video Editor (9:16 1080x1920, Watermark-Free)`);
  console.log(` Property: ${propertyCode}`);
  console.log("==================================================================");

  if (!reusePlan) {
    await pullAssets(propertyCode);
    await analyzeClips(propertyCode);
  } else {
    console.log(`\n⏭️  --reuse-plan active: using existing video-editor/work/${propertyCode}/edit_plan.json`);
  }

  if (analyzeOnly) {
    console.log(
      `\n✅ --analyze-only finished. Review/tweak video-editor/work/${propertyCode}/edit_plan.json, then run:\n   npm run auto-edit -- --code ${propertyCode} --reuse-plan`
    );
    return;
  }

  await renderAndUpload(propertyCode, { skipUpload });
}

main().catch((err) => {
  console.error("\n❌ Auto-edit failed:", err.message);
  process.exit(1);
});
