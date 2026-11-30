/* EAG Charts · Funciones exclusivas
   Un solo lugar con todo lo que hicimos nosotros y que no trae otra plataforma de gráficos.
   Cada tarjeta abre la función directamente. */
(function(){
"use strict";
let X=null,pan=null;
const $=s=>document.querySelector(s);
/* los botones de arriba de cada función viven escondidos aquí adentro; se muestran solo los que fijas (📌) */
const tap=id=>{const b=document.getElementById(id);if(!b)return false;const hid=b.classList.contains("ex-hid");if(hid)b.classList.remove("ex-hid");b.hidden&&b.removeAttribute("hidden");b.click();if(hid)requestAnimationFrame(()=>applyPins());return true};
const kc=()=>{const P=X&&X.active();return P&&P.kc};
/* [clave, ícono, nombre, qué hace, acción, nuevo, disponible] */
const SECS=()=>[
  ["Para leer el gráfico",[
    ["mir","🪞","Modo espejo","Encierras una zona del pasado y la ves flotando mientras marcas en el presente.",()=>window.__eagMirror&&window.__eagMirror.toggle(),true,null,"mirb"],
    ["ct","⏱","Término de hora","Marca dónde cerró cada vela y borra lo que ya se tocó. Puede hacerlo solo cada hora.",()=>window.EAGCierre&&window.EAGCierre.open(),true,null,"ctb"],
    ["cmk","🔷","Marcar vela","Eliges una vela (por ejemplo de 1H) y en 5m o 1m ves dónde empieza, dónde termina, su máximo y su mínimo.",()=>{const k=kc();k&&k.markTool&&k.markTool(true)},true],
    ["gap","📐","Aviso de gap","Marca solos los gaps que siguen sin rellenar en 1m y otras temporalidades, y te avisa de los nuevos.",()=>window.EAGGaps&&window.EAGGaps.open(),true],
    ["eye","👁","Ver solo dibujos","Esconde las velas y deja tus zonas limpias para explicar.",()=>{const k=kc();if(k&&k.hideCandles){k.hideCandles(!k.hideCandles());X.toast(k.hideCandles()?"Velas ocultas: solo tus dibujos.":"Velas visibles otra vez.")}},true],
    ["fi","🔵","Inicio de fractal",(()=>{const C=window.EAGCierre&&window.EAGCierre.cfg();const on=!!(C&&C.fi);return(on?"<span class=\"ex-on\">Activo</span> ":"")+"Solo admin. En H1 marca con una bolita azul la primera vela habilitada de cada serie seguida ("+((C&&C.fiMin)||2)+" o más): Boom arriba, Crash abajo. "+(on?"Toca para apagarlo.":"Toca para activarlo.")})(),
      ()=>{const E=window.EAGCierre;if(!E||!E.fiSet)return;const v=E.fiSet(!E.fiOn());X.toast(v?"🔵 Inicio de fractal activo: bolitas azules en H1.":"Inicio de fractal apagado.")},false,()=>!!(X.isAdmin&&X.isAdmin())],
    ["spk","⚡","Contador de spikes","En el gráfico de ticks de Boom y Crash: ticks desde el último spike y su estadística.",()=>{const k=kc();try{k.setPeriod(X.per("Ticks"));X.toast("⚡ Gráfico de ticks: el contador de spikes sale arriba.")}catch(e){}}],
  ]],
  ["Mientras operas",[
    ["golive","🔴","Estoy en vivo","Solo admin. Marca que empezaste un directo y avisa al celular de quienes activaron el aviso (y a Discord). Desde aquí también lo terminas.",()=>window.EAGDirectos&&window.EAGDirectos.adminPanel(),true,()=>!!(X.isAdmin&&X.isAdmin())],
    ["live","🔴","Aviso de mis directos",(()=>{const D=window.EAGDirectos,on=D&&D.alertsOn();return(on?"<span class=\"ex-on\">Activo</span> ":"")+(D&&D.isLive()?"<b style=\"color:#f23645\">Nicolás está en vivo ahora.</b> ":"")+"Te llega una notificación al celular apenas Nicolás empiece un directo. "+(on?"Toca para desactivarlo.":"Toca para activarlo.")})(),
      ()=>window.EAGDirectos&&window.EAGDirectos.toggleAlerts(),true,()=>!(X.isAdmin&&X.isAdmin())],
    ["mm","🎧","Multimedia","Video de YouTube, música y radios sin anuncios en una ventana flotante que mueves, agrandas y minimizas.",()=>window.EAGMultimedia&&window.EAGMultimedia.toggle(),true],
  ]],
  ["Para enseñar y aprender juntos",[
    ["clb","🔴","Modo Clase","Tus alumnos ven tu gráfico en vivo, marcan cuando les das permiso y tú ves lo que hacen.",()=>tap("clb"),false,null,"clb"],
    ["lzb","🔦","Láser","Un puntero para explicar. En clase todos lo ven moverse.",()=>tap("lzb"),false,null,"lzb"],
    ["prob","🎓","Estudio","Replay del mercado y práctica guiada para entrenar con velas reales.",()=>tap("prob")],
  ]],
  ["Para operar con disciplina",[
    ["trk","➕","Marcador","Cuenta tus ganadas, perdidas y el total en dólares de la sesión.",()=>{const b=$(".pane.act .wtrk")||$(".wtrk");b&&b.click()}],
    ["jr","📅","Journal y plan de lote","Tu diario de cada día y el lote según el riesgo que elijas.",()=>window.EAGJournal&&window.EAGJournal.toggle(true)],
    ["swap","⏰","Aviso de swap","Te avisa 5 minutos antes del swap para cerrar y no pagarlo.",()=>window.EAGSwap&&window.EAGSwap.open(null)],
    ["pipb","📺","Gráfico flotante","Un mercado en una ventanita encima de todo, aunque cambies de programa.",()=>tap("pipb"),false,()=>!!document.getElementById("pipb")&&!document.getElementById("pipb").hidden,"pipb"],
  ]]
];
const PIN0=[];/* el chat no va aquí: siempre está arriba, tiene prioridad */
const pins=()=>{const S=X.SAVE;if(!Array.isArray(S.exPins))S.exPins=PIN0.slice();return S.exPins};
/* fijar arriba: si la función ya tiene su botón (con su estado: láser encendido, clase en vivo, mensajes nuevos) se muestra ese; si no, se crea uno */
function applyPins(){if(!X)return;const P=pins(),all=SECS().flatMap(s=>s[1]);const ex=document.getElementById("exb");if(!ex)return;
  all.forEach(i=>{const id=i[7];if(!id)return;const b=document.getElementById(id);if(b)b.classList.toggle("ex-hid",!P.includes(i[0]))});
  let box=document.getElementById("expins");if(!box){box=document.createElement("span");box.id="expins";box.className="ex-pins";ex.after(box)}
  box.innerHTML="";all.filter(i=>!i[7]&&P.includes(i[0])).forEach(i=>{const b=document.createElement("button");b.className="btn ic ex-pb";b.title=i[2];b.innerHTML=`<span>${i[1]}</span>`;b.onclick=e=>{e.stopPropagation();try{i[4]()}catch(x){}};box.appendChild(b)});
  /* si el chat está adentro y llegan mensajes, el ✦ lo avisa */
  const ch=document.getElementById("chb");const bd=ch&&ch.querySelector(".badge"),n=ch&&ch.classList.contains("ex-hid")&&bd&&!bd.hidden?(bd.textContent||"").trim():"";ex.dataset.n=n&&n!=="0"?n:"";ex.classList.toggle("has-n",!!ex.dataset.n)}
function paint(){const phone=matchMedia("(max-width:640px)").matches;
  pan.innerHTML=`<div class="ex-h"><span class="ex-mark">✦</span><div><b>Funciones exclusivas</b><small>Hechas por El Arte Gráfico. No las vas a encontrar en otra plataforma.${phone?"":" Fija con 📌 las que quieras tener siempre arriba."}</small></div><button class="ex-x" title="Cerrar">✕</button></div>
    <div class="ex-b">${SECS().map(([t,items])=>{const it=items.filter(i=>!i[6]||i[6]());return it.length?`<div class="ex-s">${t}</div><div class="ex-g">${it.map(([k,ic,n,d,,nu])=>{const pn=pins().includes(k);return`<div class="ex-cw"><button class="ex-c${pn?" pinned":""}" data-k="${k}"><span class="ex-i">${ic}</span><span class="ex-tx"><b>${n}${nu?'<em>Nuevo</em>':""}</b><small>${d}</small></span></button>${phone?"":`<button class="ex-pin${pn?" on":""}" data-pin="${k}" title="${pn?"Quitar de la barra de arriba":"Fijar en la barra de arriba"}" aria-pressed="${pn}">📌</button>`}</div>`}).join("")}</div>`:""}).join("")}</div>`;
  pan.querySelector(".ex-x").onclick=close;
  const all=SECS().flatMap(s=>s[1]);
  pan.querySelectorAll("[data-pin]").forEach(b=>b.onclick=e=>{e.stopPropagation();const k=b.dataset.pin,P=pins();const i=P.indexOf(k);if(i>=0)P.splice(i,1);else P.push(k);X.save();applyPins();paint();
    const it=all.find(x=>x[0]===k);X.toast(i>=0?`${it[2]} vuelve a quedar solo aquí adentro.`:`📌 ${it[2]} fijado en la barra de arriba.`)});
  pan.querySelectorAll(".ex-c").forEach(b=>b.onclick=e=>{e.stopPropagation();const f=all.find(i=>i[0]===b.dataset.k);close();try{f&&f[4]()}catch(x){}});
  if(!phone){const r=document.getElementById("exb");if(r){const q=r.getBoundingClientRect();pan.style.top=Math.round(q.bottom+8)+"px";pan.style.left=Math.round(Math.max(8,Math.min(innerWidth-pan.offsetWidth-8,q.left+q.width/2-pan.offsetWidth/2)))+"px"}}}
function open(){if(pan)return close();pan=document.createElement("div");pan.className="ex-pan";pan.setAttribute("role","dialog");pan.setAttribute("aria-label","Funciones exclusivas");
  (X.host()||document.body).appendChild(pan);paint();requestAnimationFrame(()=>pan&&paint());const b=document.getElementById("exb");b&&b.classList.add("on");
  setTimeout(()=>{document.addEventListener("pointerdown",out,true);document.addEventListener("keydown",key)},0)}
function out(e){if(pan&&!pan.contains(e.target)&&!(e.target.closest&&e.target.closest("#exb")))close()}
function key(e){if(e.key==="Escape")close()}
function close(){if(!pan)return;pan.remove();pan=null;document.removeEventListener("pointerdown",out,true);document.removeEventListener("keydown",key);const b=document.getElementById("exb");b&&b.classList.remove("on")}
window.EAGExclusivas={init(ctx){X=ctx;const b=document.getElementById("exb");b&&(b.onclick=e=>{e.stopPropagation();open()});applyPins();
    let q=0;const ch=document.getElementById("chb");if(ch&&window.MutationObserver)new MutationObserver(()=>{if(q)return;q=requestAnimationFrame(()=>{q=0;applyPins()})}).observe(ch,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:["class"]});
    /* otros módulos pueden volver a pintar sus botones; se reaplica de vez en cuando */
    setInterval(()=>{if(!document.hidden)applyPins()},4000)},open,close,applyPins,repaint(){if(pan)try{paint()}catch(e){}}};
})();
