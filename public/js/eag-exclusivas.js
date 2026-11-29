/* EAG Charts · Funciones exclusivas
   Un solo lugar con todo lo que hicimos nosotros y que no trae otra plataforma de gráficos.
   Cada tarjeta abre la función directamente. */
(function(){
"use strict";
let X=null,pan=null;
const $=s=>document.querySelector(s);
const tap=id=>{const b=document.getElementById(id);if(b){b.hidden&&b.removeAttribute("hidden");b.click();return true}return false};
const kc=()=>{const P=X&&X.active();return P&&P.kc};
/* [clave, ícono, nombre, qué hace, acción, nuevo, disponible] */
const SECS=()=>[
  ["Para leer el gráfico",[
    ["mir","🪞","Modo espejo","Encierras una zona del pasado y la ves flotando mientras marcas en el presente.",()=>window.__eagMirror&&window.__eagMirror.toggle(),true],
    ["ct","⏱","Término de hora","Marca dónde cerró cada vela y borra lo que ya se tocó. Puede hacerlo solo cada hora.",()=>window.EAGCierre&&window.EAGCierre.open(),true],
    ["eye","👁","Ver solo dibujos","Esconde las velas y deja tus zonas limpias para explicar.",()=>{const k=kc();if(k&&k.hideCandles){k.hideCandles(!k.hideCandles());X.toast(k.hideCandles()?"Velas ocultas: solo tus dibujos.":"Velas visibles otra vez.")}},true],
    ["spk","⚡","Contador de spikes","En el gráfico de ticks de Boom y Crash: ticks desde el último spike y su estadística.",()=>{const k=kc();try{k.setPeriod(X.per("Ticks"));X.toast("⚡ Gráfico de ticks: el contador de spikes sale arriba.")}catch(e){}}],
  ]],
  ["Para enseñar y aprender juntos",[
    ["clb","🔴","Modo Clase","Tus alumnos ven tu gráfico en vivo, marcan cuando les das permiso y tú ves lo que hacen.",()=>tap("clb")],
    ["lzb","🔦","Láser","Un puntero para explicar. En clase todos lo ven moverse.",()=>tap("lzb")],
    ["chb","💬","Comunidad y llamadas","Chat privado y en grupo, compartir tu gráfico y hablar por voz sin salir de aquí.",()=>tap("chb")],
    ["prob","🎓","Estudio","Replay del mercado y práctica guiada para entrenar con velas reales.",()=>tap("prob")],
  ]],
  ["Para operar con disciplina",[
    ["trk","➕","Marcador","Cuenta tus ganadas, perdidas y el total en dólares de la sesión.",()=>{const b=$(".pane.act .wtrk")||$(".wtrk");b&&b.click()}],
    ["jr","📅","Journal y plan de lote","Tu diario de cada día y el lote según el riesgo que elijas.",()=>window.EAGJournal&&window.EAGJournal.toggle(true)],
    ["swap","⏰","Aviso de swap","Te avisa 5 minutos antes del swap para cerrar y no pagarlo.",()=>window.EAGSwap&&window.EAGSwap.open(null)],
    ["pipb","📺","Gráfico flotante","Un mercado en una ventanita encima de todo, aunque cambies de programa.",()=>tap("pipb"),false,()=>!!document.getElementById("pipb")&&!document.getElementById("pipb").hidden],
  ]]
];
function paint(){const phone=matchMedia("(max-width:640px)").matches;
  pan.innerHTML=`<div class="ex-h"><span class="ex-mark">✦</span><div><b>Funciones exclusivas</b><small>Hechas por El Arte Gráfico. No las vas a encontrar en otra plataforma.</small></div><button class="ex-x" title="Cerrar">✕</button></div>
    <div class="ex-b">${SECS().map(([t,items])=>{const it=items.filter(i=>!i[6]||i[6]());return it.length?`<div class="ex-s">${t}</div><div class="ex-g">${it.map(([k,ic,n,d,,nu])=>`<button class="ex-c" data-k="${k}"><span class="ex-i">${ic}</span><span class="ex-tx"><b>${n}${nu?'<em>Nuevo</em>':""}</b><small>${d}</small></span></button>`).join("")}</div>`:""}).join("")}</div>`;
  pan.querySelector(".ex-x").onclick=close;
  const all=SECS().flatMap(s=>s[1]);
  pan.querySelectorAll(".ex-c").forEach(b=>b.onclick=e=>{e.stopPropagation();const f=all.find(i=>i[0]===b.dataset.k);close();try{f&&f[4]()}catch(x){}});
  if(!phone){const r=document.getElementById("exb");if(r){const q=r.getBoundingClientRect();pan.style.top=Math.round(q.bottom+8)+"px";pan.style.left=Math.round(Math.max(8,Math.min(innerWidth-pan.offsetWidth-8,q.left+q.width/2-pan.offsetWidth/2)))+"px"}}}
function open(){if(pan)return close();pan=document.createElement("div");pan.className="ex-pan";pan.setAttribute("role","dialog");pan.setAttribute("aria-label","Funciones exclusivas");
  (X.host()||document.body).appendChild(pan);paint();requestAnimationFrame(()=>pan&&paint());const b=document.getElementById("exb");b&&b.classList.add("on");
  setTimeout(()=>{document.addEventListener("pointerdown",out,true);document.addEventListener("keydown",key)},0)}
function out(e){if(pan&&!pan.contains(e.target)&&!(e.target.closest&&e.target.closest("#exb")))close()}
function key(e){if(e.key==="Escape")close()}
function close(){if(!pan)return;pan.remove();pan=null;document.removeEventListener("pointerdown",out,true);document.removeEventListener("keydown",key);const b=document.getElementById("exb");b&&b.classList.remove("on")}
window.EAGExclusivas={init(ctx){X=ctx;const b=document.getElementById("exb");b&&(b.onclick=e=>{e.stopPropagation();open()})},open,close};
})();
