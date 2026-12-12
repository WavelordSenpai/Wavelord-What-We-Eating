const fs = require("fs");
const path = require("path");

function cors() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Content-Type": "application/json",
  };
}

const VOTE_FILE = path.join("/tmp", "wwe-votes.json");

function loadStore() {
  if (globalThis.__WWE_VOTES__) return globalThis.__WWE_VOTES__;
  try {
    if (fs.existsSync(VOTE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(VOTE_FILE, "utf8"));
      if (parsed && typeof parsed === "object") {
        globalThis.__WWE_VOTES__ = parsed;
        return parsed;
      }
    }
  } catch (_) {}
  globalThis.__WWE_VOTES__ = {};
  return globalThis.__WWE_VOTES__;
}

function persistStore(store) {
  try {
    fs.writeFileSync(VOTE_FILE, JSON.stringify(store));
  } catch (_) {}
}

function getVote(id) {
  const store = loadStore();
  return store[id] || null;
}

function saveVote(v) {
  const store = loadStore();
  store[v.id] = v;
  persistStore(store);
  return v;
}

function deleteVote(id) {
  const store = loadStore();
  if (store[id]) {
    delete store[id];
    persistStore(store);
  }
}

function toPublic(v) {
  const counts = v.opts.map(() => 0);
  Object.values(v.votes || {}).forEach((oi) => {
    if (counts[oi] !== undefined) counts[oi]++;
  });
  return {
    id: v.id,
    title: v.title,
    opts: v.opts,
    votes: v.votes,
    counts,
    total: Object.keys(v.votes || {}).length,
    createdAt: v.createdAt,
  };
}

exports.handler = async (event) => {
  if (event.httpMethod === "OPTIONS") return { statusCode: 200, headers: cors(), body: "" };
  try {
    if (event.httpMethod === "GET") {
      const id = event.queryStringParameters?.id;
      if (!id) return { statusCode: 400, headers: cors(), body: JSON.stringify({ error: "Missing ?id=" }) };
      const v = getVote(id);
      if (!v) return { statusCode: 404, headers: cors(), body: JSON.stringify({ error: "Vote not found — link expired or wrong ID" }) };
      return { statusCode: 200, headers: cors(), body: JSON.stringify(toPublic(v)) };
    }

    const body = JSON.parse(event.body || "{}");
    const action = body.action;

    if (action === "create") {
      const title = String(body.title || "What We Eating?").trim().slice(0, 100) || "What We Eating?";
      const opts = Array.isArray(body.opts) ? body.opts.map((s) => String(s).trim()).filter(Boolean).slice(0, 10) : [];
      if (opts.length < 2) return { statusCode: 400, headers: cors(), body: JSON.stringify({ error: "Need at least 2 options" }) };
      const id = Math.random().toString(36).slice(2, 10);
      const v = { id, title, opts, votes: {}, createdAt: Date.now() };
      saveVote(v);
      return { statusCode: 200, headers: cors(), body: JSON.stringify(toPublic(v)) };
    }

    if (action === "vote") {
      const v = getVote(body.id);
      if (!v) return { statusCode: 404, headers: cors(), body: JSON.stringify({ error: "Vote not found" }) };
      const voterId = String(body.voterId || "anon").slice(0, 64);
      const oi = Number(body.oi);
      if (!Number.isInteger(oi) || oi < 0 || oi >= v.opts.length) {
        return { statusCode: 400, headers: cors(), body: JSON.stringify({ error: "Invalid option index" }) };
      }
      v.votes[voterId] = oi;
      saveVote(v);
      return { statusCode: 200, headers: cors(), body: JSON.stringify(toPublic(v)) };
    }

    if (action === "clear") {
      if (body.id) deleteVote(body.id);
      return { statusCode: 200, headers: cors(), body: JSON.stringify({ ok: true }) };
    }

    return { statusCode: 400, headers: cors(), body: JSON.stringify({ error: "Unknown action: " + action }) };
  } catch (e) {
    return { statusCode: 500, headers: cors(), body: JSON.stringify({ error: "vote crash: " + e.message }) };
  }
};
