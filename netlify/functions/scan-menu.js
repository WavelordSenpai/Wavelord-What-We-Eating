const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function sanitizeModelId(val) {
  const s = String(val || "").trim();
  // Reject empty values or accidentally pasted Groq API keys (gsk_...)
  if (!s || /^gsk_/i.test(s) || /\s/.test(s)) return "";
  return s;
}

function parseRetrySeconds(errMsg, retryAfterHeader) {
  if (retryAfterHeader) {
    const h = Number(retryAfterHeader);
    if (!isNaN(h) && h > 0) return Math.ceil(h);
  }
  const m = String(errMsg || "").match(/try again in\s+([\d.]+)\s*(ms|s|m)/i);
  if (!m) return 8;
  const val = Number(m[1]);
  const unit = m[2].toLowerCase();
  if (unit === "ms") return Math.max(1, Math.ceil(val / 1000));
  if (unit === "m") return Math.ceil(val * 60);
  return Math.max(1, Math.ceil(val));
}

async function callGroqVision(key, model, image) {
  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      messages: [
        {
          role: "user",
          content: [
            {
              type: "text",
              text: 'Extract menu items and TT$ prices. Reply ONLY JSON array: [{"name":"Item","price":0}]',
            },
            { type: "image_url", image_url: { url: image } },
          ],
        },
      ],
      temperature: 0,
      max_tokens: 900,
    }),
  });
  const data = await res.json().catch(() => ({}));
  const retryAfterHeader = res.headers.get("retry-after");
  return { ok: res.ok, status: res.status, data, retryAfterHeader, model };
}

async function discoverFallbackVisionModels(key, tried) {
  try {
    const res = await fetch("https://api.groq.com/openai/v1/models", {
      headers: { Authorization: "Bearer " + key },
    });
    if (!res.ok) return [];
    const json = await res.json().catch(() => ({}));
    const ids = (json.data || [])
      .map((m) => m.id)
      .filter((id) => id && !tried.has(id) && !/whisper|tts|guard|embed|rerank|orpheus|playai/i.test(id));
    return ids.filter((id) => /qwen|vision|vl|pixtral|scout|maverick|llama-4/i.test(id)).slice(0, 5);
  } catch (_) {
    return [];
  }
}

function extractMenuItems(rawText) {
  let txt = String(rawText || "[]").replace(/```json|```/gi, "").trim();
  let parsed = null;
  try {
    parsed = JSON.parse(txt);
  } catch (_) {
    const arrMatch = txt.match(/\[[\s\S]*\]/);
    const objMatch = txt.match(/\{[\s\S]*\}/);
    const slice = arrMatch ? arrMatch[0] : objMatch ? objMatch[0] : "[]";
    try {
      parsed = JSON.parse(slice);
    } catch (_) {
      parsed = [];
    }
  }
  const rawList = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.items)
    ? parsed.items
    : Array.isArray(parsed?.menu)
    ? parsed.menu
    : [];
  return rawList
    .map((it) => {
      if (typeof it === "string") {
        const m = it.match(/(.+?)\s*[-–—:]\s*\$?\s*(\d+(?:\.\d{1,2})?)/);
        return m ? { name: m[1].trim(), price: Number(m[2]) || 0 } : { name: it.trim(), price: 0 };
      }
      const name = String(it?.name || it?.n || it?.item || it?.dish || "").trim();
      const rawPrice = String(it?.price ?? it?.p ?? it?.cost ?? "0").replace(/[^0-9.]/g, "");
      const price = Number(rawPrice) || 0;
      return { name, price };
    })
    .filter((it) => it.name);
}

exports.handler = async (event) => {
  const headers = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Content-Type": "application/json",
  };
  if (event.httpMethod === "OPTIONS") return { statusCode: 200, headers, body: "" };
  const key = process.env.GROQ_API_KEY;
  if (!key) return { statusCode: 503, headers, body: JSON.stringify({ error: "GROQ_API_KEY not configured on server" }) };

  let body = {};
  try {
    body = JSON.parse(event.body || "{}");
  } catch (_) {}

  let image = body.image || body.imageBase64 || "";
  if (!image) return { statusCode: 400, headers, body: JSON.stringify({ error: "no image received" }) };
  if (!image.startsWith("data:")) image = "data:image/jpeg;base64," + image;

  try {
    const envModel = sanitizeModelId(process.env.GROQ_VISION_MODEL);
    const primaryCandidates = [...new Set([envModel, "qwen/qwen3.8-27b"].filter(Boolean))];
    const tried = new Set();

    let result = null;
    let rateLimitedResult = null;
    let usedModel = primaryCandidates[0];

    for (const model of primaryCandidates) {
      tried.add(model);
      const attempt = await callGroqVision(key, model, image);
      if (attempt.ok) {
        result = attempt;
        usedModel = model;
        break;
      }
      result = attempt;
      if (attempt.status === 429) rateLimitedResult = attempt;
      if (attempt.status === 401) break;
    }

    // Discover alternate vision models if primary failed (non-401)
    if (!result?.ok && result?.status !== 401) {
      const altModels = await discoverFallbackVisionModels(key, tried);
      for (const model of altModels) {
        tried.add(model);
        const attempt = await callGroqVision(key, model, image);
        if (attempt.ok) {
          result = attempt;
          usedModel = model;
          break;
        }
        if (attempt.status === 429) rateLimitedResult = attempt;
        if (!result || result.status !== 429) result = attempt;
      }
    }

    // If any viable vision model hit 429, auto-retry once after short wait or return retryAfter
    const rl = rateLimitedResult || (result?.status === 429 ? result : null);
    if (!result?.ok && rl) {
      const errMsg = rl.data?.error?.message || "";
      const retrySec = parseRetrySeconds(errMsg, rl.retryAfterHeader);
      if (retrySec <= 9) {
        await sleep(retrySec * 1000 + 350);
        const retryAttempt = await callGroqVision(key, rl.model, image);
        if (retryAttempt.ok) {
          result = retryAttempt;
          usedModel = rl.model;
        } else {
          result = retryAttempt;
        }
      }
      if (!result?.ok && result?.status === 429) {
        const finalWait = parseRetrySeconds(result.data?.error?.message || "", result.retryAfterHeader);
        return {
          statusCode: 429,
          headers,
          body: JSON.stringify({
            error: result.data?.error?.message || "Rate limit reached",
            retryAfter: finalWait,
          }),
        };
      }
    }

    if (!result?.ok) {
      return {
        statusCode: result?.status || 500,
        headers,
        body: JSON.stringify({ error: result?.data?.error?.message || "Groq vision error" }),
      };
    }

    const txt = result.data.choices?.[0]?.message?.content || "[]";
    const items = extractMenuItems(txt);
    return { statusCode: 200, headers, body: JSON.stringify({ items, count: items.length, model: usedModel }) };
  } catch (err) {
    return { statusCode: 500, headers, body: JSON.stringify({ error: String(err?.message || err) }) };
  }
};
