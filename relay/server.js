/* Relevo de precios Bridge (Kynex) → alumnos de EAG Charts.
   - Mantiene UNA sola conexión con Kynex (con el token en la cabecera, como pide su manual) y reparte los ticks a todos.
   - El token vive solo en la variable KYNEX_TOKEN de este servidor (Railway). Los navegadores nunca lo ven.
   - Los alumnos se conectan con su sesión de EAG (token de Supabase) y piden los mercados que están viendo.
   - Cuidados para que Kynex no bloquee (manual, "Límites de uso"):
     · Siempre con filtro de símbolos (sin filtro Kynex manda TODO el mercado).
     · Cambios de suscripción con "set", como mucho 1 cada 1,5 s (límite: 30 cada 10 s), sin pings propios.
     · Reconexión 1, 2, 4… hasta 30 s con azar. Si Kynex responde 401/403, token_revoked o banned: se DETIENE y no insiste.
     · Solo GET a /api/symbols (catálogo), una vez cada 30 min. */
const http = require("http");
const { WebSocketServer, WebSocket } = require("ws");

const PORT = +process.env.PORT || 8080;
const TOKEN = String(process.env.KYNEX_TOKEN || "").trim();
const KX_HOST = process.env.KYNEX_HOST_TEST || "https://wsticks.kynex.trade:45896";   /* *_TEST solo para pruebas locales */
const KX_WS = process.env.KYNEX_WS_TEST || "wss://wsticks.kynex.trade:45896/ws";
const ORIGINS = String(process.env.ALLOWED_ORIGINS || "https://charts.elartegrafico.com,https://elartegrafico.com,https://www.elartegrafico.com,https://academia.elartegrafico.com").split(",").map(s => s.trim()).filter(Boolean);
const SB_URL = process.env.SUPABASE_URL || "https://animmecpzvhvnwzjljxg.supabase.co";
const SB_ANON = process.env.SUPABASE_ANON_KEY || "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFuaW1tZWNwenZodm53empsanhnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQxOTI0OTQsImV4cCI6MjEwOTc2ODQ5NH0.yHoJUR4e_eN29TRcKFclNyUgR2g0Glk_IARbJ8438Nc";
const REQUIRE_AUTH = process.env.REQUIRE_AUTH !== "0";
const MAX_SYMS_CLIENT = 40, MAX_CONN_IP = 12, MAX_CLIENTS = 3000;
/* Boom y Crash ya vienen de Deriv: no se piden a Kynex */
const EXCL = (() => { try { return new RegExp(process.env.KYNEX_EXCLUDE || "^(boom|crash)(?![a-z])", "i"); } catch (e) { return /^(boom|crash)(?![a-z])/i; } })();
const TOKEN_OK = /^wsq_[A-Za-z0-9_-]{43}$/.test(TOKEN);
const log = (...a) => console.log(new Date().toISOString(), ...a);

/* ---------- catálogo (para no pedir nombres que no existen) ---------- */
let catalog = null, catalogAt = 0, catalogBusy = false;
async function loadCatalog() {
  if (!TOKEN_OK || up.stopped || catalogBusy || (catalog && Date.now() - catalogAt < 30 * 60e3)) return;
  catalogBusy = true;
  try {
    const r = await fetch(KX_HOST + "/api/symbols", { method: "GET", headers: { Authorization: "Bearer " + TOKEN } });
    if (r.status === 401 || r.status === 403) { stopUp(`Kynex respondió ${r.status} al catálogo`); return; }
    if (r.ok) { const j = await r.json(); catalog = new Map((j.symbols || []).filter(s => !EXCL.test(String(s.symbol || "")) && !EXCL.test(String(s.description || ""))).map(s => [String(s.symbol).toLowerCase(), s.symbol])); catalogAt = Date.now(); log("catálogo:", catalog.size, "símbolos"); }
  } catch (e) { log("catálogo falló:", e.message); } finally { catalogBusy = false; }
}
const realName = s => { s = String(s || "").trim(); if (!s || s.length > 64 || EXCL.test(s)) return null; if (catalog) return catalog.get(s.toLowerCase()) || null; return /^[\w .#+\-\/]{1,64}$/.test(s) ? s : null; };

/* ---------- conexión única con Kynex ---------- */
const up = { ws: null, stopped: false, why: "", retry: 0, openAt: 0, sent: new Set(), lastSend: 0, t: null, idle: null, lastMsg: 0, feed: null };
const WANT = new Map();   /* símbolo → nº de alumnos que lo ven */
const LAST = new Map();   /* símbolo → último mensaje de tick (texto) */
function stopUp(why) { up.stopped = true; up.why = why; log("DETENIDO:", why); try { up.ws && up.ws.terminate(); } catch (e) {} up.ws = null; broadcastAll(JSON.stringify({ type: "status", feed: false, relay: "detenido" })); }
function wanted() { return [...WANT.keys()].slice(0, 2000); }
function upSchedule() { clearTimeout(up.t); up.t = setTimeout(upFlush, Math.max(200, 1500 - (Date.now() - up.lastSend))); }
function upFlush() {
  if (up.stopped || !TOKEN_OK) return;
  const w = wanted();
  if (!w.length) { clearTimeout(up.idle); up.idle = setTimeout(() => { if (!WANT.size && up.ws) { log("sin alumnos: cierro Kynex"); try { up.ws.close(1000); } catch (e) {} } }, 120e3); return; }
  if (!up.ws) { upConnect(); return; }
  if (up.ws.readyState !== WebSocket.OPEN) return;
  const same = w.length === up.sent.size && w.every(s => up.sent.has(s)); if (same) return;
  up.ws.send(JSON.stringify({ op: "set", symbols: w })); up.lastSend = Date.now(); up.sent = new Set(w);
}
function upConnect() {
  if (up.stopped || !TOKEN_OK || up.ws) return;
  const w = wanted(); if (!w.length) return;   /* nunca sin filtro */
  const url = KX_WS + "?symbols=" + encodeURIComponent(w.join(","));
  log("conectando a Kynex con", w.length, "símbolos");
  const ws = new WebSocket(url, { headers: { Authorization: "Bearer " + TOKEN }, handshakeTimeout: 15000 });
  up.ws = ws; up.openAt = Date.now(); up.sent = new Set(w); up.lastSend = Date.now();
  ws.on("unexpected-response", (req, res) => { const c = res.statusCode; log("Kynex rechazó la conexión:", c);
    if (c === 401 || c === 403) stopUp(`Kynex respondió ${c} (token inválido o IP bloqueada). Revisa KYNEX_TOKEN y reinicia el servicio.`);
    try { ws.terminate(); } catch (e) {} });
  ws.on("open", () => { up.retry = 0; up.lastMsg = Date.now(); log("Kynex conectado"); });
  ws.on("message", (buf, bin) => { if (bin) return; up.lastMsg = Date.now(); const s = buf.toString(); let m; try { m = JSON.parse(s); } catch (e) { return; }
    if (m.type === "tick") { if (m.s) { LAST.set(m.s, s); fanout(m.s, s); } }
    else if (m.type === "snapshot") { (m.ticks || []).forEach(t => { if (!t.s) return; const one = JSON.stringify(Object.assign({ type: "tick" }, t)); LAST.set(t.s, one); fanout(t.s, one); }); }
    else if (m.type === "hello" || m.type === "status") { up.feed = m.feed; broadcastAll(JSON.stringify({ type: "status", feed: !!m.feed })); }
    else if (m.type === "catalog_changed") { catalogAt = 0; loadCatalog(); }
    else if (m.type === "error") { log("Kynex error:", m.error, m.message || "");
      if (m.error === "token_revoked" || m.error === "banned") stopUp("Kynex: " + m.error);
      if (m.error === "rate_limited") up.lastSend = Date.now() + 10000; }
  });
  ws.on("close", code => { if (up.ws !== ws) return; up.ws = null; up.sent = new Set(); log("Kynex cerró:", code);
    if (up.stopped) return;
    /* cerrado nada más abrir y sin "open": puede ser rechazo; se espera más para no sumar puntos */
    const fast = Date.now() - up.openAt < 3000;
    if (!WANT.size) return;
    const wait = Math.min(30000, 1000 * 2 ** up.retry++) * (0.8 + Math.random() * 0.4) + (fast ? 10000 : 0);
    log("reconexión en", Math.round(wait / 1000), "s"); setTimeout(() => { if (!up.ws && !up.stopped) upConnect(); }, wait); });
  ws.on("error", e => log("Kynex ws error:", e.message));
}
/* si Kynex deja de mandar nada por 2 min con la conexión "abierta", se reabre */
setInterval(() => { if (up.ws && up.ws.readyState === WebSocket.OPEN && Date.now() - up.lastMsg > 120e3) { log("sin datos de Kynex: reabro"); try { up.ws.terminate(); } catch (e) {} } }, 30e3);

/* ---------- alumnos ---------- */
const CLIENTS = new Set(), BYSYM = new Map(), IPS = new Map(), AUTHC = new Map();
function fanout(sym, msg) { const S = BYSYM.get(sym); if (!S) return; S.forEach(c => { if (c.ws.readyState === WebSocket.OPEN && c.ws.bufferedAmount < 2e6) c.ws.send(msg); }); }
function broadcastAll(msg) { CLIENTS.forEach(c => { try { c.ws.readyState === WebSocket.OPEN && c.ws.send(msg); } catch (e) {} }); }
function setSyms(c, list) {
  const next = new Set((Array.isArray(list) ? list : []).map(realName).filter(Boolean).slice(0, MAX_SYMS_CLIENT));
  c.syms.forEach(s => { if (!next.has(s)) { const S = BYSYM.get(s); S && S.delete(c); if (S && !S.size) BYSYM.delete(s); const n = (WANT.get(s) || 1) - 1; n > 0 ? WANT.set(s, n) : WANT.delete(s); } });
  next.forEach(s => { if (!c.syms.has(s)) { let S = BYSYM.get(s); if (!S) BYSYM.set(s, S = new Set()); S.add(c); WANT.set(s, (WANT.get(s) || 0) + 1); const l = LAST.get(s); if (l) c.ws.send(l); } });
  c.syms = next; upSchedule();
  c.ws.send(JSON.stringify({ type: "subscription", symbols: [...next], feed: up.stopped ? false : up.feed !== false }));
}
async function authOk(jwt) {
  if (!REQUIRE_AUTH) return true; if (!jwt || jwt.length > 4000) return false;
  const k = jwt.slice(-40), h = AUTHC.get(k); if (h && Date.now() - h.t < 10 * 60e3) return h.ok;
  let ok = false; try { const r = await fetch(SB_URL + "/auth/v1/user", { headers: { apikey: SB_ANON, Authorization: "Bearer " + jwt } }); ok = r.ok; } catch (e) { ok = false; }
  AUTHC.set(k, { ok, t: Date.now() }); if (AUTHC.size > 5000) AUTHC.delete(AUTHC.keys().next().value); return ok;
}

const server = http.createServer((req, res) => {
  if (req.url === "/" || req.url.startsWith("/health")) {
    res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store", "access-control-allow-origin": "*" });
    return res.end(JSON.stringify({ ok: !up.stopped && TOKEN_OK, token: TOKEN_OK, kynex: up.ws && up.ws.readyState === WebSocket.OPEN ? "conectado" : up.stopped ? "detenido" : "en espera", why: up.why || undefined, feed: up.feed, alumnos: CLIENTS.size, mercados: WANT.size }));
  }
  res.writeHead(404); res.end();
});
const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });
server.on("upgrade", async (req, sock, head) => {
  try {
    const u = new URL(req.url, "http://x"); const origin = req.headers.origin || "";
    const okOrigin = !origin || ORIGINS.includes(origin) || /^http:\/\/localhost(:\d+)?$/.test(origin);
    const ip = String(req.headers["x-forwarded-for"] || req.socket.remoteAddress || "").split(",")[0].trim();
    if (u.pathname !== "/ws" || !okOrigin || CLIENTS.size >= MAX_CLIENTS || (IPS.get(ip) || 0) >= MAX_CONN_IP) { sock.write("HTTP/1.1 403 Forbidden\r\n\r\n"); return sock.destroy(); }
    if (!(await authOk(u.searchParams.get("jwt")))) { sock.write("HTTP/1.1 401 Unauthorized\r\n\r\n"); return sock.destroy(); }
    wss.handleUpgrade(req, sock, head, ws => {
      const c = { ws, ip, syms: new Set(), alive: true, msgs: [] }; CLIENTS.add(c); IPS.set(ip, (IPS.get(ip) || 0) + 1);
      ws.send(JSON.stringify({ type: "hello", relay: true, feed: up.stopped ? false : up.feed !== false }));
      setSyms(c, String(u.searchParams.get("symbols") || "").split(",").filter(Boolean));
      ws.on("pong", () => { c.alive = true; });
      ws.on("message", (buf, bin) => { if (bin) return ws.close(1003);
        const now = Date.now(); c.msgs = c.msgs.filter(t => now - t < 10000); c.msgs.push(now); if (c.msgs.length > 40) return ws.close(1008, "demasiados mensajes");
        let m; try { m = JSON.parse(buf.toString()); } catch (e) { return; }
        if (m.op === "set") setSyms(c, m.symbols);
        else if (m.op === "subscribe") setSyms(c, [...c.syms, ...(m.symbols || [])]);
        else if (m.op === "unsubscribe") setSyms(c, [...c.syms].filter(s => !(m.symbols || []).includes(s)));
        else if (m.op === "ping") ws.send(JSON.stringify({ type: "pong", t: Math.floor(now / 1000) })); });
      ws.on("close", () => { setSyms(c, []); CLIENTS.delete(c); const n = (IPS.get(ip) || 1) - 1; n > 0 ? IPS.set(ip, n) : IPS.delete(ip); });
      ws.on("error", () => {});
    });
  } catch (e) { try { sock.destroy(); } catch (x) {} }
});
setInterval(() => CLIENTS.forEach(c => { if (!c.alive) { try { c.ws.terminate(); } catch (e) {} return; } c.alive = false; try { c.ws.ping(); } catch (e) {} }), 30e3);

server.listen(PORT, () => {
  log(`relevo Bridge en :${PORT} · token ${TOKEN_OK ? "OK" : "FALTA o inválido (no se conectará a Kynex)"}`);
  loadCatalog(); setInterval(loadCatalog, 30 * 60e3);
});
