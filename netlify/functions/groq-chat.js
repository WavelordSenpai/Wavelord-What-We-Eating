function sanitizeModelId(val) {
  const s = String(val || "").trim();
  if (!s || /^gsk_/i.test(s) || /\s/.test(s)) return "";
  return s;
}

exports.handler = async (event) => {
  const headers = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Content-Type": "application/json"
  };
  if (event.httpMethod === "OPTIONS") return { statusCode: 200, headers, body: "" };
  if (event.httpMethod !== "POST") return { statusCode: 405, headers, body: JSON.stringify({ error: "POST only" }) };
  const key = process.env.GROQ_API_KEY;
  if (!key) return { statusCode: 503, headers, body: JSON.stringify({ error: "GROQ_API_KEY not configured on server" }) };
  let body = {};
  try { body = JSON.parse(event.body || "{}"); } catch(e) {}
  const messages = Array.isArray(body.messages) ? body.messages : [];
  const spots = body.spots || body.context || "";
  const spotsText = typeof spots === "string" ? spots : JSON.stringify(spots).slice(0, 8000);
  const system = `You are Wave Buddy for "What We Eating?" - Trinidad & Tobago food finder.\nYou have these real spots with real TT$ prices:\n${spotsText}\nRules:\n- Use ONLY these prices. Never invent a price.\n- If a price is not in the list, say "price not listed yet" - NEVER say $999.\n- If user asks general chat, answer normally, don't force food.\n- Short answers, friendly, Trini vibe.`;

  const envModel = sanitizeModelId(process.env.GROQ_CHAT_MODEL);
  const models = [...new Set([envModel, "openai/gpt-oss-120b", "openai/gpt-oss-20b"].filter(Boolean))];

  try {
    let lastErr = "Groq error";
    let lastStatus = 500;
    for (const model of models) {
      const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: { "Authorization": "Bearer " + key, "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          messages: [{ role: "system", content: system }, ...messages, ...(messages.length ? [] : [{ role: "user", content: body.message || "Hi" }])],
          temperature: 0.7,
          max_tokens: 600
        })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        return { statusCode: 200, headers, body: JSON.stringify({ reply: data.choices?.[0]?.message?.content || "No reply", model }) };
      }
      lastStatus = res.status;
      lastErr = data?.error?.message || "Groq error";
      if (res.status === 401 || res.status === 429) break;
    }
    return { statusCode: lastStatus, headers, body: JSON.stringify({ error: lastErr }) };
  } catch (err) {
    return { statusCode: 500, headers, body: JSON.stringify({ error: String(err?.message || err) }) };
  }
};
