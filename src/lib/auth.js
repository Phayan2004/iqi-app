import crypto from "crypto";

function safeEqual(a = "", b = "") {
  const bufA = Buffer.from(String(a));
  const bufB = Buffer.from(String(b));
  if (bufA.length !== bufB.length || bufA.length === 0) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function getAllowedSecrets() {
  return [
    process.env.PIPELINE_ADMIN_SECRET,
    process.env.CRON_SECRET,
    process.env.N8N_API_SECRET,
  ]
    .map((s) => (s || "").trim())
    .filter(Boolean);
}

export function isAuthorizedPipelineRequest(request) {
  const secrets = getAllowedSecrets();
  if (secrets.length === 0) {
    return {
      ok: false,
      reason: "Server missing PIPELINE_ADMIN_SECRET / CRON_SECRET configuration",
    };
  }

  const headerSecret = (
    request.headers.get("x-api-secret") ||
    request.headers.get("x-admin-secret") ||
    ""
  ).trim();

  const authHeader = (request.headers.get("authorization") || "").trim();
  const bearerSecret = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";

  const provided = headerSecret || bearerSecret;
  if (!provided) {
    return { ok: false, reason: "Missing Authorization Bearer token or x-api-secret header" };
  }

  const matched = secrets.some((secret) => safeEqual(provided, secret));
  if (!matched) {
    return { ok: false, reason: "Invalid secret token" };
  }

  return { ok: true };
}
