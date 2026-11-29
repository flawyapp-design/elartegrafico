/* EAG Charts · Aviso de gap
   Busca los gaps que siguen pendientes de rellenar (el precio no ha vuelto a pasar por ahí) en 1m y en las
   temporalidades que elijas, y los marca solos con un recuadro que se extiende hacia la derecha en todos tus gráficos.
   Si un gap se rellena a medias, el recuadro se achica a lo que falta; cuando se rellena del todo, desaparece.
   Gap = espacio entre el cierre de una vela y la apertura de la siguiente. */
(function(){
"use strict";
let X=null,pan=null,T=0,busy=false,last={},seen=null,tkKey="";
const TFS=[["1m",60],["5m",300],["15m",900],["1H",3600],["4H",14400]];
const COL={"1m":"#a78bfa","5m":"#818cf8","15m":"#60a5fa","1H":"#38bdf8","4H":"#2dd4bf"};
const DEF={on:false,tfs:["1m","5m","15m","1H"],showOn:["todas"],sens:"media",max:12,notify:true,min:false,x:null,y:null};
function cfg(){const S=X.SAVE;if(!S.gaps||typeof S.gaps!=="object")S.gaps={};for(const k in DEF)if(S.gaps[k]===undefined)S.gaps[k]=Array.isArray(DEF[k])?DEF[k].slice():DEF[k];return S.gaps}
const fx=(v,d)=>(+v).toLocaleString("en-US",{maximumFractionDigits:d==null?3:d});
const hhmm=t=>{try{return new Intl.DateTimeFormat("es-CO",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit",hour12:false}).format(new Date(t))}catch(e){return""}};

/* gaps pendientes en una lista de velas */
function findGaps(L,tf){if(!L||L.length<30)return[];const C=cfg();
  /* tamaño mínimo según el movimiento normal de las velas (para no marcar el ruido de un tick) */
  const rs=L.slice(-200).map(k=>k.high-k.low).sort((a,b)=>a-b),med=rs[Math.floor(rs.length/2)]||0;
  const minSz=med*({alta:.15,media:.35,baja:.8}[C.sens]||.35);const out=[];
  for(let i=1;i<L.length;i++){const pc=L[i-1].close,op=L[i].open,d=op-pc;if(Math.abs(d)<=minSz||Math.abs(d)<=0)continue;
    const up=d>0;let lo=Math.min(pc,op),hi=Math.max(pc,op);
    /* lo que el precio ya recorrió desde ese momento (incluida la misma vela) achica el gap */
    let filled=false;for(let j=i;j<L.length;j++){const k=L[j];if(up){if(k.low<=lo){filled=true;break}hi=Math.min(hi,k.low)}else{if(k.high>=hi){filled=true;break}lo=Math.max(lo,k.high)}}
    if(filled||hi-lo<=minSz*.5)continue;
    out.push({tf,t:L[i].timestamp,lo,hi,up})}
  return out}
async function scan(force){if(!X||busy)return;const C=cfg();if(!C.on){paint({});return}busy=true;
  try{const tks=new Set();(X.panes()||[]).forEach(p=>{try{tks.add(p.kc.getSymbol().ticker)}catch(e){}});try{const m=window.__eagMirror&&window.__eagMirror.kc();m&&tks.add(m.getSymbol().ticker)}catch(e){}
    const res={};for(const tk of tks){let all=[];for(const [tf,g] of TFS){if(!C.tfs.includes(tf))continue;try{const L=await X.candles(tk,g,1000);all=all.concat(findGaps(L,tf))}catch(e){}}
      all.sort((a,b)=>b.t-a.t);res[tk]=all.slice(0,C.max)}
    /* aviso de gaps nuevos (no la primera vez) */
    if(seen&&C.notify){Object.entries(res).forEach(([tk,L])=>L.forEach(g=>{const k=tk+g.tf+g.t;if(!seen.has(k)&&Date.now()-g.t<15*60000){X.toast(`📐 Gap nuevo en <b>${tk}</b> (${g.tf}): ${fx(g.lo)} – ${fx(g.hi)} · pendiente de rellenar`)}}))}
    seen=new Set();Object.entries(res).forEach(([tk,L])=>L.forEach(g=>seen.add(tk+g.tf+g.t)));
    last=res;paint(res);pan&&paintPan()}finally{busy=false}}
function boxes(tk){const L=last[tk]||[];return L.map(g=>({name:"eagZone",points:[{timestamp:g.t,value:g.hi},{timestamp:g.t,value:g.lo}],
  extendData:{color:COL[g.tf]||"#a78bfa",fill:"rgba(167,139,250,.10)",text:`Gap ${g.tf}`,noAxis:true,noEv:true,size:1},lock:true}))}
/* dónde se ven: puedes buscar en 1m y verlos solo en tu gráfico de 5m, por ejemplo */
const showHere=k=>{const S=cfg().showOn||["todas"];if(S.includes("todas"))return true;try{return S.includes(k.getPeriod().text)}catch(e){return true}};
function paint(res){(X.panes()||[]).forEach(p=>{try{const tk=p.kc.getSymbol().ticker;p.kc.setGuest(cfg().on&&showHere(p.kc)?{g:boxes(tk)}:{},"gap")}catch(e){}});
  try{const m=window.__eagMirror&&window.__eagMirror.kc();if(m)m.setGuest(cfg().on&&showHere(m)?{g:boxes(m.getSymbol().ticker)}:{},"gap")}catch(e){}btn()}
function btn(){const b=document.getElementById("gapb");if(b)b.classList.toggle("on",!!cfg().on)}
/* re-escanea al cerrar cada minuto y cuando cambias de mercado */
function loop(){clearInterval(T);T=setInterval(()=>{if(!cfg().on||document.hidden)return;let k="",tfk="";try{k=(X.panes()||[]).map(p=>p.kc.getSymbol().ticker).join(",");tfk=(X.panes()||[]).map(p=>p.kc.getPeriod().text).join(",")}catch(e){}
  if(tfk!==loop.tf){loop.tf=tfk;paint(last)}
  const sec=new Date().getSeconds();if(k!==tkKey){tkKey=k;scan()}else if(sec>=3&&sec<8)scan()},3000)}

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
      <div class="ci-l">Máximo por mercado</div>${seg("max",[["6","6"],["12","12"],["25","25"]])}
      <label class="ci-sw"><input type="checkbox" data-notify ${C.notify?"checked":""}><i></i><span>Avisarme cuando aparezca un gap nuevo</span></label>
      <div class="ci-l">Pendientes en ${tk||"este mercado"} (${L.length})</div>
      <div class="gp-list">${L.length?L.map(g=>`<button class="gp-it" data-t="${g.t}"><i style="background:${COL[g.tf]}"></i><b>${g.tf}</b><span>${fx(g.lo)} – ${fx(g.hi)}</span><small>${hhmm(g.t)} · ${g.up?"hacia arriba":"hacia abajo"}</small></button>`).join(""):`<p class="ci-p">${C.on?"No hay gaps pendientes con esta sensibilidad.":"Actívalo para buscar."}</p>`}</div>
      <div class="ci-foot"><button data-a="scan">Buscar ahora</button></div>
    </div>`;
  pan.querySelector("[data-on]").onchange=e=>{C.on=e.target.checked;X.save();seen=null;if(C.on){X.toast("📐 Buscando gaps pendientes…");scan(true)}else paint({});paintPan()};
  pan.querySelector("[data-notify]").onchange=e=>{C.notify=e.target.checked;X.save()};
  pan.querySelectorAll(".ci-seg").forEach(sg=>sg.querySelectorAll("button").forEach(b=>b.onclick=()=>{const k=sg.dataset.k;let v=b.dataset.v;
    if(sg.dataset.multi){let a=C[k];if(k==="showOn"){if(v==="todas")a=C[k]=["todas"];else{a=C[k]=a.filter(x=>x!=="todas");const i=a.indexOf(v);if(i>=0)a.splice(i,1);else a.push(v);if(!a.length)C[k]=["todas"]}X.save();paintPan();paint(last);return}
      const i=a.indexOf(v);if(i>=0){if(a.length>1)a.splice(i,1)}else a.push(v)}else C[k]=k==="max"?+v:v;X.save();paintPan();seen=null;scan(true)}));
  pan.querySelectorAll(".gp-it").forEach(b=>b.onclick=()=>{try{X.active().kc.chart.scrollToTimestamp(+b.dataset.t,300)}catch(e){}});
  pan.querySelector('[data-a="scan"]').onclick=()=>{seen=null;scan(true)};
  pan.querySelector('[data-a="x"]').onclick=close;
  pan.querySelector('[data-a="min"]').onclick=()=>{C.min=!C.min;X.save();paintPan();place()};
  const h=pan.querySelector(".ci-h");h.onpointerdown=e=>{if(e.target.closest("button"))return;e.preventDefault();const r=pan.getBoundingClientRect(),dx=e.clientX-r.left,dy=e.clientY-r.top;try{h.setPointerCapture(e.pointerId)}catch(x){}pan.classList.add("moving");
    let q=0,ev0=null;h.onpointermove=ev=>{ev0=ev;if(q)return;q=requestAnimationFrame(()=>{q=0;C.x=Math.round(ev0.clientX-dx);C.y=Math.round(ev0.clientY-dy);place()})};
    h.onpointerup=h.onpointercancel=()=>{h.onpointermove=null;pan.classList.remove("moving");X.save()}}}
function place(){if(!pan)return;const C=cfg(),W=innerWidth,H=innerHeight,r=pan.getBoundingClientRect();const x=C.x==null?W-r.width-16:C.x,y=C.y==null?72:C.y;
  pan.style.left=Math.max(4,Math.min(W-Math.min(r.width,W)-4,x))+"px";pan.style.top=Math.max(4,Math.min(H-50,y))+"px"}
function open(){if(pan){close();return}pan=document.createElement("div");pan.className="ci-pan gp-pan";pan.setAttribute("role","dialog");pan.setAttribute("aria-label","Aviso de gap");(X.host()||document.body).appendChild(pan);paintPan();requestAnimationFrame(place)}
function close(){if(!pan)return;pan.remove();pan=null}
window.EAGGaps={init(ctx){X=ctx;cfg();loop();if(cfg().on)setTimeout(()=>scan(),2500);btn();addEventListener("resize",()=>requestAnimationFrame(place))},open,close,scan,cfg,_find:findGaps,_last:()=>last,_inject:(tk,L)=>{last[tk]=L;paint(last);pan&&paintPan()}};
})();
