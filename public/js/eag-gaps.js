/* EAG Charts · Aviso de gap
   Busca los gaps que siguen pendientes de rellenar (el precio no ha vuelto a pasar por ahí) en 1m y en las
   temporalidades que elijas, y los marca solos con un recuadro que se extiende hacia la derecha en todos tus gráficos.
   Si un gap se rellena a medias, el recuadro se achica a lo que falta; cuando se rellena del todo, desaparece.
   Gap = espacio entre el cierre de una vela y la apertura de la siguiente. */
(function(){
"use strict";
let X=null,pan=null,T=0,busy=false,last={},seen=null,tkKey="";const TS={};
const TFS=[["1m",60],["5m",300],["15m",900],["1H",3600],["4H",14400]];
const COL={"1m":"#a78bfa","5m":"#818cf8","15m":"#60a5fa","1H":"#38bdf8","4H":"#2dd4bf"};
const DEF={on:false,tfs:["1m","5m","15m","1H"],showOn:["todas"],depth:"7d",every:"1h",sens:"media",max:12,notify:true,min:false,x:null,y:null};
function cfg(){const S=X.SAVE;if(!S.gaps||typeof S.gaps!=="object")S.gaps={};for(const k in DEF)if(S.gaps[k]===undefined)S.gaps[k]=Array.isArray(DEF[k])?DEF[k].slice():DEF[k];return S.gaps}
const fx=(v,d)=>(+v).toLocaleString("en-US",{maximumFractionDigits:d==null?3:d});
const hhmm=t=>{try{return new Intl.DateTimeFormat("es-CO",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit",hour12:false}).format(new Date(t))}catch(e){return""}};

/* gaps pendientes en una lista de velas */
function findGaps(L,tf){if(!L||L.length<30)return[];const C=cfg();
  /* tamaño mínimo según el movimiento normal de las velas (para no marcar el ruido de un tick) */
  const rs=L.slice(-200).map(k=>k.high-k.low).sort((a,b)=>a-b),med=rs[Math.floor(rs.length/2)]||0;
  const minSz=med*({alta:.15,media:.35,baja:.8}[C.sens]||.35);const out=[];
  /* mínimos y máximos desde cada vela hasta hoy: así revisar miles de velas es instantáneo */
  const n=L.length,sMin=new Array(n),sMax=new Array(n);sMin[n-1]=L[n-1].low;sMax[n-1]=L[n-1].high;for(let i=n-2;i>=0;i--){sMin[i]=Math.min(L[i].low,sMin[i+1]);sMax[i]=Math.max(L[i].high,sMax[i+1])}
  for(let i=1;i<n;i++){const pc=L[i-1].close,op=L[i].open,d=op-pc;if(Math.abs(d)<=minSz||Math.abs(d)<=0)continue;
    const up=d>0;let lo=Math.min(pc,op),hi=Math.max(pc,op);
    /* lo que el precio ya recorrió desde ese momento (incluida la misma vela) achica el gap; si lo cruzó entero, está relleno */
    if(up){if(sMin[i]<=lo)continue;hi=Math.min(hi,sMin[i])}else{if(sMax[i]>=hi)continue;lo=Math.max(lo,sMax[i])}
    if(hi-lo<=minSz*.5)continue;
    out.push({tf,t:L[i].timestamp,lo,hi,up})}
  return out}
/* historial largo por mercado y temporalidad: la primera vez se trae hasta donde pediste; después solo lo nuevo */
const HIST={};const DEP={"1d":864e5,"3d":3*864e5,"7d":7*864e5,"14d":14*864e5,"30d":30*864e5};
async function history(tk,tf,g){const key=tk+"|"+tf,want=Date.now()-(DEP[cfg().depth]||DEP["7d"]);let H=HIST[key];
  const fresh=await X.candles(tk,g,1000,"latest");if(!fresh||!fresh.length)return H?H.L:[];
  if(!H){H=HIST[key]={L:fresh.slice()}}else{const f0=fresh[0].timestamp;H.L=H.L.filter(k=>k.timestamp<f0).concat(fresh)}
  /* hacia atrás, por partes (máximo 40 pedidos) */
  for(let n=0;n<40&&H.L.length&&H.L[0].timestamp>want;n++){const end=Math.floor(H.L[0].timestamp/1000)-1;let old=[];try{old=await X.candles(tk,g,1000,end)}catch(e){break}
    old=(old||[]).filter(k=>k.timestamp<H.L[0].timestamp);if(!old.length)break;H.L=old.concat(H.L);if(n%4===3)await new Promise(r=>setTimeout(r,50))}
  if(H.L.length&&H.L[0].timestamp<want-g*1000*5)H.L=H.L.filter(k=>k.timestamp>=want);return H.L}
/* resultados por mercado, guardados (también al recargar la página): se busca una vez y se deja puesto; se vuelve a revisar cada cierto tiempo */
const CK="eag_gaps_cache_v1";try{const c=JSON.parse(localStorage.getItem(CK)||"{}");if(c&&typeof c==="object")Object.assign(last,c.last||{}),Object.assign(TS,c.ts||{})}catch(e){}
function persist(){try{localStorage.setItem(CK,JSON.stringify({last,ts:TS}))}catch(e){}}
const EVERY={"30m":18e5,"1h":36e5,"4h":144e5};
function tickers(){const tks=new Set();(X.panes()||[]).forEach(p=>{try{tks.add(p.kc.getSymbol().ticker)}catch(e){}});try{const m=window.__eagMirror&&window.__eagMirror.kc();m&&tks.add(m.getSymbol().ticker)}catch(e){}return[...tks]}
async function scanTk(tk){const C=cfg();let all=[];for(const [tf,g] of TFS){if(!C.tfs.includes(tf))continue;try{const L=await history(tk,tf,g);all=all.concat(findGaps(L,tf))}catch(e){}}
  /* los más cercanos al precio actual primero (no importa qué tan viejos sean) */
  let px=null;try{const P=(X.panes()||[]).find(p=>p.kc.getSymbol().ticker===tk);const L=P&&P.kc.chart.getDataList();px=L&&L.length?L[L.length-1].close:null}catch(e){}
  if(px!=null)all.forEach(g=>g.dist=g.hi<px?px-g.hi:g.lo>px?g.lo-px:0);all.sort((a,b)=>px!=null?a.dist-b.dist:b.t-a.t);
  const res=C.max>0?all.slice(0,C.max):all;
  /* aviso de gaps nuevos (solo si ya se había buscado este mercado) */
  if(C.notify&&last[tk]){const old=new Set(last[tk].map(g=>g.tf+g.t));res.forEach(g=>{if(!old.has(g.tf+g.t)&&Date.now()-g.t<2*36e5)X.toast(`📐 Gap nuevo en <b>${tk}</b> (${g.tf}): ${fx(g.lo)} – ${fx(g.hi)} · pendiente de rellenar`)})}
  last[tk]=res;TS[tk]=Date.now();persist()}
/* force: buscar ya todos los mercados abiertos (botón "Buscar ahora" o al cambiar opciones) */
async function scan(force){if(!X||busy)return;const C=cfg();if(!C.on){paint({});return}
  const due=tickers().filter(tk=>force||!last[tk]||!TS[tk]||Date.now()-TS[tk]>(EVERY[C.every]||36e5));if(!due.length){paint(last);return}
  busy=true;pan&&paintPan();try{for(const tk of due){await scanTk(tk);paint(last)}}finally{busy=false;pan&&paintPan()}}
/* entre revisiones, sin pedir nada a la red: con las velas que ya tienen tus gráficos se quitan o achican los gaps que el precio ya rellenó */
function liveFill(){let ch=false;(X.panes()||[]).forEach(p=>{try{const tk=p.kc.getSymbol().ticker,G=last[tk];if(!G||!G.length)return;const L=p.kc.chart.getDataList();if(!L.length)return;
    const keep=[];G.forEach(g=>{let lo=g.lo,hi=g.hi,f=false;for(let i=L.length-1;i>=0&&L[i].timestamp>=g.t;i--){const k=L[i];if(g.up){if(k.low<=lo){f=true;break}hi=Math.min(hi,k.low)}else{if(k.high>=hi){f=true;break}lo=Math.max(lo,k.high)}}
      if(f||hi-lo<=0)ch=true;else{if(hi!==g.hi||lo!==g.lo){ch=true;g.hi=hi;g.lo=lo}keep.push(g)}});last[tk]=keep}catch(e){}});
  if(ch){persist();paint(last);pan&&paintPan()}}
function boxes(tk){const L=last[tk]||[];return L.map(g=>({name:"eagZone",points:[{timestamp:g.t,value:g.hi},{timestamp:g.t,value:g.lo}],
  extendData:{color:COL[g.tf]||"#a78bfa",fill:"rgba(167,139,250,.10)",text:`Gap ${g.tf}`,noAxis:true,noEv:true,size:1},lock:true}))}
/* dónde se ven: puedes buscar en 1m y verlos solo en tu gráfico de 5m, por ejemplo */
const showHere=k=>{const S=cfg().showOn||["todas"];if(S.includes("todas"))return true;try{return S.includes(k.getPeriod().text)}catch(e){return true}};
function paint(res){(X.panes()||[]).forEach(p=>{try{const tk=p.kc.getSymbol().ticker;p.kc.setGuest(cfg().on&&showHere(p.kc)?{g:boxes(tk)}:{},"gap")}catch(e){}});
  try{const m=window.__eagMirror&&window.__eagMirror.kc();if(m)m.setGuest(cfg().on&&showHere(m)?{g:boxes(m.getSymbol().ticker)}:{},"gap")}catch(e){}btn()}
function btn(){const b=document.getElementById("gapb");if(b)b.classList.toggle("on",!!cfg().on)}
/* encendido: al abrir o cambiar a un mercado, si no se ha buscado (o ya pasó el tiempo elegido) lo busca solo y deja los recuadros puestos */
function loop(){clearInterval(T);let n=0;T=setInterval(()=>{if(!cfg().on||document.hidden)return;n++;let k="",tfk="";try{k=tickers().join(",");tfk=(X.panes()||[]).map(p=>p.kc.getPeriod().text).join(",")}catch(e){}
  if(tfk!==loop.tf||k!==tkKey){loop.tf=tfk;tkKey=k;paint(last);scan()}else if(n%20===0)scan();
  if(n%20===10)liveFill()},3000)}

/* ---------- panel ---------- */
function seg(key,opts,multi){const C=cfg();return`<div class="ci-seg" data-k="${key}"${multi?' data-multi="1"':""}>${opts.map(([v,t])=>`<button data-v="${v}" class="${multi?(C[key].includes(v)?"on":""):(String(C[key])===String(v)?"on":"")}">${t}</button>`).join("")}</div>`}
function paintPan(){if(!pan)return;const C=cfg();pan.classList.toggle("min",!!C.min);
  let tk="";try{tk=X.active().kc.getSymbol().ticker}catch(e){}const L=last[tk]||[];
  pan.innerHTML=`<div class="ci-h"><span class="ci-grip"></span><b>📐 Aviso de gap</b><span class="ci-st${C.on?" on gp":""}">${C.on?"Activo":"Apagado"}</span><button data-a="min" title="${C.min?"Abrir":"Minimizar"}">${C.min?"▢":"–"}</button><button data-a="x" title="Cerrar">✕</button></div>
    <div class="ci-b">
      <label class="ci-sw"><input type="checkbox" data-on ${C.on?"checked":""}><i></i><span>Marcar solos los gaps pendientes de rellenar</span></label>
      <p class="ci-p">Un gap es el espacio entre el cierre de una vela y la apertura de la siguiente. Se marca con un recuadro hasta que el precio vuelva a pasar por ahí; si lo rellena a medias, se achica.</p>
      <div class="ci-l">Buscar en</div>${seg("tfs",TFS.map(([t])=>[t,t]),true)}
      <div class="ci-l">Mostrarlos en mis gráficos de</div>${seg("showOn",[["todas","Todas"]].concat(TFS.map(([t])=>[t,t])),true)}
      <p class="ci-p">Ej.: buscas en 1m pero operas en 5m → busca en 1m y muéstralos solo en 5m.</p>
      <div class="ci-l">Sensibilidad</div>${seg("sens",[["alta","Alta (gaps pequeños)"],["media","Media"],["baja","Baja (solo grandes)"]])}
      <div class="ci-l">Qué tan atrás buscar</div>${seg("depth",[["1d","1 día"],["3d","3 días"],["7d","1 semana"],["14d","2 semanas"],["30d","1 mes"]])}
      <div class="ci-l">Volver a revisar cada</div>${seg("every",[["30m","30 min"],["1h","1 hora"],["4h","4 horas"]])}
      <p class="ci-p">Entre revisiones no pide nada: con tus propias velas quita o achica los gaps que el precio ya rellenó.</p>
      <div class="ci-l">Cuántos mostrar por mercado (los más cercanos al precio)</div>${seg("max",[["12","12"],["25","25"],["50","50"],["0","Todos"]])}
      <label class="ci-sw"><input type="checkbox" data-notify ${C.notify?"checked":""}><i></i><span>Avisarme cuando aparezca un gap nuevo</span></label>
      <div class="ci-l">Pendientes en ${tk||"este mercado"} (${L.length})</div>
      <div class="gp-list">${L.length?L.map(g=>`<button class="gp-it" data-t="${g.t}"><i style="background:${COL[g.tf]}"></i><b>${g.tf}</b><span>${fx(g.lo)} – ${fx(g.hi)}</span><small>${hhmm(g.t)} · ${g.up?"hacia arriba":"hacia abajo"}</small></button>`).join(""):`<p class="ci-p">${C.on?"No hay gaps pendientes con esta sensibilidad.":"Actívalo para buscar."}</p>`}</div>
      <div class="ci-foot">${busy?"Buscando… ":TS[tk]?`Revisado ${new Date(TS[tk]).toLocaleTimeString("es-CO",{hour:"2-digit",minute:"2-digit"})} · se revisa solo`:""}<button data-a="scan">Buscar ahora</button></div>
    </div>`;
  pan.querySelector("[data-on]").onchange=e=>{C.on=e.target.checked;X.save();seen=null;if(C.on){X.toast("📐 Buscando gaps pendientes… quedan puestos y se revisan solos.");scan(true)}else paint({});paintPan()};
  pan.querySelector("[data-notify]").onchange=e=>{C.notify=e.target.checked;X.save()};
  pan.querySelectorAll(".ci-seg").forEach(sg=>sg.querySelectorAll("button").forEach(b=>b.onclick=()=>{const k=sg.dataset.k;let v=b.dataset.v;
    if(sg.dataset.multi){let a=C[k];if(k==="showOn"){if(v==="todas")a=C[k]=["todas"];else{a=C[k]=a.filter(x=>x!=="todas");const i=a.indexOf(v);if(i>=0)a.splice(i,1);else a.push(v);if(!a.length)C[k]=["todas"]}X.save();paintPan();paint(last);return}
      const i=a.indexOf(v);if(i>=0){if(a.length>1)a.splice(i,1)}else a.push(v)}else C[k]=k==="max"?+v:v;X.save();paintPan();if(k!=="every")scan(true)}));
  pan.querySelectorAll(".gp-it").forEach(b=>b.onclick=()=>{try{X.active().kc.chart.scrollToTimestamp(+b.dataset.t,300)}catch(e){}});
  pan.querySelector('[data-a="scan"]').onclick=()=>scan(true);
  pan.querySelector('[data-a="x"]').onclick=close;
  pan.querySelector('[data-a="min"]').onclick=()=>{C.min=!C.min;X.save();paintPan();place()};
  const h=pan.querySelector(".ci-h");h.onpointerdown=e=>{if(e.target.closest("button"))return;e.preventDefault();const r=pan.getBoundingClientRect(),dx=e.clientX-r.left,dy=e.clientY-r.top;try{h.setPointerCapture(e.pointerId)}catch(x){}pan.classList.add("moving");
    let q=0,ev0=null;h.onpointermove=ev=>{ev0=ev;if(q)return;q=requestAnimationFrame(()=>{q=0;C.x=Math.round(ev0.clientX-dx);C.y=Math.round(ev0.clientY-dy);place()})};
    h.onpointerup=h.onpointercancel=()=>{h.onpointermove=null;pan.classList.remove("moving");X.save()}}}
function place(){if(!pan)return;const C=cfg(),W=innerWidth,H=innerHeight,r=pan.getBoundingClientRect();const x=C.x==null?W-r.width-16:C.x,y=C.y==null?72:C.y;
  pan.style.left=Math.max(4,Math.min(W-Math.min(r.width,W)-4,x))+"px";pan.style.top=Math.max(4,Math.min(H-50,y))+"px"}
function open(){if(pan){close();return}pan=document.createElement("div");pan.className="ci-pan gp-pan";pan.setAttribute("role","dialog");pan.setAttribute("aria-label","Aviso de gap");(X.host()||document.body).appendChild(pan);paintPan();requestAnimationFrame(place)}
function close(){if(!pan)return;pan.remove();pan=null}
window.EAGGaps={init(ctx){X=ctx;cfg();loop();if(cfg().on)setTimeout(()=>scan(),2500);btn();addEventListener("resize",()=>requestAnimationFrame(place))},open,close,scan,cfg,_find:findGaps,_last:()=>last,_hist:()=>Object.fromEntries(Object.entries(HIST).map(([k,v])=>[k,v.L.length+" velas desde "+new Date(v.L[0].timestamp).toISOString().slice(0,10)])),_inject:(tk,L)=>{last[tk]=L;paint(last);pan&&paintPan()}};
})();
