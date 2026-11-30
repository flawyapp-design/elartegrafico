# Relevo Bridge (Kynex) para EAG Charts

Una sola conexión a Kynex con el token y reparte los precios en vivo a todos los alumnos (que se conectan con su sesión de EAG).

## Railway
1. New Project → Deploy from GitHub repo → este repositorio.
2. En el servicio: Settings → **Root Directory** = `relay` (Railway usa `npm start`).
3. Variables → `KYNEX_TOKEN` = el token de Kynex (wsq_…).
4. Settings → Networking → **Generate Domain**. Queda algo como `eag-bridge.up.railway.app`.
5. Abre `https://TU-DOMINIO/health`: debe decir `"ok":true`.
6. En Vercel (proyecto de la web): `KYNEX_RELAY_URL` = `wss://TU-DOMINIO/ws` y `KYNEX_PUBLIC` = `1`. Redeploy.

Si `/health` dice `"kynex":"detenido"`, Kynex rechazó el token: corrígelo y reinicia el servicio (no reintenta solo, para no bloquear la IP).
