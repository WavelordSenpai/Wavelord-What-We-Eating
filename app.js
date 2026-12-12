// === What We Eating? v3.1 — Trinidad & Tobago Food Finder ===
const WAVELORD_EMAIL = "vireshsingh26@protonmail.com";
function isCapacitor() {
  return !!(
    (window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()) ||
    location.protocol === "capacitor:" ||
    location.protocol === "file:" ||
    (location.hostname === "localhost" && !location.port)
  );
}
const API_BASE = isCapacitor() ? "https://wavelord-what-we-eating.netlify.app" : "";
const API = (p) => API_BASE + p;
async function fetchWithTimeout(url, options = {}, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
const uid = () => "s" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

// Approximate Trinidad & Tobago area coordinates for Near Me distance sorting
const AREA_COORDS = {
  "san juan": [10.6486, -61.4514],
  "port of spain": [10.6549, -61.5019],
  "st james": [10.6634, -61.5315],
  "west mall": [10.6744, -61.5582],
  "chaguanas": [10.5167, -61.4114],
  "curepe": [10.6438, -61.4115],
  "tunapuna": [10.6524, -61.3887],
  "arima": [10.6374, -61.2823],
  "san fernando": [10.2797, -61.4683],
  "couva": [10.4225, -61.4675],
  "maraval": [10.6928, -61.5228],
  "diego martin": [10.7136, -61.5648],
  "trincity": [10.6378, -61.3514],
  "sangre grande": [10.587, -61.13],
  "point fortin": [10.1741, -61.6841],
  "princes town": [10.2718, -61.371],
};

function menuText(m) {
  if (!m) return "";
  if (typeof m === "string") return m;
  const name = m.name || m.n || m.item || m.title || m.dish || "";
  const price = m.price ?? m.p ?? m.cost ?? m.amount ?? "";
  if (!name) return "";
  if (price === "" || price === null || price === undefined || Number(price) === 0) return name;
  return name + " - $" + price;
}

function itemPriceNum(m) {
  if (!m) return null;
  const raw = typeof m === "string" ? m.split(" - $")[1] : (m.price ?? m.p ?? m.cost ?? m.amount);
  const n = Number(raw);
  return !isNaN(n) && n > 0 && n < 9999 ? n : null;
}

function cheapestPrice(spot) {
  const prices = (spot.menu || []).map(itemPriceNum).filter((n) => n !== null);
  if (!prices.length) return null;
  return Math.min(...prices);
}

function cheapestLabel(spot) {
  const p = cheapestPrice(spot);
  return p ? "from $" + p : "price not listed yet";
}

function applyBigText(on) {
  document.documentElement.classList.toggle("big-text", on);
  document.body.classList.toggle("big-text", on);
  const btn = document.querySelector("[data-bigtext]");
  if (btn) btn.textContent = on ? "🔍 Big Text: ON (tap to turn off)" : "🔍 Big Text";
}

function toggleBigText() {
  const on = !document.body.classList.contains("big-text");
  localStorage.setItem("wwe_bigtext", on ? "1" : "0");
  applyBigText(on);
  toast(on ? "Big Text enabled" : "Big Text disabled");
}

let SPOTS = [];
let FAVS = [];
try {
  FAVS = JSON.parse(localStorage.getItem("wwe_favs") || "[]");
  if (!Array.isArray(FAVS)) FAVS = [];
} catch (_) {
  FAVS = [];
}
let IS_ADMIN = sessionStorage.getItem("wwe_admin") === "1";
let EDIT_ID = null;
let DRAFT_PHOTOS = [];
let VOTER_ID = localStorage.getItem("wwe_voter") || "v" + Math.random().toString(36).slice(2, 10);
localStorage.setItem("wwe_voter", VOTER_ID);
let LIVE_VOTE = null;
let LIVE_TIMER = null;
let BUDDY_HISTORY = [];
try {
  BUDDY_HISTORY = JSON.parse(localStorage.getItem("wwe_buddy") || "[]").slice(-12);
  if (!Array.isArray(BUDDY_HISTORY)) BUDDY_HISTORY = [];
} catch (_) {
  BUDDY_HISTORY = [];
}
let USER_LOC = null;
let NEAR_ME_ON = false;
let LIGHTBOX_IMGS = [];
let LIGHTBOX_IDX = 0;
let FILTER = { q: "", area: "", price: "", sort: "rec" };
const CRAVINGS = ["Doubles", "Roti", "Beef", "Chicken", "Pizza", "Burgers", "Seafood", "Breakfast", "Chinese", "Veggie"];

const SEED = [
  { id: "seed1", name: "Patel Doubles", area: "San Juan", phone: "868-555-0101", price: 1, rating: 4.8, menu: [{ n: "Doubles", p: 15 }, { n: "Aloo Pie", p: 12 }, { n: "Pholourie", p: 10 }], photos: [], special: "Doubles $15" },
  { id: "seed2", name: "Sully Roti Shop", area: "Chaguanas", phone: "868-555-0102", price: 1, rating: 4.7, menu: [{ n: "Chicken Roti", p: 45 }, { n: "Beef Roti", p: 50 }, { n: "Buss Up Shut", p: 55 }], photos: [], special: "" },
  { id: "seed3", name: "Burger Joint", area: "San Juan", phone: "868-555-0103", price: 2, rating: 4.5, menu: [{ n: "Beef Burger", p: 85 }, { n: "Fries", p: 35 }, { n: "Milkshake", p: 50 }], photos: [], special: "" },
  { id: "seed4", name: "Island Pizza", area: "West Mall", phone: "868-555-0104", price: 2, rating: 4.4, menu: [{ n: "Pepperoni Pizza", p: 120 }, { n: "Cheese Pizza", p: 100 }], photos: [], special: "2-Slice Combo $45" },
  { id: "seed5", name: "Doubles King", area: "St James", phone: "868-555-0105", price: 1, rating: 4.6, menu: [{ n: "Doubles", p: 16 }, { n: "Souse", p: 30 }], photos: [], special: "" },
  { id: "seed6", name: "Curepe Bake & Shark", area: "Curepe", phone: "868-555-0106", price: 2, rating: 4.8, menu: [{ n: "Bake & Shark", p: 55 }, { n: "Chicken & Fries", p: 45 }, { n: "Seafood Combo", p: 90 }], photos: [], special: "Fresh Shark $55" },
  { id: "seed7", name: "Dragon Wok Express", area: "Port of Spain", phone: "868-555-0107", price: 2, rating: 4.5, menu: [{ n: "Chinese Fried Rice & Chicken", p: 55 }, { n: "Wonton Soup", p: 30 }, { n: "Veggie Chow Mein", p: 45 }], photos: [], special: "" },
  { id: "seed8", name: "Sando Grill House", area: "San Fernando", phone: "868-555-0108", price: 3, rating: 4.7, menu: [{ n: "BBQ Beef Ribs", p: 135 }, { n: "Grilled Chicken Platter", p: 95 }, { n: "Breakfast Saddle", p: 40 }], photos: [], special: "" },
];

function toast(msg) {
  const t = $("#toast");
  if (!t) return;
  t.textContent = msg;
  t.style.display = "block";
  clearTimeout(t._h);
  t._h = setTimeout(() => {
    t.style.display = "none";
  }, 3000);
}

let ROULETTE_SPINNING = false;
let ROULETTE_TIMER = null;
let LAST_ROULETTE_ID = null;

function openModal(html) {
  const m = $("#modal");
  $("#modalBody").innerHTML =
    `<div class="modal-close-bar"><b>What We Eating?</b><button class="chip sm" data-act="closeModal">✕ Close</button></div>` + html;
  m.classList.add("open");
}

function closeModal() {
  clearTimeout(ROULETTE_TIMER);
  ROULETTE_TIMER = null;
  ROULETTE_SPINNING = false;
  $("#modal")?.classList.remove("open");
}

function saveSpots() {
  try {
    localStorage.setItem("wwe_spots", JSON.stringify(SPOTS));
  } catch (e) {
    toast("Storage almost full — try fewer/smaller photos");
  }
}

function loadSpots() {
  try {
    SPOTS = JSON.parse(localStorage.getItem("wwe_spots") || "[]");
  } catch (_) {
    SPOTS = [];
  }
  if (!Array.isArray(SPOTS) || !SPOTS.length) {
    SPOTS = JSON.parse(JSON.stringify(SEED));
    saveSpots();
  }
}

function saveFavs() {
  localStorage.setItem("wwe_favs", JSON.stringify(FAVS));
  updateFavBadge();
}

function updateFavBadge() {
  const b = $("#favBadge");
  if (!b) return;
  const count = FAVS.filter((id) => SPOTS.some((s) => s.id === id)).length;
  b.textContent = String(count);
  b.style.display = count > 0 ? "grid" : "none";
}

function requireAdmin() {
  if (!IS_ADMIN) {
    toast("Admin access required — unlock with PIN");
    go("settings");
    return false;
  }
  return true;
}

function go(v) {
  $$(".view").forEach((x) => x.classList.remove("active"));
  const el = $("#v-" + v);
  if (el) el.classList.add("active");
  $$("#nav button").forEach((b) => b.classList.toggle("on", b.dataset.v === v));
  window.scrollTo(0, 0);
  if (v === "vote") renderVote();
  if (v === "favs") renderFavs();
  if (v === "top10") renderTop10();
  if (v === "browse") renderBrowse();
  if (v === "compare") doCompare();
}

function skipSplash() {
  $("#splash")?.classList.add("done");
  if (!localStorage.getItem("wwe_onboard")) showOnboard(0);
}

let OB_STEP = 0;
const OB_STEPS = [
  { e: "🔍", h: "Search what yuh feeling for", p: "Type doubles, roti, beef — we show the best spots near you." },
  { e: "⚖️", h: "Compare before yuh spend", p: "See TT$ prices side by side so yuh doh waste money." },
  { e: "🗳️", h: "Vote with family", p: "Create a live poll, share the link, everybody votes once." },
  { e: "🍔", h: "Talk to Wave Buddy", p: "Tap the burger. Ask for cheap eats, areas, or local picks." },
];

function showOnboard(i) {
  OB_STEP = i;
  const s = OB_STEPS[i];
  $("#obEm").textContent = s.e;
  $("#obH").textContent = s.h;
  $("#obP").textContent = s.p;
  $("#obBtn").textContent = i === OB_STEPS.length - 1 ? "Start Eating 🍔" : "Next →";
  $("#onboard").classList.add("show");
}

function obNext() {
  if (OB_STEP < OB_STEPS.length - 1) showOnboard(OB_STEP + 1);
  else {
    $("#onboard").classList.remove("show");
    localStorage.setItem("wwe_onboard", "1");
  }
}

function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function spotDistanceKm(s) {
  if (!USER_LOC) return null;
  const key = String(s.area || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  let coords = AREA_COORDS[key];
  if (!coords && key) {
    const matchKey = Object.keys(AREA_COORDS).find((k) => key.includes(k) || k.includes(key));
    if (matchKey) coords = AREA_COORDS[matchKey];
  }
  if (!coords) return null;
  return haversineKm(USER_LOC.lat, USER_LOC.lng, coords[0], coords[1]);
}

function cheapest(s) {
  const p = cheapestPrice(s);
  return p === null ? 9999 : p;
}

function spotMenuText(s) {
  return (s.menu || []).map((m) => menuText(m)).filter(Boolean).join(" • ");
}

function matches(s, q) {
  if (!q) return true;
  const clean = String(q).toLowerCase().replace(/[^\w\s$'-]/g, " ").trim();
  if (!clean) return true;
  const hay = (
    s.name +
    " " +
    s.area +
    " " +
    (s.special || "") +
    " " +
    (s.tags || "") +
    " " +
    (s.category || "") +
    " " +
    (s.menu || []).map((m) => menuText(m)).join(" ")
  ).toLowerCase();
  if (hay.includes(clean)) return true;
  const stop = new Set(["in", "at", "near", "by", "find", "show", "me", "the", "a", "an", "for", "with", "spot", "spots", "food", "eats", "some", "any", "want", "to", "eat"]);
  const words = clean.split(/\s+/).filter((w) => w && !stop.has(w));
  if (!words.length) return false;
  return words.every((w) => hay.includes(w));
}

function filteredSpots() {
  let list = SPOTS.filter((s) => {
    if (FILTER.area && s.area !== FILTER.area) return false;
    if (FILTER.price && String(s.price) !== String(FILTER.price)) return false;
    if (!matches(s, FILTER.q)) return false;
    return true;
  });
  if (FILTER.sort === "low") list = [...list].sort((a, b) => cheapest(a) - cheapest(b));
  if (FILTER.sort === "rating") list = [...list].sort((a, b) => (b.rating || 0) - (a.rating || 0));
  if (FILTER.sort === "near" && USER_LOC) {
    list = [...list].sort((a, b) => (spotDistanceKm(a) ?? 999) - (spotDistanceKm(b) ?? 999));
  }
  return list;
}

function spotCard(s) {
  const fav = FAVS.includes(s.id) ? "❤️" : "🤍";
  const img = s.photos?.[0]
    ? `<img src="${esc(s.photos[0])}" data-act="openPhoto" data-id="${esc(s.id)}" data-idx="0" alt="${esc(s.name)}">`
    : "";
  const dist = USER_LOC ? spotDistanceKm(s) : null;
  const distHtml = dist !== null ? `<span class="dist-badge">📍 ~${dist.toFixed(1)} km</span>` : "";
  const adminBtns = IS_ADMIN
    ? `<div class="chips" style="margin-top:8px"><button class="chip sm" data-admin-only data-act="editSpot" data-id="${esc(s.id)}">✏️ Edit</button><button class="chip sm" data-admin-only data-act="delSpot" data-id="${esc(s.id)}">🗑️ Delete</button></div>`
    : "";
  return `<article class="card"><div class="cardBody">
  <div class="spot-head"><h3>${esc(s.name)}</h3><span class="spot-rating">⭐ ${s.rating || 4.5}</span></div>
  <p class="mut">${esc(s.area)} • ${"$".repeat(s.price || 1)}${s.special ? ` • 🔥 ${esc(s.special)}` : ""}${distHtml}</p>
  ${img}
  <p class="menu-preview">${esc(spotMenuText(s))}</p>
  <div class="chips">
    <button class="chip sm" data-act="fav" data-id="${esc(s.id)}">${fav} Favourite</button>
    <button class="chip sm" data-act="shareSpot" data-id="${esc(s.id)}">🔗 Share</button>
    <button class="chip sm" data-act="openSpot" data-id="${esc(s.id)}">👀 View</button>
  </div>${adminBtns}</div></article>`;
}

function renderHome() {
  const list = filteredSpots();
  const qTrim = FILTER.q.trim();
  $("#homeCount").textContent = `${list.length} spot${list.length === 1 ? "" : "s"} • ${SPOTS.length} total`;
  const emptyHtml = qTrim
    ? `<div class="sec"><p class="voice-status warn" style="margin-top:0">Sorry, that isn't on list — I couldn't find "${esc(qTrim)}". Try chicken, beef, doubles, roti, or an area like Chaguanas.</p><button class="chip" data-act="clearFilters" style="margin-top:10px">Show All Spots</button></div>`
    : `<div class="sec"><p class="mut">No spots match your filters. Tap Clear to see all spots.</p></div>`;
  $("#homeList").innerHTML = list.map(spotCard).join("") || emptyHtml;

  ["#forYou", "#specialsSec", "#trendSec", "#top10Sec"].forEach((sel) => {
    const el = $(sel);
    if (el) el.style.display = qTrim ? "none" : "";
  });

  const top = [...SPOTS].sort((a, b) => (b.rating || 0) - (a.rating || 0)).slice(0, 3);
  $("#forYou").innerHTML = `<h2>⭐ For You</h2><p class="sub" style="margin-bottom:10px">Top rated picks right now</p><div class="stack">${top.map(spotCard).join("")}</div>`;

  const specials = SPOTS.filter((s) => s.special);
  $("#specialsSec").innerHTML = specials.length
    ? `<div class="sec"><h2>🔥 Today's Specials</h2>` +
      specials.map((s) => `<p style="margin-top:8px"><b>${esc(s.name)}</b> — ${esc(s.special)} <span class="mut">• ${esc(s.area)}</span></p>`).join("") +
      `</div>`
    : "";

  const trending = [...SPOTS].sort((a, b) => cheapest(a) - cheapest(b)).slice(0, 3);
  $("#trendSec").innerHTML =
    `<div class="sec"><h2>💸 Best Value</h2>` +
    trending.map((s) => `<p style="margin-top:8px"><b>${esc(s.name)}</b> — ${cheapestLabel(s)} <span class="mut">• ${esc(s.area)}</span></p>`).join("") +
    `</div>`;

  const top5 = [...SPOTS].sort((a, b) => (b.rating || 0) - (a.rating || 0)).slice(0, 5);
  $("#top10Sec").innerHTML =
    `<div class="sec"><div class="secHead"><h2>🏆 Top 5</h2><button class="chip sm" data-act="go" data-v="top10">See Top 10 →</button></div>` +
    top5.map((s, i) => `<p style="margin-top:8px">${i + 1}. <b>${esc(s.name)}</b> ⭐ ${s.rating || 4.5} <span class="mut">• ${esc(s.area)}</span></p>`).join("") +
    `</div>`;

  // Sync active craving chip state
  $$("#chips .chip").forEach((c) => {
    c.classList.toggle("on", FILTER.q.toLowerCase() === (c.dataset.q || "").toLowerCase() && FILTER.q !== "");
  });
}

function renderBrowse() {
  const bc = $("#browseCount");
  if (bc) bc.textContent = `${SPOTS.length} total`;
  $("#browseList").innerHTML = SPOTS.map(spotCard).join("") || `<p class="mut">No spots saved yet.</p>`;
}

function renderTop10() {
  const list = [...SPOTS].sort((a, b) => (b.rating || 0) - (a.rating || 0)).slice(0, 10);
  $("#top10Out").innerHTML = list
    .map(
      (s, i) =>
        `<div class="card"><div class="cardBody"><div class="spot-head"><b>${i + 1}. ${esc(s.name)}</b><span class="spot-rating">⭐ ${s.rating || 4.5}</span></div><p class="mut" style="margin-top:4px">${esc(s.area)} • ${"$".repeat(s.price || 1)} • ${cheapestLabel(s)}</p><p class="menu-preview">${esc(spotMenuText(s))}</p><div class="chips"><button class="chip sm" data-act="openSpot" data-id="${esc(s.id)}">👀 View</button><button class="chip sm" data-act="fav" data-id="${esc(s.id)}">${FAVS.includes(s.id) ? "❤️" : "🤍"} Favourite</button></div></div></div>`
    )
    .join("");
}

function renderFavs() {
  const list = SPOTS.filter((s) => FAVS.includes(s.id));
  $("#favOut").innerHTML = list.length
    ? list.map(spotCard).join("")
    : `<div class="sec"><p class="mut">No favourites yet. Tap 🤍 on any spot to save it here.</p><button class="chip" data-act="go" data-v="home" style="margin-top:10px">Explore Spots</button></div>`;
}

function fillFilters() {
  const areas = ["", ...new Set(SPOTS.map((s) => s.area).filter(Boolean))].sort();
  const prevC = $("#cCraving")?.value;
  const prevCArea = $("#cArea")?.value;

  $("#fArea").innerHTML = areas.map((a) => `<option value="${esc(a)}">${a ? esc(a) : "All areas"}</option>`).join("");
  $("#fArea").value = areas.includes(FILTER.area) ? FILTER.area : "";
  $("#fPrice").value = FILTER.price || "";
  $("#fSort").value = FILTER.sort || "rec";

  $("#cArea").innerHTML = areas.map((a) => `<option value="${esc(a)}">${a ? esc(a) : "All areas"}</option>`).join("");
  if (prevCArea && areas.includes(prevCArea)) $("#cArea").value = prevCArea;

  $("#cCraving").innerHTML = CRAVINGS.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join("");
  if (prevC && CRAVINGS.includes(prevC)) $("#cCraving").value = prevC;

  $("#chips").innerHTML = CRAVINGS.slice(0, 8)
    .map((c) => `<button class="chip" data-act="chipQ" data-q="${esc(c)}">${esc(c)}</button>`)
    .join("");
}

function renderAll() {
  fillFilters();
  renderHome();
  renderBrowse();
  renderTop10();
  renderFavs();
  updateAdminUI();
  updateFavBadge();
}

function openSpot(id) {
  const s = SPOTS.find((x) => x.id === id);
  if (!s) return;
  const dist = USER_LOC ? spotDistanceKm(s) : null;
  openModal(`<h2>${esc(s.name)}</h2>
  <p class="mut" style="margin-top:4px">${esc(s.area)} • ${"$".repeat(s.price || 1)} • ⭐ ${s.rating || 4.5}${dist !== null ? ` • 📍 ~${dist.toFixed(1)} km` : ""}</p>
  ${s.special ? `<p style="margin-top:8px;color:#ffd477;font-weight:700">🔥 Special: ${esc(s.special)}</p>` : ""}
  ${(s.photos || [])
    .map(
      (p, i) =>
        `<img src="${esc(p)}" data-act="openPhoto" data-id="${esc(s.id)}" data-idx="${i}" alt="${esc(s.name)}" style="width:100%;height:190px;object-fit:cover;border-radius:12px;margin-top:10px;cursor:pointer">`
    )
    .join("")}
  <div style="margin-top:14px">
    <h3 style="margin-bottom:6px">Menu</h3>
    ${(s.menu || [])
      .map((m) => {
        const p = itemPriceNum(m);
        const name = typeof m === "string" ? m.split(" - $")[0] : (m.n || m.name || "");
        return `<div class="row" style="padding:7px 0;border-bottom:1px solid #2b2b34"><span style="flex:1">${esc(name)}</span><b>${p ? "$" + p : "Not listed"}</b></div>`;
      })
      .join("")}
  </div>
  ${s.phone ? `<p style="margin-top:12px">📞 <a href="tel:${esc(s.phone)}" style="color:#ff9a00">${esc(s.phone)}</a></p>` : ""}
  <div class="chips" style="margin-top:14px">
    <button class="chip" data-act="fav" data-id="${esc(s.id)}">${FAVS.includes(s.id) ? "❤️" : "🤍"} Favourite</button>
    <button class="chip" data-act="shareSpot" data-id="${esc(s.id)}">🔗 Share</button>
    ${IS_ADMIN ? `<button class="chip" data-admin-only data-act="editSpotFromModal" data-id="${esc(s.id)}">✏️ Edit / Add More</button>` : ""}
  </div>`);
}

function toggleFav(id) {
  FAVS = FAVS.includes(id) ? FAVS.filter((x) => x !== id) : [...FAVS, id];
  saveFavs();
  renderAll();
  toast(FAVS.includes(id) ? "Added to favourites ❤️" : "Removed from favourites");
}

function shareSpot(id) {
  const s = SPOTS.find((x) => x.id === id);
  if (!s) return;
  const link = location.origin + location.pathname + "#spot=" + encodeURIComponent(id);
  if (navigator.share) {
    navigator.share({ title: s.name + " — What We Eating?", text: `${s.name} (${s.area}) — ${cheapestLabel(s)}`, url: link }).catch(() => {
      copyText(link);
      toast("Link copied: " + s.name);
    });
  } else {
    copyText(link);
    toast("Link copied: " + s.name);
  }
}

function copyText(t) {
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(t).catch(() => fallbackCopy(t));
  } else {
    fallbackCopy(t);
  }
}

function fallbackCopy(t) {
  const ta = document.createElement("textarea");
  ta.value = t;
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.select();
  try {
    document.execCommand("copy");
  } catch (_) {}
  ta.remove();
}

function renderDraftPhotos() {
  const wrap = $("#aPhotoPrev");
  if (!wrap) return;
  wrap.innerHTML = DRAFT_PHOTOS.map(
    (src, idx) =>
      `<div class="photo-thumb"><img src="${esc(src)}" alt="Spot photo"><button type="button" class="photo-del" data-act="removeDraftPhoto" data-idx="${idx}" aria-label="Remove photo">✕</button></div>`
  ).join("");
}

function resetAddForm() {
  EDIT_ID = null;
  DRAFT_PHOTOS = [];
  try {
    sessionStorage.removeItem("wwe_draft_spot");
  } catch (_) {}
  $("#addTitle").innerHTML = `➕ Add / Edit Spot <span class="admin-pill">ADMIN</span>`;
  $("#editBanner").style.display = "none";
  $("#cancelEditBtn").style.display = "none";
  $("#fName").value = "";
  $("#fArea2").value = "";
  $("#fPhone").value = "";
  $("#fSpecial").value = "";
  $("#fPriceTier").value = "auto";
  $("#aMenu").value = "";
  $("#scanStatus").textContent = "";
  $("#menuRows").innerHTML = "";
  renderDraftPhotos();
  addMenuRow();
  updateMenuCount();
}

function editSpot(id) {
  if (!requireAdmin()) return;
  const s = SPOTS.find((x) => x.id === id);
  if (!s) return;
  EDIT_ID = id;
  DRAFT_PHOTOS = Array.isArray(s.photos) ? [...s.photos] : [];
  $("#addTitle").innerHTML = `✏️ Edit Spot <span class="admin-pill">ADMIN</span>`;
  $("#editBanner").style.display = "block";
  $("#editBanner").textContent = "Editing: " + s.name + " — Save to update, or Cancel to return.";
  $("#fName").value = s.name;
  $("#fArea2").value = s.area || "";
  $("#fPhone").value = s.phone || "";
  $("#fSpecial").value = s.special || "";
  $("#fPriceTier").value = s.price ? String(s.price) : "auto";
  $("#menuRows").innerHTML = "";
  (s.menu || []).forEach((m) => {
    const nm = typeof m === "string" ? m.split(" - $")[0] : (m.n ?? m.name ?? "");
    const pr = typeof m === "string" ? (m.split(" - $")[1] || "") : (m.p ?? m.price ?? "");
    addMenuRow(nm, pr);
  });
  if (!(s.menu || []).length) addMenuRow();
  $("#aMenu").value = "";
  $("#cancelEditBtn").style.display = "inline-block";
  renderDraftPhotos();
  go("add");
}

function delSpot(id) {
  if (!requireAdmin()) return;
  const s = SPOTS.find((x) => x.id === id);
  if (!s) return;
  openModal(`<h2>🗑️ Delete Spot?</h2>
  <p class="sub" style="margin:8px 0 16px">Are you sure you want to remove <b>${esc(s.name)}</b> (${esc(s.area)})?</p>
  <div class="row">
    <button class="primary" data-act="confirmDelSpot" data-id="${esc(s.id)}">Yes, Delete</button>
    <button class="chip" data-act="closeModal">Cancel</button>
  </div>`);
}

function confirmDelSpot(id) {
  if (!requireAdmin()) return;
  SPOTS = SPOTS.filter((s) => s.id !== id);
  FAVS = FAVS.filter((fid) => fid !== id);
  saveSpots();
  saveFavs();
  closeModal();
  renderAll();
  toast("Spot deleted");
}

function doCompare() {
  const craving = ($("#cCraving")?.value || "").toLowerCase();
  const area = $("#cArea")?.value || "";
  const list = SPOTS.filter(
    (s) => (!area || s.area === area) && (s.menu || []).some((m) => menuText(m).toLowerCase().includes(craving))
  );
  if (!list.length) {
    $("#compareOut").innerHTML = `<div class="sec"><p class="mut">No matches for ${esc(craving)}${area ? " in " + esc(area) : ""}. Try another craving or All areas.</p></div>`;
    return;
  }
  const scored = list
    .map((s) => {
      const m = s.menu.find((x) => menuText(x).toLowerCase().includes(craving)) || s.menu[0];
      const price = itemPriceNum(m);
      return { s, m, price };
    })
    .sort((a, b) => (a.price ?? 99999) - (b.price ?? 99999));

  const minPrice = scored.find((x) => x.price !== null)?.price ?? null;
  const rows = scored
    .map(({ s, m, price }) => {
      const name = typeof m === "string" ? m.split(" - $")[0] : (m?.n || m?.name || "-");
      const isBest = minPrice !== null && price === minPrice;
      return `<tr style="${isBest ? "background:rgba(124,252,154,.08)" : ""}">
        <td><b>${esc(s.name)}</b><br><span class="mut">${esc(s.area)}</span></td>
        <td>${esc(name)}</td>
        <td><b>${price !== null ? "$" + price : "Not listed"}</b>${isBest ? ' <span style="color:#7CFC9A;font-size:.75rem">★ Best</span>' : ""}</td>
        <td>⭐ ${s.rating || 4.5}</td>
      </tr>`;
    })
    .join("");
  $("#compareOut").innerHTML = `<div class="sec" style="overflow-x:auto"><table><tr><th>Spot</th><th>Item</th><th>Price</th><th>Rating</th></tr>${rows}</table></div>`;
}

function spinRoulette() {
  if (ROULETTE_SPINNING || !SPOTS.length) return;
  ROULETTE_SPINNING = true;
  clearTimeout(ROULETTE_TIMER);

  const btn = $("#spinAgainBtn");
  const wheel = $("#rouletteWheel");
  const resEl = $("#rouletteResult");
  if (btn) {
    btn.disabled = true;
    btn.classList.add("spinning");
    btn.textContent = "🎲 Spinning...";
  }
  if (resEl) {
    resEl.innerHTML = `<p class="mut">Spinning the wheel...</p>`;
  }

  const pool = filteredSpots().length ? filteredSpots() : SPOTS;
  const choices = pool.length > 1 ? pool.filter((x) => x.id !== LAST_ROULETTE_ID) : pool;
  const s = choices[Math.floor(Math.random() * choices.length)] || pool[0];
  LAST_ROULETTE_ID = s.id;

  if (wheel) {
    wheel.style.transition = "none";
    wheel.style.transform = "rotate(0deg)";
    void wheel.offsetWidth;
    const deg = 1080 + Math.floor(Math.random() * 360);
    wheel.style.transition = "transform 0.9s cubic-bezier(.17,.67,.22,1)";
    wheel.style.transform = `rotate(${deg}deg)`;
  }

  ROULETTE_TIMER = setTimeout(() => {
    try {
      const out = $("#rouletteResult");
      if (out) {
        out.innerHTML = `
          <h3 style="margin-top:4px;font-size:1.35rem">${esc(s.name)}</h3>
          <p class="mut" style="margin-top:4px">${esc(s.area)} • ${"$".repeat(s.price || 1)} • ⭐ ${s.rating || 4.5}</p>
          <p style="margin-top:8px">${esc(spotMenuText(s))}</p>
          <div class="chips" style="justify-content:center;margin-top:10px">
            <button class="primary" data-act="openSpot" data-id="${esc(s.id)}">View Spot</button>
          </div>
        `;
      }
    } finally {
      ROULETTE_SPINNING = false;
      const b = $("#spinAgainBtn");
      if (b) {
        b.disabled = false;
        b.classList.remove("spinning");
        b.textContent = "🎲 Spin Again";
      }
    }
  }, 920);
}

function roulette() {
  if (!SPOTS.length) {
    toast("No spots available yet");
    return;
  }
  ROULETTE_SPINNING = false;
  openModal(`<h2>🎲 Food Roulette</h2>
  <div class="roulette-stage">
    <div class="roulette-wheel-wrap">
      <div class="roulette-pointer">▼</div>
      <div id="rouletteWheel" class="roulette-wheel">
        <div class="roulette-center">🍔</div>
      </div>
    </div>
    <div id="rouletteResult" style="width:100%">
      <p class="mut">Spinning the wheel...</p>
    </div>
    <div class="chips" style="justify-content:center;margin-top:4px">
      <button id="spinAgainBtn" class="chip accent-chip" data-act="spinRoulette">🎲 Spin Again</button>
    </div>
  </div>`);
  spinRoulette();
}

function showNearMeHelp(reason) {
  const box = $("#nearMeStatus");
  const isDenied = reason === "denied";
  const msg = isDenied
    ? "Location is blocked. Go to Settings > Apps > What We Eating > Permissions > Location > Allow, then tap Near Me again."
    : "Turn on Location / GPS on your phone, then try again.";
  if (box) {
    box.innerHTML = `
      <div>${isDenied ? "📍" : "📡"} <b>${esc(msg)}</b></div>
      <div class="chips" style="margin-top:2px">
        ${isDenied && isCapacitor() ? `<button class="chip sm accent-chip" data-act="openAppSettings">⚙️ Open App Settings</button>` : ""}
        <button class="chip sm ${isDenied && isCapacitor() ? "" : "accent-chip"}" data-act="retryNearMe">📍 Try Again</button>
        <button class="chip sm" data-act="dismissNearMeHelp">✕ Dismiss</button>
      </div>
    `;
    box.style.display = "flex";
  }
  toast(isDenied ? "Location blocked — allow it in App Settings" : "Turn on Location / GPS, then try again");
}

async function nearMe() {
  const box = $("#nearMeStatus");
  if (NEAR_ME_ON) {
    NEAR_ME_ON = false;
    USER_LOC = null;
    if (FILTER.sort === "near") {
      FILTER.sort = "rec";
      $("#fSort").value = "rec";
    }
    $("#nearMeBtn")?.classList.remove("on");
    if (box) box.style.display = "none";
    renderHome();
    toast("Near Me turned off");
    return;
  }

  if (box) box.style.display = "none";

  if (!navigator.geolocation) {
    showNearMeHelp("gps");
    return;
  }

  if (navigator.permissions?.query) {
    try {
      const perm = await navigator.permissions.query({ name: "geolocation" });
      if (perm.state === "denied") {
        NEAR_ME_ON = false;
        USER_LOC = null;
        $("#nearMeBtn")?.classList.remove("on");
        showNearMeHelp("denied");
        return;
      }
    } catch (_) {}
  }

  toast("📍 Getting your GPS location...");
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      USER_LOC = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      NEAR_ME_ON = true;
      FILTER.sort = "near";
      $("#fSort").value = "near";
      $("#nearMeBtn")?.classList.add("on");
      if (box) box.style.display = "none";
      renderHome();
      toast("📍 Sorted by nearest spots");
    },
    (err) => {
      NEAR_ME_ON = false;
      USER_LOC = null;
      $("#nearMeBtn")?.classList.remove("on");
      if (FILTER.sort === "near") {
        FILTER.sort = "rec";
        $("#fSort").value = "rec";
      }
      renderHome();
      showNearMeHelp(err && err.code === 1 ? "denied" : "gps");
    },
    { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }
  );
}

function updateMenuCount() {
  const count = getMenuFromRows().length;
  const el = $("#menuItemCount");
  if (el) el.textContent = `${count} item${count === 1 ? "" : "s"}`;
}

function saveDraftSpot() {
  try {
    sessionStorage.setItem(
      "wwe_draft_spot",
      JSON.stringify({
        editId: EDIT_ID,
        name: $("#fName")?.value || "",
        area: $("#fArea2")?.value || "",
        phone: $("#fPhone")?.value || "",
        special: $("#fSpecial")?.value || "",
        priceTier: $("#fPriceTier")?.value || "auto",
        menu: getMenuFromRows(),
      })
    );
  } catch (_) {}
}

function loadDraftSpot() {
  try {
    const raw = sessionStorage.getItem("wwe_draft_spot");
    if (!raw) return;
    const d = JSON.parse(raw);
    if (!d || (!d.name && !(d.menu && d.menu.length))) return;
    if (d.name && $("#fName")) $("#fName").value = d.name;
    if (d.area && $("#fArea2")) $("#fArea2").value = d.area;
    if (d.phone && $("#fPhone")) $("#fPhone").value = d.phone;
    if (d.special && $("#fSpecial")) $("#fSpecial").value = d.special;
    if (d.priceTier && $("#fPriceTier")) $("#fPriceTier").value = d.priceTier;
    if (Array.isArray(d.menu) && d.menu.length && $("#menuRows")) {
      $("#menuRows").innerHTML = "";
      d.menu.forEach((m) => addMenuRow(m.n ?? "", m.p ?? ""));
    }
    updateMenuCount();
  } catch (_) {}
}

function addMenuRow(name = "", price = "") {
  const div = document.createElement("div");
  div.className = "menuRow";
  div.innerHTML = `<input placeholder="Item name" value="${esc(name)}"><input placeholder="$" type="number" inputmode="numeric" value="${esc(price)}"><button type="button" class="chip sm" data-act="removeRow" aria-label="Remove item">✕</button>`;
  $("#menuRows").appendChild(div);
  updateMenuCount();
}

function getMenuFromRows() {
  return [...$$("#menuRows .menuRow")]
    .map((r) => {
      const inp = r.querySelectorAll("input");
      return { n: inp[0].value.trim(), p: Number(inp[1].value) || 0 };
    })
    .filter((m) => m.n);
}

function appendMenuItems(items, silent = false) {
  const existing = getMenuFromRows().map((m) => m.n.toLowerCase());
  let added = 0;
  for (const it of items) {
    const nm = String(it.n || it.name || "").trim();
    const pr = it.p ?? it.price ?? "";
    if (!nm || existing.includes(nm.toLowerCase())) continue;
    const rows = $$("#menuRows .menuRow");
    const empty = rows.find((r) => !r.querySelector("input").value.trim());
    if (empty) {
      const inp = empty.querySelectorAll("input");
      inp[0].value = nm;
      inp[1].value = pr;
      added++;
      existing.push(nm.toLowerCase());
    } else {
      addMenuRow(nm, pr);
      added++;
      existing.push(nm.toLowerCase());
    }
  }
  updateMenuCount();
  saveDraftSpot();
  if (!silent) {
    if (added) toast(`Added ${added} item${added === 1 ? "" : "s"} ✅`);
    else toast("No new items — all duplicates");
  }
  return added;
}

function parseMenuText(text) {
  const out = [];
  String(text || "")
    .split("\n")
    .forEach((line) => {
      line = line.trim();
      if (!line) return;
      const m = line.match(/(.+?)\s*[-–—:]\s*\$?\s*(\d+(?:\.\d{1,2})?)/);
      if (m) out.push({ n: m[1].trim(), p: Number(m[2]) });
      else if (line.length > 1) out.push({ n: line, p: 0 });
    });
  return out;
}

async function compressImage(file, maxW = 1024, quality = 0.72) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const scale = Math.min(1, maxW / img.width);
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      const ctx = c.getContext("2d");
      ctx.drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      c.toBlob(
        (b) => {
          // Free canvas backing store immediately to prevent WebView OOM
          c.width = 0;
          c.height = 0;
          if (!b) return reject(new Error("Compress failed"));
          const r = new FileReader();
          r.onload = () => resolve({ dataUrl: r.result, size: b.size, w, h });
          r.onerror = () => reject(new Error("File read failed"));
          r.readAsDataURL(b);
        },
        "image/jpeg",
        quality
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not read image"));
    };
    img.src = url;
  });
}

let SCAN_BUSY = false;
const waitMs = (ms) => new Promise((r) => setTimeout(r, ms));

async function scanSinglePhoto(file, index, total) {
  const prefix = total > 1 ? `[${index + 1}/${total}] ` : "";
  $("#scanStatus").textContent = `${prefix}Compressing photo...`;
  const c = await compressImage(file, 1024, 0.72);
  const base64 = c.dataUrl.split(",")[1];
  const kb = (c.size / 1024).toFixed(0);

  for (let attempt = 0; attempt < 3; attempt++) {
    $("#scanStatus").textContent = `${prefix}Compressed (${kb} KB) — scanning with AI...`;
    const res = await fetch(API("/.netlify/functions/scan-menu"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ imageBase64: base64, image: base64 }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 429 && attempt < 2) {
      let waitSec = Math.min(20, Math.max(3, Number(data.retryAfter) || 8));
      while (waitSec > 0) {
        $("#scanStatus").textContent = `${prefix}⏳ Groq rate limit — retrying automatically in ${waitSec}s...`;
        await waitMs(1000);
        waitSec--;
      }
      continue;
    }
    if (!res.ok) throw new Error(data.error || "Scan failed: " + res.status);
    return data.items || data.menu || [];
  }
  throw new Error("Rate limit reached — wait a few seconds and tap scan again");
}

async function handleScanFiles(fileList) {
  const files = [...(fileList || [])].filter(Boolean);
  if (!files.length) {
    toast("No photo picked");
    return;
  }
  if (SCAN_BUSY) {
    toast("Scan already running — please wait");
    return;
  }
  SCAN_BUSY = true;
  let totalAdded = 0;
  let totalDetected = 0;
  try {
    for (let i = 0; i < files.length; i++) {
      const items = await scanSinglePhoto(files[i], i, files.length);
      totalDetected += items.length;
      if (items.length) {
        totalAdded += appendMenuItems(
          items.map((it) => ({ n: it.n || it.name, p: it.p ?? it.price ?? 0 })),
          true
        );
      }
      // Small breathing gap between multiple photos to reduce 429 rate limits
      if (i < files.length - 1) {
        $("#scanStatus").textContent = `✅ Photo ${i + 1}/${files.length} added (${totalAdded} new items) — preparing next...`;
        await waitMs(1500);
      }
    }
    if (!totalDetected) {
      $("#scanStatus").textContent = "⚠️ No menu items detected — try closer lighting";
      toast("No items detected — try closer photo");
    } else {
      $("#scanStatus").textContent = `✅ Done! Added ${totalAdded} new item${totalAdded === 1 ? "" : "s"} (${getMenuFromRows().length} total in menu)`;
      toast(`Added ${totalAdded} menu items ✅ — upload more anytime!`);
    }
  } catch (e) {
    $("#scanStatus").textContent = `❌ ${e.message}${totalAdded ? ` (${totalAdded} items already added safely)` : ""}`;
    toast("Scan paused: " + e.message);
  } finally {
    SCAN_BUSY = false;
  }
}

let ACTIVE_RECORDER = null;
let VOICE_SEARCH_BUSY = false;

async function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = String(reader.result || "");
      resolve(res.includes(",") ? res.split(",")[1] : res);
    };
    reader.onerror = () => reject(new Error("Audio read failed"));
    reader.readAsDataURL(blob);
  });
}

async function recordAndTranscribe() {
  if (ACTIVE_RECORDER && ACTIVE_RECORDER.state === "recording") {
    try {
      ACTIVE_RECORDER.stop();
    } catch (_) {}
    return { status: "stopped", text: "" };
  }

  let androidMicGranted = null;
  if (typeof window.AndroidBridge?.hasAudioPermission === "function") {
    try {
      androidMicGranted = !!window.AndroidBridge.hasAudioPermission();
    } catch (_) {
      androidMicGranted = null;
    }
  }

  const mrSupported = !!(navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== "undefined");
  const srSupported = !!(window.SpeechRecognition || window.webkitSpeechRecognition);
  console.log("mic permission state =", androidMicGranted === null ? "web-runtime" : androidMicGranted ? "granted" : "denied");
  console.log("MediaRecorder supported =", mrSupported);
  console.log("SpeechRecognition supported =", srSupported);

  if (androidMicGranted === false) {
    try {
      window.AndroidBridge.requestAudioPermission?.();
    } catch (_) {}
    return { status: "denied", text: "" };
  }

  if (!mrSupported) {
    return { status: "unsupported", text: "" };
  }

  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (err) {
    const errName = err?.name || err?.message || String(err);
    console.log("transcribe error = getUserMedia:", errName);
    if (androidMicGranted === null && (errName === "NotAllowedError" || errName === "PermissionDeniedError")) {
      return { status: "denied", text: "" };
    }
    return { status: "mr_failed", text: "" };
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = (resObj) => {
      if (!settled) {
        settled = true;
        ACTIVE_RECORDER = null;
        stream.getTracks().forEach((t) => {
          try { t.stop(); } catch (_) {}
        });
        resolve(resObj);
      }
    };

    try {
      const mimeType = MediaRecorder.isTypeSupported("audio/webm") ? "audio/webm" : "";
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      ACTIVE_RECORDER = recorder;
      const chunks = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };
      recorder.onerror = (ev) => {
        console.log("transcribe error = recorder error:", ev?.error?.name || "MediaRecorder");
        finish({ status: "mr_failed", text: "" });
      };
      recorder.onstop = async () => {
        try {
          const blob = new Blob(chunks, { type: mimeType || "audio/webm" });
          if (blob.size < 256) {
            console.log("transcribe error = audio too short (" + blob.size + " bytes)");
            return finish({ status: "no_speech", text: "" });
          }
          toast("⏳ Transcribing...");
          const audioBase64 = await blobToBase64(blob);
          const res = await fetchWithTimeout(API("/.netlify/functions/transcribe"), {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ audioBase64, audio: audioBase64 }),
          }, 15000);
          const data = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(data.error || "HTTP " + res.status);
          const txt = (data.text || data.transcript || "").trim();
          if (!txt) {
            console.log("transcribe error = empty transcript returned");
            return finish({ status: "no_speech", text: "" });
          }
          finish({ status: "ok", text: txt });
        } catch (err) {
          console.log("transcribe error =", err?.message || String(err));
          finish({ status: "no_speech", text: "" });
        }
      };

      recorder.start();
      toast("🎤 Listening... tap mic again or pause to send");
      setTimeout(() => {
        if (recorder.state === "recording") {
          try { recorder.stop(); } catch (_) {}
        }
      }, 5000);
    } catch (err) {
      console.log("transcribe error = MediaRecorder start:", err?.message || String(err));
      finish({ status: "mr_failed", text: "" });
    }
  });
}

async function speechRecognitionFallback() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    return null;
  }
  return new Promise((resolve) => {
    let settled = false;
    const done = (val) => {
      if (!settled) {
        settled = true;
        resolve(val);
      }
    };
    try {
      const r = new SR();
      r.lang = "en-US";
      r.interimResults = false;
      r.maxAlternatives = 1;
      r.onresult = (e) => done((e.results?.[0]?.[0]?.transcript || "").trim());
      r.onerror = (e) => {
        console.log("transcribe error = SpeechRecognition fallback:", e?.error || "error");
        done("");
      };
      r.onend = () => done("");
      r.start();
      setTimeout(() => {
        try { r.stop(); } catch (_) {}
        done("");
      }, 7000);
    } catch (err) {
      console.log("transcribe error = SpeechRecognition init:", err?.message || String(err));
      done(null);
    }
  });
}

async function voiceToText(detailed = false) {
  const rec = await recordAndTranscribe();
  if (rec.status === "stopped") {
    return detailed ? rec : "";
  }
  if (rec.status === "denied") {
    if (!detailed) toast("Mic denied - tap mic again to allow, or type instead");
    return detailed ? rec : "";
  }
  if (rec.status === "ok" && rec.text) {
    return detailed ? rec : rec.text;
  }
  if (rec.status === "no_speech") {
    if (!detailed) toast("Didn't hear that - try again or type chicken, beef, doubles");
    return detailed ? rec : "";
  }

  // Fallback ONLY if MediaRecorder was unsupported or failed to start
  const srText = await speechRecognitionFallback();
  if (srText) {
    const okObj = { status: "ok", text: srText };
    return detailed ? okObj : srText;
  }

  if (rec.status === "unsupported" && srText === null) {
    if (!detailed) toast("Voice not supported on this device - type instead");
    return detailed ? { status: "unsupported", text: "" } : "";
  }

  const fallbackStatus = rec.status === "unsupported" ? "unsupported" : "no_speech";
  if (!detailed) {
    toast(
      fallbackStatus === "unsupported"
        ? "Voice not supported on this device - type instead"
        : "Didn't hear that - try again or type chicken, beef, doubles"
    );
  }
  return detailed ? { status: fallbackStatus, text: "" } : "";
}

async function voiceSearch() {
  const btn = $("#voiceSearchBtn");
  const statusEl = $("#voiceStatus");

  if (VOICE_SEARCH_BUSY && ACTIVE_RECORDER && ACTIVE_RECORDER.state === "recording") {
    try {
      ACTIVE_RECORDER.stop();
    } catch (_) {}
    return;
  }
  if (VOICE_SEARCH_BUSY) return;

  VOICE_SEARCH_BUSY = true;
  if (btn) btn.classList.add("listening");
  if (statusEl) {
    statusEl.className = "voice-status";
    statusEl.textContent = "🎤 Listening... say a food or area (e.g. chicken, beef, Chaguanas)";
  }

  try {
    const res = await voiceToText(true);
    if (res.status === "stopped") return;
    if (res.status === "denied") {
      const msg = "Mic denied - tap mic again to allow, or type instead";
      if (statusEl) {
        statusEl.className = "voice-status warn";
        statusEl.textContent = msg;
      }
      toast(msg);
      return;
    }
    if (res.status === "unsupported") {
      const msg = "Voice not supported on this device - type instead";
      if (statusEl) {
        statusEl.className = "voice-status warn";
        statusEl.textContent = msg;
      }
      toast(msg);
      return;
    }

    const t = String(res.text || "").replace(/[.!?]+$/g, "").trim();
    if (!t || res.status === "no_speech") {
      const msg = "Didn't hear that - try again or type chicken, beef, doubles";
      if (statusEl) {
        statusEl.className = "voice-status warn";
        statusEl.textContent = msg;
      }
      toast(msg);
      return;
    }

    $("#vQ").value = t;
    FILTER.q = t;
    renderHome();
    const matchesCount = filteredSpots().length;
    if (!matchesCount) {
      const sorryMsg = `Sorry, that isn't on list — couldn't find "${t}". Try chicken, beef, doubles, roti.`;
      if (statusEl) {
        statusEl.className = "voice-status warn";
        statusEl.textContent = sorryMsg;
      }
      toast("Sorry, that isn't on list");
    } else {
      if (statusEl) {
        statusEl.className = "voice-status";
        statusEl.textContent = `🎤 Heard "${t}" — ${matchesCount} spot${matchesCount === 1 ? "" : "s"} found`;
      }
      toast("Heard: " + t);
    }
  } finally {
    VOICE_SEARCH_BUSY = false;
    if (btn) btn.classList.remove("listening");
  }
}

async function voiceMenu() {
  toast("🎤 Speak menu items — e.g. 'Beef Burger - 85'");
  const t = await voiceToText();
  if (!t) return;
  const items = parseMenuText(t.replace(/ dollars?/gi, "").replace(/,/g, "\n"));
  if (items.length) appendMenuItems(items);
  else toast("Heard: " + t + " — try 'Beef Burger - 85'");
}

function voteShareLink(id) {
  return location.origin + location.pathname + "?vote=" + encodeURIComponent(id);
}

async function createVote() {
  const title = ($("#vTitle").value || "What We Eating?").trim().slice(0, 100);
  const opts = ($("#vOpt").value || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (opts.length < 2) {
    toast("Enter at least 2 comma-separated options");
    return;
  }
  try {
    const res = await fetch(API("/.netlify/functions/vote"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "create", title, opts }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Vote failed: " + res.status);
    LIVE_VOTE = data;
    $("#voteLinkInput").value = voteShareLink(data.id);
    renderVote();
    startLivePoll();
    toast("Vote created — share the link ✅");
  } catch (e) {
    toast("Vote failed: " + e.message);
  }
}

async function fetchLiveVote(id) {
  try {
    const res = await fetch(API("/.netlify/functions/vote?id=" + encodeURIComponent(id)));
    if (!res.ok) return null;
    return await res.json();
  } catch (_) {
    return null;
  }
}

function startLivePoll() {
  stopLivePoll();
  if (!LIVE_VOTE?.id) return;
  LIVE_TIMER = setInterval(async () => {
    const v = await fetchLiveVote(LIVE_VOTE.id);
    if (v) {
      LIVE_VOTE = v;
      renderVote();
    }
  }, 2000);
}

function stopLivePoll() {
  if (LIVE_TIMER) clearInterval(LIVE_TIMER);
  LIVE_TIMER = null;
}

function renderVote() {
  const out = $("#voteOut");
  if (!out) return;
  if (!LIVE_VOTE) {
    out.innerHTML = `<div class="sec"><p class="mut">No active vote. Create one above, or open a shared vote link.</p></div>`;
    return;
  }
  const total = LIVE_VOTE.total ?? Object.keys(LIVE_VOTE.votes || {}).length;
  out.innerHTML =
    `<div class="sec"><h3>${esc(LIVE_VOTE.title)}</h3><p class="mut" style="margin-top:4px">${total} vote${total === 1 ? "" : "s"} • Live updates every 2s</p>` +
    LIVE_VOTE.opts
      .map((o, i) => {
        const c = LIVE_VOTE.counts?.[i] ?? 0;
        const pct = total ? Math.round((c / total) * 100) : 0;
        const mine = LIVE_VOTE.votes?.[VOTER_ID] === i;
        return `<button class="voteOpt ${mine ? "voted" : ""}" data-act="castVote" data-oi="${i}"><span>${esc(o)} ${mine ? "✅" : ""}</span><b>${c} (${pct}%)</b></button><div class="bar"><i style="width:${pct}%"></i></div>`;
      })
      .join("") +
    `</div>`;
  if (LIVE_VOTE.id) $("#voteLinkInput").value = voteShareLink(LIVE_VOTE.id);
}

async function castVote(oi) {
  if (!LIVE_VOTE?.id) return;
  try {
    const res = await fetch(API("/.netlify/functions/vote"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "vote", id: LIVE_VOTE.id, voterId: VOTER_ID, oi: Number(oi) }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Vote failed: " + res.status);
    LIVE_VOTE = data;
    renderVote();
    toast("Vote counted ✅ — tap another option anytime to switch");
  } catch (e) {
    toast("Vote failed: " + e.message);
  }
}

async function clearAllVotes() {
  if (LIVE_VOTE?.id) {
    try {
      await fetch(API("/.netlify/functions/vote"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "clear", id: LIVE_VOTE.id }),
      });
    } catch (_) {}
  }
  LIVE_VOTE = null;
  stopLivePoll();
  $("#voteLinkInput").value = "";
  renderVote();
  toast("Vote cleared — start a new one");
}

async function handleSharedVote() {
  const p = new URLSearchParams(location.search);
  const id = p.get("vote") || p.get("poll");
  if (id) {
    const v = await fetchLiveVote(id);
    if (v) {
      LIVE_VOTE = v;
      renderVote();
      startLivePoll();
      go("vote");
      toast("Joined shared vote ✅");
    } else {
      toast("That vote link is expired or not found");
    }
    return;
  }
  const hash = location.hash;
  if (hash.startsWith("#vote=")) {
    const id2 = decodeURIComponent(hash.slice(6));
    const v = await fetchLiveVote(id2);
    if (v) {
      LIVE_VOTE = v;
      renderVote();
      startLivePoll();
      go("vote");
    }
  }
}

function buddyOpen() {
  $("#buddyPanel").classList.add("open");
  if (!$("#buddyMsgs").innerHTML.trim()) {
    buddySay("Yo! I'm Wave Buddy 🍔\nAsk me 'cheap doubles in San Juan', 'roti under $50', or anything else!");
  }
  setTimeout(() => $("#buddyText")?.focus(), 100);
}

function buddyClose() {
  $("#buddyPanel").classList.remove("open");
}

function buddyClear() {
  BUDDY_HISTORY = [];
  localStorage.removeItem("wwe_buddy");
  $("#buddyMsgs").innerHTML = "";
  buddySay("Chat cleared! What yuh feeling to eat today? 🍔");
}

function buddySay(t) {
  const d = document.createElement("div");
  d.className = "msg";
  d.textContent = t;
  $("#buddyMsgs").appendChild(d);
  $("#buddyMsgs").scrollTop = 1e9;
}

function buddyMe(t) {
  const d = document.createElement("div");
  d.className = "msg me";
  d.textContent = t;
  $("#buddyMsgs").appendChild(d);
  $("#buddyMsgs").scrollTop = 1e9;
}

function localBuddyAnswer(q) {
  const low = q.toLowerCase();
  if (low.includes("joke")) {
    return "Why did the doubles cross the road? To get to the other chutney 😂";
  }

  // Extract price limit e.g. "under 50" or "under $40"
  const budgetMatch = low.match(/(?:under|below|less than|max)\s*\$?\s*(\d+)/);
  const maxBudget = budgetMatch ? Number(budgetMatch[1]) : null;

  // Extract words > 2 chars to match spots, areas, or menu items
  const tokens = low.replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((w) => w.length > 2 && !["the", "for", "and", "best", "cheap", "cheapest", "find", "show", "under", "near", "where", "eat", "food", "spot", "spots", "what"].includes(w));

  let candidates = [...SPOTS];
  if (maxBudget !== null) {
    candidates = candidates.filter((s) => {
      const p = cheapestPrice(s);
      return p !== null && p <= maxBudget;
    });
  }

  if (tokens.length) {
    const scored = candidates
      .map((s) => {
        const hay = (s.name + " " + s.area + " " + (s.special || "") + " " + spotMenuText(s)).toLowerCase();
        const score = tokens.reduce((acc, w) => acc + (hay.includes(w) ? 1 : 0), 0);
        return { s, score };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score || (b.s.rating || 0) - (a.s.rating || 0));

    if (scored.length) {
      return (
        "Here's what I found for you:\n" +
        scored
          .slice(0, 4)
          .map(({ s }) => `• ${s.name} (${s.area}) ⭐ ${s.rating || 4.5} — ${cheapestLabel(s)}\n  ${spotMenuText(s).slice(0, 95)}`)
          .join("\n")
      );
    }
  }

  if (low.includes("cheap") || low.includes("budget") || maxBudget !== null) {
    const cheap = [...(candidates.length ? candidates : SPOTS)].sort((a, b) => cheapest(a) - cheapest(b)).slice(0, 3);
    return (
      (maxBudget !== null ? `Spots under $${maxBudget}:\n` : "Cheapest eats right now:\n") +
      cheap.map((s) => `• ${s.name} (${s.area}) — ${cheapestLabel(s)} — ${spotMenuText(s).slice(0, 80)}`).join("\n")
    );
  }

  if (low.includes("best") || low.includes("top") || low.includes("recommend")) {
    const top = [...SPOTS].sort((a, b) => (b.rating || 0) - (a.rating || 0)).slice(0, 3);
    return "Top rated spots:\n" + top.map((s) => `• ${s.name} (${s.area}) ⭐ ${s.rating || 4.5} — ${cheapestLabel(s)}`).join("\n");
  }

  const cheap = [...SPOTS].sort((a, b) => cheapest(a) - cheapest(b)).slice(0, 3);
  return (
    "I checked our T&T spots — here are the best value picks:\n" +
    cheap.map((s) => `• ${s.name} (${s.area}) — ${cheapestLabel(s)}`).join("\n") +
    "\n\nTry asking 'cheap doubles in San Juan' or 'roti under $50'!"
  );
}

async function buddyAsk() {
  const inp = $("#buddyText");
  const q = inp.value.trim();
  if (!q) return;
  buddyMe(q);
  inp.value = "";
  BUDDY_HISTORY.push({ role: "user", content: q });
  BUDDY_HISTORY = BUDDY_HISTORY.slice(-12);
  localStorage.setItem("wwe_buddy", JSON.stringify(BUDDY_HISTORY));
  buddySay("Thinking...");
  const thinking = $("#buddyMsgs").lastChild;
  try {
    const context = SPOTS.map((s) => `${s.name} | ${s.area} | ⭐${s.rating} | ${spotMenuText(s)}`).join("\n");
    const res = await fetchWithTimeout(API("/.netlify/functions/groq-chat"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: q,
        messages: BUDDY_HISTORY,
        context,
        spots: SPOTS,
        mode: IS_MINIMIZED ? "general" : "food",
      }),
    }, 15000);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Buddy offline");
    const ans = data.reply || data.answer || data.text || "";
    if (!ans) throw new Error("Empty reply");
    thinking.textContent = ans;
    BUDDY_HISTORY.push({ role: "assistant", content: ans });
    BUDDY_HISTORY = BUDDY_HISTORY.slice(-12);
    localStorage.setItem("wwe_buddy", JSON.stringify(BUDDY_HISTORY));
  } catch (_) {
    const ans = localBuddyAnswer(q);
    thinking.textContent = ans;
    BUDDY_HISTORY.push({ role: "assistant", content: ans });
    BUDDY_HISTORY = BUDDY_HISTORY.slice(-12);
    localStorage.setItem("wwe_buddy", JSON.stringify(BUDDY_HISTORY));
  }
}

async function buddyVoice() {
  const t = await voiceToText();
  if (t) {
    $("#buddyText").value = t;
    buddyAsk();
  }
}

let IS_MINIMIZED = false;

function openBuddyMenu() {
  buddyClose();
  $("#buddyMenu")?.classList.add("open");
}

function closeBuddyMenu() {
  $("#buddyMenu")?.classList.remove("open");
}

function restoreFromMinimized(openAI = false) {
  IS_MINIMIZED = false;
  document.body.classList.remove("is-minimized");
  closeBuddyMenu();
  if (openAI) buddyOpen();
}

function leaveApp() {
  closeBuddyMenu();
  if (isCapacitor() && window.AndroidBridge?.exitApp) {
    try {
      window.AndroidBridge.exitApp();
      return;
    } catch (_) {}
  }
  IS_MINIMIZED = false;
  document.body.classList.remove("is-minimized");
  buddyClose();
  closeModal();
  $("#splash")?.classList.remove("done");
}

function minimizeToBubble() {
  buddyClose();
  closeModal();
  closeBuddyMenu();
  if (isCapacitor()) {
    try {
      if (window.AndroidBridge?.minimizeToBubble) {
        const startedSystemOverlay = window.AndroidBridge.minimizeToBubble();
        if (startedSystemOverlay) return;
      } else if (window.Capacitor?.Plugins?.Buddy?.minimize) {
        window.Capacitor.Plugins.Buddy.minimize();
        return;
      }
    } catch (_) {}
  }
  IS_MINIMIZED = true;
  document.body.classList.add("is-minimized");
}

function clampBuddyPosition() {
  const fab = $("#buddyFab");
  if (!fab || !fab.style.left || !fab.style.top) return;
  const maxX = Math.max(8, window.innerWidth - 68);
  const maxY = Math.max(12, window.innerHeight - 72);
  const curX = parseFloat(fab.style.left) || 16;
  const curY = parseFloat(fab.style.top) || Math.max(12, window.innerHeight - 144);
  fab.style.left = Math.max(8, Math.min(maxX, curX)) + "px";
  fab.style.top = Math.max(12, Math.min(maxY, curY)) + "px";
}

function initDraggableBuddyFab() {
  const fab = $("#buddyFab");
  if (!fab) return;
  let dragging = false;
  let moved = false;
  let startX = 0;
  let startY = 0;
  let origLeft = 0;
  let origTop = 0;
  let lastDragEnd = 0;

  try {
    const saved = JSON.parse(localStorage.getItem("wwe_fab_pos") || "null");
    if (saved && typeof saved.x === "number" && typeof saved.y === "number") {
      fab.style.left = saved.x + "px";
      fab.style.top = saved.y + "px";
      fab.style.right = "auto";
      fab.style.bottom = "auto";
      clampBuddyPosition();
    }
  } catch (_) {}

  window.addEventListener("resize", clampBuddyPosition);

  fab.addEventListener("pointerdown", (e) => {
    dragging = true;
    moved = false;
    startX = e.clientX;
    startY = e.clientY;
    const rect = fab.getBoundingClientRect();
    origLeft = rect.left;
    origTop = rect.top;
    fab.style.left = origLeft + "px";
    fab.style.top = origTop + "px";
    fab.style.right = "auto";
    fab.style.bottom = "auto";
    fab.classList.add("dragging");
    try {
      fab.setPointerCapture(e.pointerId);
    } catch (_) {}
  });

  fab.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if (Math.abs(dx) > 12 || Math.abs(dy) > 12) {
      moved = true;
      closeBuddyMenu();
    }
    const maxX = Math.max(8, window.innerWidth - 68);
    const maxY = Math.max(12, window.innerHeight - 72);
    const nx = Math.max(8, Math.min(maxX, origLeft + dx));
    const ny = Math.max(12, Math.min(maxY, origTop + dy));
    fab.style.left = nx + "px";
    fab.style.top = ny + "px";
  });

  const endDrag = (e) => {
    if (!dragging) return;
    dragging = false;
    fab.classList.remove("dragging");
    try {
      fab.releasePointerCapture(e.pointerId);
    } catch (_) {}
    if (moved) {
      lastDragEnd = Date.now();
      const rect = fab.getBoundingClientRect();
      const maxX = Math.max(8, window.innerWidth - 68);
      const snapX = rect.left + rect.width / 2 < window.innerWidth / 2 ? 12 : maxX - 4;
      fab.style.left = snapX + "px";
      clampBuddyPosition();
      try {
        localStorage.setItem("wwe_fab_pos", JSON.stringify({ x: snapX, y: Math.round(rect.top) }));
      } catch (_) {}
    } else {
      if (Date.now() - lastDragEnd < 250) return;
      if (IS_MINIMIZED) {
        if ($("#buddyPanel")?.classList.contains("open")) {
          buddyClose();
        } else if ($("#buddyMenu")?.classList.contains("open")) {
          closeBuddyMenu();
        } else {
          openBuddyMenu();
        }
      } else {
        minimizeToBubble();
      }
    }
  };

  fab.addEventListener("pointerup", endDrag);
  fab.addEventListener("pointercancel", endDrag);
}

window.buddyOpen = buddyOpen;
window.skipSplash = skipSplash;

function updateAdminUI() {
  document.body.classList.toggle("is-admin", IS_ADMIN);
  document.body.classList.toggle("is-capacitor", isCapacitor());
  const ao = $("#adminOut");
  if (ao) ao.textContent = IS_ADMIN ? "✅ Admin ON — you can Add, Edit, and Delete spots" : "🔒 Admin OFF";
}

function tryAdminPin(pin) {
  if (pin === "1919") {
    IS_ADMIN = true;
    sessionStorage.setItem("wwe_admin", "1");
    if ($("#adminPin")) $("#adminPin").value = "";
    if ($("#quickAdminPin")) $("#quickAdminPin").value = "";
    updateAdminUI();
    renderAll();
    toast("Admin unlocked ✅");
  } else {
    toast("Wrong PIN");
  }
}

function adminLogin() {
  tryAdminPin(($("#adminPin")?.value || "").trim());
}

function quickAdminLogin() {
  tryAdminPin(($("#quickAdminPin")?.value || "").trim());
}

function adminLogout() {
  IS_ADMIN = false;
  sessionStorage.removeItem("wwe_admin");
  updateAdminUI();
  renderAll();
  toast("Admin locked 🔒");
}

function backup() {
  const data = JSON.stringify({ spots: SPOTS, favs: FAVS, exportedAt: new Date().toISOString() }, null, 2);
  copyText(data);
  try {
    const blob = new Blob([data], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "what-we-eating-backup.json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  } catch (_) {}
  toast("Backup downloaded & copied to clipboard ✅");
}

function openRestoreModal() {
  openModal(`<h2>📥 Restore Backup</h2>
  <p class="sub" style="margin:6px 0 12px">Upload a backup <code>.json</code> file or paste your backup JSON below.</p>
  <input id="restoreFile" type="file" accept=".json,application/json" style="margin-bottom:10px">
  <textarea id="restoreJson" rows="6" placeholder='{"spots":[...],"favs":[...]}'></textarea>
  <div class="row" style="margin-top:12px">
    <button class="primary" data-act="applyRestore">Restore Data</button>
    <button class="chip" data-act="closeModal">Cancel</button>
  </div>`);
}

function applyRestore() {
  const raw = ($("#restoreJson")?.value || "").trim();
  if (!raw) {
    toast("Paste backup JSON or pick a file first");
    return;
  }
  try {
    const d = JSON.parse(raw);
    if (Array.isArray(d.spots) && d.spots.length) SPOTS = d.spots;
    if (Array.isArray(d.favs)) FAVS = d.favs;
    saveSpots();
    saveFavs();
    closeModal();
    renderAll();
    toast("Backup restored ✅");
  } catch (_) {
    toast("Invalid backup JSON");
  }
}

function computeAutoPriceTier(menu) {
  const prices = menu.map((m) => Number(m.p)).filter((n) => n > 0);
  if (!prices.length) return 2;
  const min = Math.min(...prices);
  if (min <= 35) return 1;
  if (min <= 85) return 2;
  return 3;
}

function saveSpot() {
  if (!requireAdmin()) return;
  const name = $("#fName").value.trim();
  if (!name) {
    toast("Need a spot name");
    return;
  }
  const paste = $("#aMenu").value.trim();
  if (paste) appendMenuItems(parseMenuText(paste), true);
  const finalMenu = getMenuFromRows();
  if (!finalMenu.length) {
    toast("Add at least 1 menu item");
    return;
  }
  const tierVal = $("#fPriceTier")?.value || "auto";
  const priceTier = tierVal === "auto" ? computeAutoPriceTier(finalMenu) : Number(tierVal) || 2;
  const old = EDIT_ID ? SPOTS.find((x) => x.id === EDIT_ID) : null;

  const s = {
    id: EDIT_ID || uid(),
    name,
    area: $("#fArea2").value.trim() || "San Juan",
    phone: $("#fPhone").value.trim(),
    price: priceTier,
    rating: old ? old.rating || 4.5 : 4.5,
    menu: finalMenu,
    photos: [...DRAFT_PHOTOS],
    special: $("#fSpecial")?.value.trim() || "",
  };

  if (EDIT_ID && old) {
    SPOTS = SPOTS.map((x) => (x.id === EDIT_ID ? s : x));
    toast("Spot updated ✅");
  } else {
    SPOTS.unshift(s);
    toast("Spot saved ✅");
  }
  resetAddForm();
  saveSpots();
  renderAll();
  go("home");
}

function sendReport() {
  const el = $("#reportText");
  const text = (el?.value || "").trim();
  if (!text) {
    toast("Describe what happened first");
    return;
  }
  const fullBody =
    "What happened:\n" +
    text +
    "\n\nDevice: " +
    navigator.userAgent +
    "\nPage: " +
    location.href +
    "\nTime: " +
    new Date().toLocaleString();
  copyText(fullBody);
  const subject = encodeURIComponent("What We Eating - Bug Report");
  const body = encodeURIComponent(fullBody);
  const link = document.createElement("a");
  link.href = "mailto:" + WAVELORD_EMAIL + "?subject=" + subject + "&body=" + body;
  link.click();
  if (el) el.value = "";
  $("#reportModal")?.classList.remove("open");
  toast("Report copied & email opened ✅");
}

function openPhoto(id, idx) {
  const s = SPOTS.find((x) => x.id === id);
  if (!s?.photos?.length) return;
  LIGHTBOX_IMGS = s.photos;
  LIGHTBOX_IDX = Number(idx) || 0;
  updateLightbox();
  $("#lightbox").classList.add("open");
}

function updateLightbox() {
  $("#lightboxImg").src = LIGHTBOX_IMGS[LIGHTBOX_IDX];
  $("#lbCount").textContent = LIGHTBOX_IDX + 1 + " / " + LIGHTBOX_IMGS.length;
}

document.addEventListener("click", (e) => {
  const el = e.target.closest("[data-act]");
  if (!el) return;
  const act = el.dataset.act;
  const id = el.dataset.id;
  switch (act) {
    case "go":
      go(el.dataset.v);
      break;
    case "skipSplash":
      skipSplash();
      break;
    case "obNext":
      obNext();
      break;
    case "obSkip":
      $("#onboard").classList.remove("show");
      localStorage.setItem("wwe_onboard", "1");
      break;
    case "closeModal":
      closeModal();
      break;
    case "chipQ": {
      const q = el.dataset.q || "";
      FILTER.q = FILTER.q.toLowerCase() === q.toLowerCase() ? "" : q;
      $("#vQ").value = FILTER.q;
      if ($("#voiceStatus")) $("#voiceStatus").textContent = "";
      renderHome();
      break;
    }
    case "clearFilters":
      FILTER = { q: "", area: "", price: "", sort: "rec" };
      NEAR_ME_ON = false;
      USER_LOC = null;
      $("#vQ").value = "";
      $("#nearMeBtn")?.classList.remove("on");
      if ($("#voiceStatus")) $("#voiceStatus").textContent = "";
      if ($("#nearMeStatus")) $("#nearMeStatus").style.display = "none";
      renderAll();
      break;
    case "nearMe":
      nearMe();
      break;
    case "retryNearMe":
      NEAR_ME_ON = false;
      nearMe();
      break;
    case "dismissNearMeHelp":
      if ($("#nearMeStatus")) $("#nearMeStatus").style.display = "none";
      break;
    case "openAppSettings":
      try {
        window.location.href = "intent:#Intent;action=android.settings.APPLICATION_DETAILS_SETTINGS;data=package:com.wavelord.whatweeating;end";
      } catch (_) {}
      toast("Go to Settings > Apps > What We Eating > Permissions > Location > Allow");
      break;
    case "voiceSearch":
      voiceSearch();
      break;
    case "roulette":
      roulette();
      break;
    case "spinRoulette":
      spinRoulette();
      break;
    case "doCompare":
      doCompare();
      break;
    case "fav":
      toggleFav(id);
      break;
    case "shareSpot":
      shareSpot(id);
      break;
    case "openSpot":
      openSpot(id);
      break;
    case "editSpot":
      editSpot(id);
      break;
    case "editSpotFromModal":
      closeModal();
      editSpot(id);
      break;
    case "delSpot":
      delSpot(id);
      break;
    case "confirmDelSpot":
      confirmDelSpot(id);
      break;
    case "openPhoto":
      openPhoto(id, el.dataset.idx);
      break;
    case "removeDraftPhoto": {
      const idx = Number(el.dataset.idx);
      if (!isNaN(idx)) {
        DRAFT_PHOTOS.splice(idx, 1);
        renderDraftPhotos();
      }
      break;
    }
    case "lbPrev":
      LIGHTBOX_IDX = (LIGHTBOX_IDX - 1 + LIGHTBOX_IMGS.length) % LIGHTBOX_IMGS.length;
      updateLightbox();
      break;
    case "lbNext":
      LIGHTBOX_IDX = (LIGHTBOX_IDX + 1) % LIGHTBOX_IMGS.length;
      updateLightbox();
      break;
    case "lbClose":
      $("#lightbox").classList.remove("open");
      break;
    case "addMenuRow":
      addMenuRow();
      saveDraftSpot();
      break;
    case "removeRow":
      el.closest(".menuRow")?.remove();
      updateMenuCount();
      saveDraftSpot();
      break;
    case "pasteMenu": {
      const items = parseMenuText($("#aMenu").value);
      if (items.length) appendMenuItems(items);
      else toast("Paste a menu first — e.g. Beef Burger - $85");
      break;
    }
    case "scanCamera":
      $("#scanInputCamera").click();
      break;
    case "scanUpload":
      $("#scanInputUpload").click();
      break;
    case "voiceMenu":
      voiceMenu();
      break;
    case "saveSpot":
      saveSpot();
      break;
    case "cancelEdit":
      resetAddForm();
      break;
    case "createVote":
      createVote();
      break;
    case "castVote":
      castVote(el.dataset.oi);
      break;
    case "shareVote": {
      const l = $("#voteLinkInput").value;
      if (!l) {
        toast("Create a vote first");
        break;
      }
      if (navigator.share) {
        navigator.share({ title: LIVE_VOTE?.title || "Family Vote", url: l }).catch(() => {
          copyText(l);
          toast("Link copied — share on WhatsApp");
        });
      } else {
        copyText(l);
        toast("Link copied — share on WhatsApp");
      }
      break;
    }
    case "copyVoteLink": {
      const l = $("#voteLinkInput").value;
      if (!l) {
        toast("Create a vote first");
        break;
      }
      copyText(l);
      toast("Link copied ✅");
      break;
    }
    case "clearAllVotes":
      clearAllVotes();
      break;
    case "adminLogin":
      adminLogin();
      break;
    case "quickAdminLogin":
      quickAdminLogin();
      break;
    case "adminLogout":
      adminLogout();
      break;
    case "backup":
      backup();
      break;
    case "restore":
      openRestoreModal();
      break;
    case "applyRestore":
      applyRestore();
      break;
    case "bigText":
      toggleBigText();
      break;
    case "tutorial":
      localStorage.removeItem("wwe_onboard");
      showOnboard(0);
      break;
    case "report":
      $("#reportModal")?.classList.add("open");
      break;
    case "closeReport":
      $("#reportModal")?.classList.remove("open");
      break;
    case "sendReport":
      sendReport();
      break;
    case "openBuddy":
      buddyOpen();
      break;
    case "buddyClose":
      buddyClose();
      break;
    case "buddyClear":
      buddyClear();
      break;
    case "buddySend":
      buddyAsk();
      break;
    case "buddyVoice":
      buddyVoice();
      break;
    case "buddyMinimize":
      buddyClose();
      minimizeToBubble();
      break;
    case "minimizeToBubble":
      minimizeToBubble();
      break;
    case "closeBuddyMenu":
      closeBuddyMenu();
      break;
    case "buddyMenuReturn":
      restoreFromMinimized(false);
      break;
    case "buddyMenuAI":
      closeBuddyMenu();
      buddyOpen();
      break;
    case "buddyMenuLeave":
      leaveApp();
      break;
  }
});

document.addEventListener("input", (e) => {
  if (e.target.id === "vQ") {
    FILTER.q = e.target.value;
    if (!FILTER.q.trim() && $("#voiceStatus")) $("#voiceStatus").textContent = "";
    renderHome();
  }
  if (e.target.closest("#v-add")) {
    updateMenuCount();
    saveDraftSpot();
  }
});

document.addEventListener("change", async (e) => {
  if (e.target.id === "fArea") {
    FILTER.area = e.target.value;
    renderHome();
  }
  if (e.target.id === "fPrice") {
    FILTER.price = e.target.value;
    renderHome();
  }
  if (e.target.id === "fSort") {
    FILTER.sort = e.target.value;
    if (FILTER.sort === "near" && !USER_LOC) nearMe();
    else renderHome();
  }
  if (e.target.id === "cCraving" || e.target.id === "cArea") {
    doCompare();
  }
  if (e.target.id === "scanInputCamera" || e.target.id === "scanInputUpload") {
    const files = [...(e.target.files || [])];
    e.target.value = "";
    if (files.length) handleScanFiles(files);
  }
  if (e.target.id === "aPhotos") {
    const files = [...(e.target.files || [])];
    if (!files.length) return;
    let added = 0;
    for (const f of files) {
      try {
        const c = await compressImage(f, 1000, 0.75);
        DRAFT_PHOTOS.push(c.dataUrl);
        added++;
      } catch (_) {}
    }
    e.target.value = "";
    renderDraftPhotos();
    if (added) toast(`${added} photo(s) attached — tap Save Spot to keep`);
  }
  if (e.target.id === "restoreFile") {
    const f = e.target.files?.[0];
    if (!f) return;
    const text = await f.text().catch(() => "");
    if ($("#restoreJson")) $("#restoreJson").value = text;
  }
});

document.addEventListener("keydown", (e) => {
  if (e.target.id === "buddyText" && e.key === "Enter") buddyAsk();
  if (e.target.id === "adminPin" && e.key === "Enter") adminLogin();
  if (e.target.id === "quickAdminPin" && e.key === "Enter") quickAdminLogin();
  if (e.key === "Escape") {
    closeModal();
    buddyClose();
    $("#lightbox")?.classList.remove("open");
    $("#reportModal")?.classList.remove("open");
  }
});

document.addEventListener("visibilitychange", async () => {
  if (!document.hidden && LIVE_VOTE?.id) {
    const v = await fetchLiveVote(LIVE_VOTE.id);
    if (v) {
      LIVE_VOTE = v;
      renderVote();
    }
  }
});

$("#modal")?.addEventListener("click", (e) => {
  if (e.target.id === "modal") closeModal();
});
$("#reportModal")?.addEventListener("click", (e) => {
  if (e.target.id === "reportModal") $("#reportModal").classList.remove("open");
});
$("#lightbox")?.addEventListener("click", (e) => {
  if (e.target.id === "lightbox") $("#lightbox").classList.remove("open");
});

function killNetlify() {
  document.querySelectorAll("a, div, span, button, iframe").forEach((el) => {
    const txt = (el.textContent || "").toLowerCase();
    const href = (el.getAttribute && el.getAttribute("href")) || "";
    if (
      (txt.includes("powered by netlify") || href.includes("netlify.com")) &&
      el.id !== "topbar" &&
      !el.closest("main") &&
      !el.closest("#nav")
    ) {
      el.remove();
    }
  });
}

if (localStorage.getItem("wwe_bigtext") === "1") applyBigText(true);
loadSpots();
addMenuRow();
loadDraftSpot();
renderAll();
initDraggableBuddyFab();
handleSharedVote();
killNetlify();
setInterval(killNetlify, 800);

if (location.hash.startsWith("#spot=")) {
  const id = decodeURIComponent(location.hash.slice(6));
  setTimeout(() => openSpot(id), 450);
}
setTimeout(() => {
  if (!$("#splash").classList.contains("done")) skipSplash();
}, 3200);
