const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash-lite";
const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504]);

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getApiKey() {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) {
    throw new Error("Missing GEMINI_API_KEY environment variable");
  }
  return key;
}

function stripJsonFences(text = "") {
  return String(text)
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
}

async function callSingleGeminiModel({
  model,
  parts,
  systemInstruction = "",
  jsonMode = false,
  temperature = 0.2,
  maxOutputTokens = 2048,
  maxRetries = 3,
}) {
  const apiKey = getApiKey();
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const payload = {
    contents: [{ role: "user", parts }],
    generationConfig: {
      temperature,
      maxOutputTokens,
      ...(jsonMode ? { responseMimeType: "application/json" } : {}),
    },
  };

  if (systemInstruction) {
    payload.systemInstruction = {
      parts: [{ text: systemInstruction }],
    };
  }

  let lastError = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        cache: "no-store",
      });

      if (!res.ok) {
        const errBody = await res.text().catch(() => "");
        if (RETRYABLE_STATUSES.has(res.status) && attempt < maxRetries) {
          const retryAfter = Number(res.headers.get("retry-after"));
          const backoffMs =
            Number.isFinite(retryAfter) && retryAfter > 0
              ? retryAfter * 1000
              : Math.min(18000, 1400 * Math.pow(2, attempt)) + Math.floor(Math.random() * 450);
          await sleep(backoffMs);
          continue;
        }
        throw new Error(`Gemini (${model}) HTTP ${res.status}: ${errBody.slice(0, 400)}`);
      }

      const data = await res.json();
      const text =
        data?.candidates?.[0]?.content?.parts
          ?.map((p) => p.text || "")
          .join("")
          .trim() || "";

      if (!text) {
        const finishReason = data?.candidates?.[0]?.finishReason || "EMPTY_RESPONSE";
        throw new Error(`Gemini (${model}) returned empty output (${finishReason})`);
      }

      return text;
    } catch (err) {
      lastError = err;
      if (attempt < maxRetries && /429|503|502|504|fetch failed|network|timeout/i.test(err.message)) {
        const backoffMs =
          Math.min(18000, 1400 * Math.pow(2, attempt)) + Math.floor(Math.random() * 400);
        await sleep(backoffMs);
        continue;
      }
      throw err;
    }
  }

  throw lastError || new Error(`Gemini (${model}) request failed after retries`);
}

export async function callGemini({
  prompt,
  inlineImages = [],
  systemInstruction = "",
  jsonMode = false,
  temperature = 0.2,
  maxOutputTokens = 2048,
  model = process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL,
  models = null,
  maxRetries = 3,
}) {
  const parts = [];

  if (Array.isArray(inlineImages) && inlineImages.length > 0) {
    for (const img of inlineImages) {
      if (img?.data && img?.mimeType) {
        parts.push({
          inlineData: {
            mimeType: img.mimeType,
            data: img.data,
          },
        });
      }
    }
  }

  parts.push({ text: prompt });

  const candidateModels =
    Array.isArray(models) && models.length > 0 ? models : [model || DEFAULT_GEMINI_MODEL];

  let lastErr = null;
  for (let idx = 0; idx < candidateModels.length; idx++) {
    const activeModel = candidateModels[idx];
    try {
      return await callSingleGeminiModel({
        model: activeModel,
        parts,
        systemInstruction,
        jsonMode,
        temperature,
        maxOutputTokens,
        maxRetries,
      });
    } catch (err) {
      lastErr = err;
      if (idx < candidateModels.length - 1) {
        console.warn(
          `[Gemini] Falling back from ${activeModel} to ${candidateModels[idx + 1]}: ${err.message}`
        );
      }
    }
  }

  throw lastErr || new Error("All Gemini models failed");
}

export async function callGeminiJson(options) {
  const raw = await callGemini({ ...options, jsonMode: true });
  const cleaned = stripJsonFences(raw);
  try {
    return JSON.parse(cleaned);
  } catch {
    const objMatch = cleaned.match(/\{[\s\S]*\}/);
    if (objMatch) {
      return JSON.parse(objMatch[0]);
    }
    throw new Error(`Failed to parse Gemini JSON response: ${cleaned.slice(0, 300)}`);
  }
}
