/* El Arte Gráfico → Spyke: pantalla completa en EAG Charts.
   Tapa los charts (no se puede cerrar) y explica por qué nos mudamos, con el botón para ir a Spyke.
   Para quitarla: borra la línea <script src="/js/mudanza.js"> de index.html y charts.html. */
(function () {
  var DEST = "https://spykesocial.com/charts/?utm_source=elartegrafico&utm_medium=mudanza";
  var SALTAR = false;                                  /* false = no se puede cerrar (toda la web queda tapada) */
  try { if (SALTAR && sessionStorage.getItem("eag_mudanza_skip") === "1") return; } catch (e) {}

  var css = `
  #eagmv{position:fixed;inset:0;z-index:2147483646;overflow:auto;-webkit-overflow-scrolling:touch;color:#F4F2FB;
    font-family:"Geist","Inter",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;-webkit-font-smoothing:antialiased;
    background:radial-gradient(120% 80% at 10% 0%,#2E2170 0%,#0E0B1A 55%) fixed,#0E0B1A;animation:eagmvIn .5s ease-out}
  @keyframes eagmvIn{from{opacity:0}}
  #eagmv *{box-sizing:border-box}
  #eagmv h1,#eagmv h2,#eagmv p,#eagmv ol{color:inherit}
  #eagmv .w{max-width:980px;margin:0 auto;padding:clamp(28px,6vw,64px) clamp(18px,5vw,40px) 48px;min-height:100%;display:flex;flex-direction:column;justify-content:center}
  #eagmv .top{display:flex;align-items:center;gap:14px;margin-bottom:clamp(22px,4vw,36px);flex-wrap:wrap}
  #eagmv .from{font-weight:700;color:#B3ACCB;font-size:15px}
  #eagmv .arr{width:44px;height:2px;background:linear-gradient(90deg,#B3ACCB,#7C5CFF);position:relative}
  #eagmv .arr:after{content:"";position:absolute;right:-1px;top:-4px;border:5px solid transparent;border-left:7px solid #7C5CFF}
  #eagmv .to{display:flex;align-items:center;gap:10px;font-weight:900;font-size:22px;letter-spacing:-.01em}
  #eagmv .lg{width:42px;height:42px;border-radius:12px;background:#7C5CFF;display:grid;place-items:center;box-shadow:0 0 30px rgba(124,92,255,.7)}
  #eagmv .lg svg{width:26px;height:26px}
  #eagmv h1{margin:0;font-size:clamp(42px,8.6vw,92px);line-height:.98;font-weight:900;letter-spacing:-.035em}
  #eagmv h1 span{color:#FFB020}
  #eagmv .lead{margin:18px 0 0;max-width:640px;font-size:clamp(17px,2.2vw,21px);line-height:1.45;color:#D6D2E8}
  #eagmv .cta{display:flex;align-items:center;gap:16px;margin:28px 0 8px;flex-wrap:wrap}
  #eagmv .go{display:inline-flex;align-items:center;gap:12px;padding:18px 30px;border-radius:999px;background:#7C5CFF;color:#fff;font-weight:800;font-size:19px;
    text-decoration:none;box-shadow:0 10px 40px rgba(124,92,255,.55);transition:transform .15s,box-shadow .15s}
  #eagmv .go:hover{transform:translateY(-2px);box-shadow:0 14px 50px rgba(124,92,255,.75)}
  #eagmv .go svg{width:22px;height:22px}
  #eagmv .url{font-weight:700;color:#FFB020;font-size:17px}
  #eagmv h2{margin:clamp(34px,5vw,52px) 0 16px;font-size:clamp(22px,3vw,28px);letter-spacing:-.01em}
  #eagmv .why{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:14px}
  #eagmv .why div{padding:20px;border-radius:20px;background:rgba(255,255,255,.04);border:1px solid #2A2442}
  #eagmv .why b{display:block;font-size:17px;margin:10px 0 6px}
  #eagmv .why p{margin:0;color:#B3ACCB;font-size:15px;line-height:1.45}
  #eagmv .why i{font-style:normal;font-size:26px}
  #eagmv ol{margin:0;padding:0;list-style:none;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr));gap:14px}
  #eagmv ol li{display:flex;gap:14px;align-items:flex-start;font-size:16px;line-height:1.4;color:#D6D2E8}
  #eagmv ol li span{flex:none;width:34px;height:34px;border-radius:50%;display:grid;place-items:center;background:rgba(124,92,255,.2);color:#A996FF;font-weight:800}
  #eagmv ol li b{color:#F4F2FB}
  #eagmv .note{margin:26px 0 0;padding:14px 18px;border-radius:14px;background:rgba(255,176,32,.1);border:1px solid rgba(255,176,32,.35);color:#FFD891;font-size:15px;line-height:1.45}
  #eagmv .skip{margin:26px auto 0;background:none;border:0;color:#7A7396;font:inherit;font-size:14px;text-decoration:underline;cursor:pointer}
  #eagmv .skip:hover{color:#B3ACCB}
  #eagmv a:focus-visible,#eagmv button:focus-visible{outline:2px solid #A996FF;outline-offset:3px}
  html.eagmv-on,html.eagmv-on body{overflow:hidden!important}
  @media (prefers-reduced-motion:reduce){#eagmv{animation:none}}`;

  var logo = '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 13h3.5l2.5-7 4 13 3-9 1.5 3H21"/></svg>';
  var html = `<div class="w" role="dialog" aria-modal="true" aria-labelledby="eagmv-t">
    <div class="top"><span class="from">El Arte Gráfico</span><span class="arr" aria-hidden="true"></span><span class="to"><span class="lg">${logo}</span>Spyke</span></div>
    <h1 id="eagmv-t">EAG Charts ahora es<br><span>Spyke Charts</span></h1>
    <p class="lead">Estos charts ya no se usan aquí: nos mudamos a Spyke, la red social de los índices sintéticos. El Arte Gráfico es embajador oficial de Spyke. Allá tienes los mismos charts, ahora gratis, y puedes operar directo desde el gráfico con Deriv y MT5.</p>
    <div class="cta"><a class="go" href="${DEST}">Ir a Spyke Charts <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg></a><span class="url">spykesocial.com/charts</span></div>

    <h2>¿Por qué nos mudamos?</h2>
    <div class="why">
      <div><i>📈</i><b>Los mismos charts, mejores</b><p>Spyke Charts es el motor de EAG Charts. Tus dibujos, zonas y alertas se guardan en tu cuenta y los ves igual en el celular y en el PC.</p></div>
      <div><i>📡</i><b>Señales con aviso al celular</b><p>Canales de señales, chat y anuncios. Te llega la notificación aunque tengas la app cerrada.</p></div>
      <div><i>💹</i><b>Opera desde el gráfico</b><p>Compra y vende con Deriv o con tu MT5 sin salir de los charts.</p></div>
      <div><i>📲</i><b>Es una app</b><p>Instálala en tu celular desde el navegador. Más rápida y siempre a la mano.</p></div>
    </div>

    <h2>Cómo pasarte en 1 minuto</h2>
    <ol>
      <li><span>1</span><div>Entra a <b>spykesocial.com</b></div></li>
      <li><span>2</span><div>Crea tu cuenta <b>gratis</b>, con Google en un clic</div></li>
      <li><span>3</span><div>Abre <b>Spyke Charts</b> y únete a la comunidad <b>El Arte Gráfico</b></div></li>
    </ol>
    <p class="note">Spyke es una plataforma nueva: tu cuenta de El Arte Gráfico no pasa sola. Crea una cuenta en Spyke (puede ser con el mismo correo) y vuelve a marcar tus zonas allá.</p>
    ${SALTAR ? '<button class="skip" type="button" data-skip>Seguir en El Arte Gráfico por ahora</button>' : ""}
  </div>`;

  function show() {
    if (document.getElementById("eagmv-host")) return;
    /* va en un "shadow DOM": los estilos de la web no la afectan y los suyos no tocan la web */
    var host = document.createElement("div"); host.id = "eagmv-host";
    host.style.cssText = "position:fixed;inset:0;z-index:2147483646;display:block";
    var root = host.attachShadow ? host.attachShadow({ mode: "open" }) : host;
    root.innerHTML = "<style>" + css.replace(/html\.eagmv-on[^}]*\}/, "") + "</style>" + '<div id="eagmv">' + html + "</div>";
    document.body.appendChild(host);
    var lock = document.createElement("style"); lock.id = "eagmv-lock"; lock.textContent = "html,body{overflow:hidden!important}"; document.head.appendChild(lock);
    var sk = root.querySelector("[data-skip]");
    if (sk) sk.onclick = function () { try { sessionStorage.setItem("eag_mudanza_skip", "1"); } catch (e) {} host.remove(); lock.remove(); };
  }
  if (document.body) show(); else document.addEventListener("DOMContentLoaded", show);
})();
