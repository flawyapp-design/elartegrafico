/* EAG Charts · Término de hora
   - Marcar a mano: se ilumina la vela y queda una línea en el precio donde cerró su cuerpo, hacia atrás.
   - Borrar el gráfico: por encima del cierre en Boom y por debajo en Crash (o como lo elijas), para ver qué queda habilitado.
   - Automático: al terminar cada hora (o 15m, 30m, 4H, 1D) se marca solo el cierre en todos tus mercados favoritos.
   Panel propio que se mueve, se minimiza y guarda todo en SAVE.cierre. */
(function(){
"use strict";
let X=null,pan=null,T=0;
const DKEY="eag_draw_v1";
const EV={"15m":900,"30m":1800,"1H":3600,"4H":14400,"1D":86400};
const COLS=["#ff3dbb","#00d4ff","#ffb020","#a66bff","#ffffff"];
const DEF={mask:"auto",fr:0,fi:false,fiMin:2,auto:false,every:"1H",where:"fav",keep:1,color:"#ff3dbb",notify:true,last:0,min:false,x:null,y:null};
function cfg(){if(!X)return Object.assign({},DEF);const S=X.SAVE;if(!S.cierre||typeof S.cierre!=="object")S.cierre={};for(const k in DEF)if(S.cierre[k]===undefined)S.cierre[k]=DEF[k];return S.cierre}
function maskFor(tk){const m=cfg().mask;if(m==="off")return null;if(m==="up"||m==="down")return m;tk=String(tk||"").toUpperCase();return /BOOM/.test(tk)?"up":/CRASH/.test(tk)?"down":null}
const esc=s=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const hhmm=ts=>{try{return new Intl.DateTimeFormat("es-CO",{hour:"2-digit",minute:"2-digit",hour12:false}).format(new Date(ts))}catch(e){return""}};

/* ---------- automático al cierre ---------- */
function targets(){const C=cfg();if(C.where==="open"){const s=new Set();(X.panes()||[]).forEach(p=>{try{s.add(p.kc.getSymbol().ticker)}catch(e){}});return[...s]}return(X.SAVE.fav||[]).slice(0,30)}
function addTo(tk,def){let all={};try{all=JSON.parse(localStorage.getItem(DKEY)||"{}")||{}}catch(e){}
  let L=Array.isArray(all[tk])?all[tk]:[];const C=cfg();
  L.push(def);
  /* solo se guardan las últimas N marcas automáticas de cada mercado */
  if(C.keep>0){const au=L.filter(d=>d&&d.name==="eagClose"&&d.extendData&&d.extendData.auto);const drop=new Set(au.slice(0,Math.max(0,au.length-C.keep)));L=L.filter(d=>!drop.has(d))}
  all[tk]=L;try{localStorage.setItem(DKEY,JSON.stringify(all))}catch(e){}}
async function runAuto(B,g,force){const C=cfg();const list=targets();if(!list.length)return 0;let n=0;
  for(const tk of list){try{const cs=await X.candles(tk,g,3);const k=(cs||[]).find(c=>c.timestamp===B-g*1000)||(force?(cs||[])[(cs||[]).length-2]:null);if(!k)continue;
      const tc=k.timestamp+g*1000;
      addTo(tk,{name:"eagClose",points:[{timestamp:tc-1000,value:k.close}],styles:{line:{color:C.color}},extendData:{tc,auto:true,mask:maskFor(tk)},lock:false,at:Date.now()});n++}catch(e){}}
  (X.panes()||[]).forEach(p=>{try{if(list.includes(p.kc.getSymbol().ticker))p.kc.reloadDrawings()}catch(e){}});
  try{window.__eagSync&&window.__eagSync()}catch(e){}
  return n}
/* ---------- Inicio de fractal (solo administradores) ----------
   En H1 marca con una bolita azul la PRIMERA vela de cada serie de 2 o más velas seguidas del mismo color:
   Boom: series verdes, bolita arriba · Crash: series rojas, bolita abajo · otros mercados: ambas. Se ve en cualquier temporalidad. */
const FIC=new Map(),FIA=new WeakMap();let fiBusy=false,fiLast=0,fiMinA=0;
function fiDots(tk,L,min){const dir=/BOOM/i.test(tk)?1:/CRASH/i.test(tk)?-1:0,runs=[];let col=0,start=-1,run=0;
  const colOf=c=>c.close>c.open?1:c.close<c.open?-1:0;
  const close=()=>{if(run>=min&&start>=0&&col&&(!dir||dir===col))runs.push({i:start,col})};
  for(let i=0;i<L.length;i++){let c=colOf(L[i]);if(c===0&&col!==0){run++;continue} /* vela doji: no corta la serie */
    if(c!==0&&c===col){run++;continue}
    close();col=c;run=c?1:0;start=c?i:-1}
  close();
  /* solo las que siguen HABILITADAS con el último cierre de H1 (misma regla de Término de hora):
     Boom: la vela no puede haber sido tocada por arriba (su máximo queda por debajo del cierre) · Crash: su mínimo queda por encima.
     Cada vez que cierra una vela de H1 se vuelve a revisar y la que dejó de estar habilitada desaparece. */
  const lv=L.length?L[L.length-1].close:NaN;
  const ok=r=>{const k=L[r.i];if(!isFinite(lv)||r.i>=L.length-1)return false;return r.col>0?k.high<lv:k.low>lv};
  /* la bolita va pegada a la vela (unos píxeles por fuera): arriba en Boom, abajo en Crash */
  return runs.filter(ok).map(r=>{const k=L[r.i];return{name:"eagDot",points:[{timestamp:k.timestamp,value:r.col>0?k.high:k.low}],extendData:{col:"#2962ff",r:4.5,dy:r.col>0?-8:8}}})}
async function fiTick(force){if(!X||fiBusy)return;const C=cfg(),on=C.fi&&X.isAdmin&&X.isAdmin();const P=X.panes?X.panes():[];
  if(!on){P.forEach(p=>{try{p.kc.setGuest({},"fracini")}catch(e){}});return}
  /* de inmediato si cambiaste de mercado o de ajuste; si no, una vez por minuto */
  const changed=P.some(p=>{try{return FIA.get(p)!==p.kc.getSymbol().ticker}catch(e){return false}})||fiMinA!==(C.fiMin||2);
  if(!force&&!changed&&Date.now()-fiLast<60000)return;fiLast=Date.now();fiMinA=C.fiMin||2;fiBusy=true;
  try{for(const p of P){let tk;try{tk=p.kc.getSymbol().ticker}catch(e){continue}
    /* si el gráfico ya está en H1 se usan sus propias velas (mismas que ves, sin pedir nada) */
    let own=null;try{if(p.kc.getPeriod().text==="1H"){const D=p.kc.chart.getDataList();if(D.length>20)own={t:Date.now(),L:D.slice(-500)}}}catch(e){}
    if(own)FIC.set(tk,own);
    let c=FIC.get(tk);if(!own&&(!c||Date.now()-c.t>5*60e3)){try{const L=await X.candles(tk,3600,500);if(L&&L.length)FIC.set(tk,c={t:Date.now(),L})}catch(e){}}
    if(!c){continue}
    /* la vela de H1 en curso aún no termina: solo se cuentan velas cerradas */
    const L=c.L.filter(k=>k.timestamp+3600e3<=Date.now());
    try{p.kc.setGuest({fi:fiDots(tk,L,C.fiMin||2)},"fracini");FIA.set(p,tk)}catch(e){}}}
  finally{fiBusy=false}}
function tick(){if(!X)return;try{fiTick()}catch(e){}const C=cfg();if(!C.auto)return;const g=EV[C.every]||3600,now=Date.now(),B=Math.floor(now/(g*1000))*g*1000;
  if(!C.last){C.last=B;X.save();return}
  if(B>C.last&&now-B>=4000){C.last=B;X.save();runAuto(B,g).then(n=>{if(n&&C.notify)X.toast(`⏱ Término de ${C.every==="1D"?"día":"hora"}: cierre de las ${hhmm(B)} marcado en ${n} ${n===1?"mercado":"mercados"}.`)})}}

/* ---------- panel ---------- */
function seg(key,opts){const C=cfg();return`<div class="ci-seg" data-k="${key}">${opts.map(([v,t])=>`<button data-v="${v}" class="${String(C[key])===String(v)?"on":""}">${t}</button>`).join("")}</div>`}
function btn(){const b=document.getElementById("ctb");if(b){b.classList.toggle("on",!!pan);b.classList.toggle("auto",!!cfg().auto)}}
function paint(){btn();if(!pan)return;const C=cfg();const g=EV[C.every]||3600,next=(Math.floor(Date.now()/(g*1000))+1)*g*1000;
  pan.classList.toggle("min",!!C.min);
  pan.innerHTML=`<div class="ci-h"><span class="ci-grip" title="Arrastra para mover"></span><b>⏱ Término de hora</b><span class="ci-st${C.auto?" on":""}">${C.auto?"Automático activo":"Manual"}</span>
      <button data-a="min" title="${C.min?"Abrir":"Minimizar"}">${C.min?"▢":"–"}</button><button data-a="x" title="Cerrar">✕</button></div>
    <div class="ci-b">
      <button class="ci-go" data-a="mark">Marcar una vela ahora</button>
      ${X.favHas?`<label class="ci-sw"><input type="checkbox" data-fav ${X.favHas()?"checked":""}><i></i><span>Botón rápido en la barra de dibujos favoritos</span></label>`:""}
      <div class="ci-l">Borrar el gráfico hacia atrás</div><p class="ci-p">Esconde las velas del otro lado del cierre para ver solo lo que quedó habilitado.</p>
      ${seg("mask",[["auto","Auto: Boom arriba · Crash abajo"],["up","Siempre arriba"],["down","Siempre abajo"],["off","No borrar"]])}
      <div class="ci-l">Si queda una vela habilitada</div><p class="ci-p">Deja ver las velas de al lado para que el fractal termine de formarse y veas si es el inicio de un fractal, una montaña o qué.</p>
      ${seg("fr",[["0","Cortar todo"],["2","Dejar terminar el fractal (2 velas)"],["3","3 velas"],["5","5 velas"]])}
      ${X.isAdmin&&X.isAdmin()?`<div class="ci-l">Inicio de fractal <span class="ci-adm">Solo admin</span></div><p class="ci-p">En H1 marca con una bolita azul la primera vela de cada serie de 2 o más seguidas que siga habilitada con el último cierre de H1: en Boom las verdes (bolita arriba) y en Crash las rojas (bolita abajo).</p>
      <label class="ci-sw"><input type="checkbox" data-fi ${C.fi?"checked":""}><i></i><span>Marcar inicio de fractal</span></label>
      ${seg("fiMin",[["2","2 o más velas"],["3","3 o más"],["4","4 o más"]])}`:""}
      <div class="ci-l">Automático al terminar</div>
      <label class="ci-sw"><input type="checkbox" data-auto ${C.auto?"checked":""}><i></i><span>Marcar el cierre solo, sin tocar nada</span></label>
      ${seg("every",[["15m","15m"],["30m","30m"],["1H","1 hora"],["4H","4 horas"],["1D","1 día"]])}
      <div class="ci-l">En qué mercados</div>
      ${seg("where",[["fav",`Mis favoritos (${(X.SAVE.fav||[]).length})`],["open","Solo los que tengo abiertos"]])}
      <div class="ci-l">Cuántas marcas automáticas guardar por mercado</div>
      ${seg("keep",[["1","Solo la última"],["3","3"],["5","5"],["0","Todas"]])}
      <div class="ci-l">Color de la línea</div>
      <div class="ci-cols">${COLS.map(c=>`<button data-col="${c}" class="${C.color===c?"on":""}" style="--c:${c}" title="${c}"></button>`).join("")}</div>
      <label class="ci-sw"><input type="checkbox" data-notify ${C.notify?"checked":""}><i></i><span>Avisarme cuando marque automático</span></label>
      <div class="ci-foot">${C.auto?`Próxima marca: <b>${hhmm(next)}</b>`:"Activa el automático para que se marque solo"}<button data-a="now" title="Marca ya el último cierre en tus mercados">Marcar último cierre ya</button>
        <button data-a="clear" title="Borra todas las líneas automáticas de tus mercados">Borrar automáticas</button></div>
    </div>`;
  pan.querySelectorAll(".ci-seg").forEach(sg=>sg.querySelectorAll("button").forEach(b=>b.onclick=()=>{const k=sg.dataset.k;let v=b.dataset.v;if(k==="keep"||k==="fr"||k==="fiMin")v=+v;C[k]=v;if(k==="every")C.last=0;X.save();paint();tick();if(k==="fiMin")fiTick(true);if(k==="fr")try{(X.panes?X.panes():[]).forEach(p=>{try{const c=p.kc.chart;c.scrollByDistance(1);c.scrollByDistance(-1)}catch(e){}})}catch(e){}}));
  pan.querySelector("[data-auto]").onchange=e=>{C.auto=e.target.checked;C.last=0;X.save();tick();paint();X.toast(C.auto?`⏱ Automático activo: al terminar cada ${C.every==="1D"?"día":C.every} se marca el cierre en ${C.where==="fav"?"tus favoritos":"los gráficos abiertos"}.`:"Automático apagado.")};
  const fv=pan.querySelector("[data-fav]");fv&&(fv.onchange=()=>{X.favToggle();X.toast(X.favHas()?"⏱ Término de hora quedó en tu barra de favoritos.":"Quitado de la barra de favoritos.")});
  const fi=pan.querySelector("[data-fi]");fi&&(fi.onchange=()=>{C.fi=fi.checked;X.save();fiTick(true);X.toast(C.fi?"Inicio de fractal activo: bolitas azules en H1.":"Inicio de fractal apagado.")});
  pan.querySelector("[data-notify]").onchange=e=>{C.notify=e.target.checked;X.save()};
  pan.querySelectorAll("[data-col]").forEach(b=>b.onclick=()=>{C.color=b.dataset.col;X.save();paint()});
  pan.querySelector('[data-a="x"]').onclick=close;
  pan.querySelector('[data-a="min"]').onclick=()=>{C.min=!C.min;X.save();paint();place()};
  pan.querySelector('[data-a="mark"]').onclick=()=>{const P=X.active();if(P&&P.kc&&P.kc.closeTool){if(window.matchMedia("(max-width:640px)").matches)close();P.kc.closeTool(true)}};
  pan.querySelector('[data-a="now"]').onclick=async()=>{const g=EV[C.every]||3600,B=Math.floor(Date.now()/(g*1000))*g*1000;X.toast("Marcando…");const n=await runAuto(B,g,true);X.toast(n?`Cierre de las ${hhmm(B)} marcado en ${n} ${n===1?"mercado":"mercados"}.`:"No se pudo traer el cierre. Revisa tu conexión.")};
  pan.querySelector('[data-a="clear"]').onclick=()=>{let all={};try{all=JSON.parse(localStorage.getItem(DKEY)||"{}")||{}}catch(e){}let n=0;
    Object.keys(all).forEach(tk=>{const L=all[tk];if(!Array.isArray(L))return;const k=L.filter(d=>!(d&&d.name==="eagClose"&&d.extendData&&d.extendData.auto));n+=L.length-k.length;all[tk]=k});
    try{localStorage.setItem(DKEY,JSON.stringify(all))}catch(e){}(X.panes()||[]).forEach(p=>{try{p.kc.reloadDrawings()}catch(e){}});try{window.__eagSync&&window.__eagSync()}catch(e){}X.toast(n?`${n} ${n===1?"línea automática borrada":"líneas automáticas borradas"}.`:"No hay líneas automáticas.")};
  const h=pan.querySelector(".ci-h");h.onpointerdown=e=>{if(e.target.closest("button"))return;e.preventDefault();const r=pan.getBoundingClientRect(),dx=e.clientX-r.left,dy=e.clientY-r.top;try{h.setPointerCapture(e.pointerId)}catch(x){}pan.classList.add("moving");
    let q=0,ev0=null;h.onpointermove=ev=>{ev0=ev;if(q)return;q=requestAnimationFrame(()=>{q=0;C.x=Math.round(ev0.clientX-dx);C.y=Math.round(ev0.clientY-dy);place()})};
    h.onpointerup=h.onpointercancel=()=>{h.onpointermove=null;pan.classList.remove("moving");X.save()}}}
function place(){if(!pan)return;const C=cfg(),W=innerWidth,H=innerHeight,r=pan.getBoundingClientRect();
  const x=C.x==null?W-r.width-16:C.x,y=C.y==null?72:C.y;pan.style.left=Math.max(4,Math.min(W-Math.min(r.width,W)-4,x))+"px";pan.style.top=Math.max(4,Math.min(H-50,y))+"px"}
function open(){if(pan){close();return}pan=document.createElement("div");pan.className="ci-pan";pan.setAttribute("role","dialog");pan.setAttribute("aria-label","Término de hora");(X.host()||document.body).appendChild(pan);paint();requestAnimationFrame(place);
  pan._t=setInterval(()=>{if(pan&&!document.hidden&&!pan.matches(":hover"))paint()},30000)}
function close(){if(!pan)return;clearInterval(pan._t);pan.remove();pan=null;btn()}
/* marcar ya el último cierre (para el asistente) */
async function markNow(every){const C=cfg(),g=EV[every||C.every]||3600,B=Math.floor(Date.now()/(g*1000))*g*1000;const n=await runAuto(B,g,true);return{n,at:B}}
window.EAGCierre={markNow,init(ctx){X=ctx;cfg();setTimeout(btn,0);clearInterval(T);T=setInterval(tick,5000);tick();addEventListener("resize",()=>requestAnimationFrame(place))},
  open,close,cfg,maskFor,
  /* encender/apagar "Inicio de fractal" desde Exclusivas (solo admin) */
  fiOn:()=>!!cfg().fi,fiSet(v,min){if(!X||!(X.isAdmin&&X.isAdmin()))return false;const C=cfg();C.fi=!!v;if(min)C.fiMin=+min;X.save();fiTick(true);if(pan)try{paint()}catch(e){}return C.fi},_run:(B,g,f)=>runAuto(B,g,f),_tick:tick,_fi:fiDots,_fiTick:fiTick};
})();
