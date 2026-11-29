/* Protege el código de EAG Charts al publicar: lo ofusca y lo bloquea al dominio de El Arte Gráfico.
   Si algo falla, NO detiene la publicación (deja el archivo como estaba). */
const fs = require("fs");
/* versión en cada publicación: el navegador siempre baja juntos los archivos nuevos (así no se mezclan versiones viejas y nuevas) */
try {
  const V = (process.env.VERCEL_GIT_COMMIT_SHA || String(Date.now())).slice(0, 10);
  for (const h of ["public/charts.html"]) {
    let t = fs.readFileSync(h, "utf8");
    t = t.replace(/(<script\s+src="(?:\/)?js\/[^"?]+\.js)(\?v=[^"]*)?"/g, `$1?v=${V}"`).replace(/(<link[^>]+href="\/css\/[^"?]+\.css)(\?v=[^"]*)?"/g, `$1?v=${V}"`);
    fs.writeFileSync(h, t);
    console.log("[protect] versión", V, "en", h);
  }
} catch (e) { console.warn("[protect] sin versión:", e.message); }
let JO;
try { JO = require("javascript-obfuscator"); } catch (e) { console.warn("[protect] javascript-obfuscator no disponible:", e.message); process.exit(0); }
const files = ["public/js/charts-app.js", "public/js/eag-widget.js", "public/js/eag-pro.js", "public/js/eag-pro-core.js", "public/js/eag-trade.js", "public/js/eag-ctrader.js", "public/js/eag-clase.js", "public/js/eag-spikes.js"];
const opts = {
  compact: true, simplify: true,
  identifierNamesGenerator: "hexadecimal", renameGlobals: false,
  stringArray: true, stringArrayEncoding: ["base64"], stringArrayThreshold: 0.8, rotateStringArray: true, shuffleStringArray: true,
  controlFlowFlattening: false, deadCodeInjection: false, selfDefending: false, debugProtection: false,
  domainLock: [".elartegrafico.com"], domainLockRedirectUrl: "https://elartegrafico.com",
  unicodeEscapeSequence: false, sourceMap: false
};
for (const f of files) {
  try {
    const src = fs.readFileSync(f, "utf8");
    const out = JO.obfuscate(src, opts).getObfuscatedCode();
    fs.writeFileSync(f, "/* © El Arte Gráfico. Todos los derechos reservados. Prohibida su copia. */\n" + out);
    console.log(`[protect] ${f}: ${src.length} → ${out.length} bytes`);
  } catch (e) { console.warn(`[protect] ${f} sin cambios:`, e.message); }
}
