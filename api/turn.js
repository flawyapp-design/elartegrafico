/* Relevo de voz (TURN de Cloudflare) para las llamadas, el aula y la voz del grupo.
   Cuando la red del alumno no deja conectar la voz directo (datos móviles de algunos operadores, wifi de universidades
   o empresas, VPN, firewall), la voz pasa por este relevo y siempre conecta.
   - Las claves viven SOLO en Vercel: CF_TURN_KEY_ID y CF_TURN_API_TOKEN. Nunca en el código.
   - Solo responde a usuarios con sesión iniciada (para que nadie más gaste el cupo).
   - Devuelve iceServers válidos por 24 h; el navegador los usa en RTCPeerConnection. */
const ORIGINS = ["https://charts.elartegrafico.com", "https://elartegrafico.com", "https://www.elartegrafico.com", "https://academia.elartegrafico.com"];
const SB_URL = "https://animmecpzvhvnwzjljxg.supabase.co";
const SB_ANON = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFuaW1tZWNwenZodm53empsanhnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQxOTI0OTQsImV4cCI6MjEwOTc2ODQ5NH0.yHoJUR4e_eN29TRcKFclNyUgR2g0Glk_IARbJ8438Nc"; /* clave pública (anon) de Supabase, la misma de la web */
const TTL = 86400;
const cache = new Map(); // usuario -> { at, ice }

async function userId(token) {
  if (!token) return null;
  try {
    const r = await fetch(SB_URL + "/auth/v1/user", { headers: { apikey: process.env.SUPABASE_ANON_KEY || SB_ANON, Authorization: "Bearer " + token } });
    if (!r.ok) return null; const u = await r.json(); return u && u.id || null;
  } catch (e) { return null; }
}

module.exports = async (req, res) => {
  const origin = req.headers.origin || "";
  if (ORIGINS.includes(origin) || /^http:\/\/localhost(:\d+)?$/.test(origin)) { res.setHeader("Access-Control-Allow-Origin", origin); res.setHeader("Vary", "Origin"); }
  res.setHeader("Access-Control-Allow-Headers", "authorization, content-type");
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET") return res.status(405).json({ error: "method_not_allowed" });

  const KEY = process.env.CF_TURN_KEY_ID || "", TOKEN = process.env.CF_TURN_API_TOKEN || "";
  if (!/^[A-Za-z0-9_-]{8,}$/.test(KEY) || !TOKEN) return res.status(503).json({ error: "sin_turn", message: "Falta CF_TURN_KEY_ID o CF_TURN_API_TOKEN en Vercel." });

  const uid = await userId(String(req.headers.authorization || "").replace(/^Bearer\s+/i, ""));
  if (!uid) return res.status(401).json({ error: "sin_sesion", message: "Inicia sesión para usar la voz." });

  const c = cache.get(uid);
  if (c && Date.now() - c.at < 6 * 3600e3) return res.json({ iceServers: c.ice, ttl: TTL - Math.round((Date.now() - c.at) / 1000) });

  try {
    const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(KEY)}/credentials/generate-ice-servers`, {
      method: "POST", headers: { Authorization: "Bearer " + TOKEN, "Content-Type": "application/json" }, body: JSON.stringify({ ttl: TTL })
    });
    if (!r.ok) return res.status(502).json({ error: "cloudflare", status: r.status, message: r.status === 401 || r.status === 403 ? "Cloudflare rechazó la llave del relevo: revisa CF_TURN_API_TOKEN." : "Cloudflare no respondió bien." });
    const j = await r.json();
    /* el puerto 53 lo bloquean los navegadores: se quita para no esperar en vano */
    const ice = (Array.isArray(j.iceServers) ? j.iceServers : [j.iceServers]).filter(Boolean).map(s => {
      const urls = (Array.isArray(s.urls) ? s.urls : [s.urls]).filter(u => typeof u === "string" && !/:53(\?|$)/.test(u));
      return Object.assign({}, s, { urls });
    }).filter(s => s.urls.length);
    if (cache.size > 2000) cache.clear();
    cache.set(uid, { at: Date.now(), ice });
    return res.json({ iceServers: ice, ttl: TTL });
  } catch (e) {
    return res.status(502).json({ error: "cloudflare", message: "No se pudo pedir el relevo a Cloudflare." });
  }
};
