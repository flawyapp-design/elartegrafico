/* Puente de precios Kynex (índices de Bridge) para EAG Charts.
   - El token vive SOLO en la variable de entorno KYNEX_TOKEN de Vercel. Nunca se escribe en el código.
   - Cuidados para que Kynex no bloquee la IP (ver su manual, "Límites de uso"):
     · Solo GET y solo a rutas que existen (/api/symbols, /api/history/bars).
     · El token se revisa antes de usarlo (wsq_ + 43 caracteres). Si Kynex responde 401, NO se reintenta: queda en pausa 30 min.
     · Catálogo e histórico se guardan en la caché de Vercel (CDN): muchas personas pidiendo lo mismo = una sola petición a Kynex.
     · Máximo 2 peticiones de histórico a la vez desde esta función y respeto de 429/503.
   - Kynex solo da velas de 1 minuto: aquí se juntan en la temporalidad pedida, así la respuesta es pequeña.
   - Para los ticks en vivo del navegador, solo un administrador recibe el token (r=ws); el resto de usuarios necesitará un relevo propio. */
const ORIGINS = ["https://charts.elartegrafico.com", "https://elartegrafico.com", "https://www.elartegrafico.com", "https://academia.elartegrafico.com"];
const SB_URL = "https://animmecpzvhvnwzjljxg.supabase.co";
const SB_ANON = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFuaW1tZWNwenZodm53empsanhnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQxOTI0OTQsImV4cCI6MjEwOTc2ODQ5NH0.yHoJUR4e_eN29TRcKFclNyUgR2g0Glk_IARbJ8438Nc";
const BASE = "https://wsticks.kynex.trade:45896";
const TOKEN_RX = /^wsq_[A-Za-z0-9_-]{43}$/;
const tok = () => String(process.env.KYNEX_TOKEN || "").trim();
/* histórico para todos (con caché): con KYNEX_PUBLIC=1, o automáticamente si ya hay relevo (KYNEX_RELAY_URL). KYNEX_PUBLIC=0 lo cierra */
const PUBLIC = process.env.KYNEX_PUBLIC === "1" || (process.env.KYNEX_PUBLIC !== "0" && /^wss:\/\//.test(process.env.KYNEX_RELAY_URL || ""));
/* Boom y Crash ya llegan de Deriv: no se piden a Kynex (menos consultas). Se puede cambiar con KYNEX_EXCLUDE (expresión regular) */
const EXCL = (() => { try { return new RegExp(process.env.KYNEX_EXCLUDE || "^(boom|crash)(?![a-z])", "i"); } catch (e) { return /^(boom|crash)(?![a-z])/i; } })();
/* categorías repetidas de Deriv (Boom/Crash = "C & B Indices", Volatility = "V Indices"). Cambiable con KYNEX_EXCLUDE_CAT */
const EXCL_CAT = (() => { try { return new RegExp(process.env.KYNEX_EXCLUDE_CAT || "\\\\(C & B Indices|V Indices)$", "i"); } catch (e) { return /\\(C & B Indices|V Indices)$/i; } })();
const allowed = s => !EXCL.test(String(s.symbol || "")) && !EXCL.test(String(s.description || "")) && !EXCL_CAT.test(String(s.category || "")); /* histórico para todos (con caché). Por defecto solo administradores */

let pausedUntil = 0, pauseWhy = "";            /* tras un 401/403 no se vuelve a tocar Kynex en un rato */
let inflight = 0;                               /* el histórico admite 2 en paralelo en todo su servicio */
let catalog = null, catalogAt = 0;

async function isAdmin(token) {
  if (!token) return false;
  try {
    const h = { apikey: process.env.SUPABASE_ANON_KEY || SB_ANON, Authorization: "Bearer " + token };
    const u = await fetch(SB_URL + "/auth/v1/user", { headers: h }); if (!u.ok) return false; const user = await u.json();
    const r = await fetch(`${SB_URL}/rest/v1/profiles?id=eq.${encodeURIComponent(user.id)}&select=role`, { headers: h });
    const p = r.ok ? await r.json() : []; return !!(p[0] && p[0].role === "admin");
  } catch (e) { return false; }
}

async function kx(path) {
  const t = tok();
  if (!TOKEN_RX.test(t)) return { status: 503, j: { error: "sin_token", message: "Falta KYNEX_TOKEN en Vercel o tiene un formato inválido." } };
  if (Date.now() < pausedUntil) return { status: 503, j: { error: "pausado", message: pauseWhy } };
  const r = await fetch(BASE + path, { method: "GET", headers: { Authorization: "Bearer " + t, Accept: "application/json" } });
  let j = null; try { j = await r.json(); } catch (e) { j = { error: "bad_json" }; }
  if (r.status === 401) { pausedUntil = Date.now() + 30 * 60e3; pauseWhy = "Kynex rechazó el token (401). Revisa KYNEX_TOKEN; no se reintenta por 30 min para no bloquear la IP."; }
  if (r.status === 403) { pausedUntil = Date.now() + 60 * 60e3; pauseWhy = "Kynex bloqueó temporalmente la IP (403). Pausado 1 hora."; }
  if (r.status === 429) { pausedUntil = Date.now() + 60e3; pauseWhy = "Límite de Kynex alcanzado; se reintenta en 1 minuto."; }
  return { status: r.status, j };
}

async function symbols() {
  if (catalog && Date.now() - catalogAt < 30 * 60e3) return { status: 200, j: catalog };
  const r = await kx("/api/symbols");
  if (r.status === 200 && r.j && Array.isArray(r.j.symbols)) { catalog = r.j; catalogAt = Date.now(); }
  return r;
}

/* memoria de velas de 1 minuto por símbolo (mientras esta función siga "despierta"): se pide a Kynex una vez y luego
   solo los minutos nuevos. Así abrir un mercado con Multi-TF (6 temporalidades) es 1 pedido y no 6. */
const M1 = new Map();   /* símbolo → {from, bars:[[t,o,h,l,c]...], at} */
const LOCK = new Map(); /* símbolo → promesa en curso (no se piden dos veces lo mismo a la vez) */
async function fetchM1(sym, from, to) {
  if (inflight >= 2) { const e = new Error("busy"); e.status = 503; throw e; }
  inflight++; let x;
  try { x = await kx(`/api/history/bars?symbol=${encodeURIComponent(sym)}&from=${from}&to=${to}`); } finally { inflight--; }
  if (x.status !== 200) { const e = new Error((x.j && x.j.message) || x.j.error); e.status = x.status; e.j = x.j; throw e; }
  return (x.j.bars || []).map(b => [b[0], +b[1], +b[2], +b[3], +b[4]]);
}
function merge(A, B) { const m = new Map(); A.forEach(b => m.set(b[0], b)); B.forEach(b => m.set(b[0], b)); return [...m.values()].sort((a, b) => a[0] - b[0]); }
async function m1Range(sym, from, to) {
  while (LOCK.has(sym)) { try { await LOCK.get(sym); } catch (e) {} }
  const job = (async () => {
    const now = Math.floor(Date.now() / 1000); let c = M1.get(sym);
    if (!c) { const f0 = Math.min(from, now - 21 * 86400); c = { from: f0, bars: await fetchM1(sym, f0, now), at: Date.now() }; }
    else {
      if (from < c.from) { const older = await fetchM1(sym, from, c.from); c.bars = merge(older, c.bars); c.from = from; }
      /* minutos nuevos: cada 15 s como mucho */
      if (to >= now - 120 && Date.now() - c.at > 15000) { const lt = c.bars.length ? c.bars[c.bars.length - 1][0] : c.from; c.bars = merge(c.bars, await fetchM1(sym, Math.max(c.from, lt - 120), now)); c.at = Date.now(); }
    }
    /* tope: 60 días por símbolo y 6 símbolos en memoria */
    const cut = now - 60 * 86400; if (c.from < cut) { c.bars = c.bars.filter(b => b[0] >= cut); c.from = cut; }
    M1.delete(sym); M1.set(sym, c); while (M1.size > 6) M1.delete(M1.keys().next().value);
    return c;
  })();
  LOCK.set(sym, job);
  try { const c = await job; return c.bars.filter(b => b[0] >= from && b[0] <= to); } finally { LOCK.delete(sym); }
}

/* velas de 1 minuto → temporalidad g (segundos), alineadas en UTC como Deriv */
function aggr(bars, g) {
  const out = []; let cur = null;
  for (const b of bars) { const t = b[0], o = +b[1], h = +b[2], l = +b[3], c = +b[4]; if (!(t > 0) || !isFinite(o) || !isFinite(c)) continue;
    const k = Math.floor(t / g) * g;
    if (!cur || cur[0] !== k) { cur = [k, o, h, l, c]; out.push(cur); } else { if (h > cur[2]) cur[2] = h; if (l < cur[3]) cur[3] = l; cur[4] = c; } }
  return out;
}

module.exports = async (req, res) => {
  const origin = req.headers.origin || "";
  if (ORIGINS.includes(origin) || /^http:\/\/localhost(:\d+)?$/.test(origin)) { res.setHeader("Access-Control-Allow-Origin", origin); res.setHeader("Vary", "Origin"); }
  res.setHeader("Access-Control-Allow-Headers", "authorization, content-type");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET") return res.status(405).json({ error: "method_not_allowed" });
  const q = req.query || {}, r = String(q.r || "");
  const auth = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");

  try {
    if (r === "status") {
      res.setHeader("Cache-Control", "no-store");
      const relay = /^wss:\/\/[\w.-]+(:\d+)?\/ws$/.test(process.env.KYNEX_RELAY_URL || "") ? process.env.KYNEX_RELAY_URL : null;
      return res.json({ ok: true, token: TOKEN_RX.test(tok()), public: PUBLIC, relay, paused: Date.now() < pausedUntil ? pauseWhy : null });
    }

    /* quién puede usarlo: administradores (y todos si KYNEX_PUBLIC=1) */
    const admin = await isAdmin(auth);
    if (!admin && !PUBLIC) return res.status(403).json({ error: "solo_admin", message: "Bridge está en pruebas: por ahora solo para administradores." });

    if (r === "symbols") {
      const x = await symbols(); if (x.status !== 200) return res.status(x.status === 401 ? 503 : x.status).json(x.j);
      res.setHeader("Cache-Control", PUBLIC ? "public, s-maxage=1800, stale-while-revalidate=3600" : "private, max-age=600");
      return res.json({ symbols: (x.j.symbols || []).filter(allowed).map(s => ({ symbol: s.symbol, category: s.category, digits: s.digits, description: s.description })) });
    }

    if (r === "bars") {
      const sym = String(q.symbol || "").trim(); const g = Math.round(+q.g || 60);
      if (!sym || sym.length > 64 || !(g >= 60 && g <= 7 * 86400 && g % 60 === 0)) return res.status(400).json({ error: "bad_request" });
      /* solo símbolos que existen en el catálogo (nada de pedidos a ciegas) */
      const c = await symbols(); if (c.status !== 200) return res.status(c.status === 401 ? 503 : c.status).json(c.j);
      const real = (c.j.symbols || []).find(s => String(s.symbol).toLowerCase() === sym.toLowerCase()); if (!real || !allowed(real)) return res.status(404).json({ error: "unknown_symbol" });
      const now = Math.floor(Date.now() / 1000), oldest = now - 183 * 86400;
      let to = Math.min(now, Math.floor(+q.to || now)), from = Math.floor(+q.from || (to - 300 * g));
      from = Math.max(from, oldest, to - 60 * 86400); /* máximo 60 días de velas de 1 minuto por pedido */
      if (!(to > from)) return res.status(400).json({ error: "bad_request" });
      let bars;
      try { bars = await m1Range(real.symbol, from, to); }
      catch (e) { return res.status(e.status === 401 ? 503 : (e.status || 502)).json(e.j || { error: "busy", message: "Histórico ocupado, intenta en un momento." }); }
      const live = to >= now - 120;
      res.setHeader("Cache-Control", (PUBLIC ? "public, " : "private, ") + (live ? "s-maxage=20, max-age=10, stale-while-revalidate=40" : "s-maxage=86400, max-age=3600"));
      return res.json({ symbol: real.symbol, digits: real.digits, g, candles: aggr(bars, g) });
    }

    if (r === "ws") {
      /* el WebSocket del navegador necesita el token en la URL: solo se le da a un administrador */
      res.setHeader("Cache-Control", "no-store");
      if (!admin) return res.status(403).json({ error: "solo_admin" });
      if (!TOKEN_RX.test(tok())) return res.status(503).json({ error: "sin_token" });
      if (Date.now() < pausedUntil) return res.status(503).json({ error: "pausado", message: pauseWhy });
      return res.json({ url: "wss://wsticks.kynex.trade:45896/ws", token: tok() });
    }

    return res.status(404).json({ error: "not_found" });
  } catch (e) {
    return res.status(502).json({ error: "upstream", message: "No se pudo contactar a Kynex." });
  }
};
