/* EAG Charts · Multimedia.
   Una ventana flotante para quien opera con una sola pantalla:
   - Video: pegas un enlace de YouTube (video, youtu.be, Shorts, live o lista) y lo ves encima del gráfico.
     Usa el reproductor oficial (youtube-nocookie); los anuncios que ponga YouTube no se pueden quitar.
   - Música: busca canciones y listas en Audius (API abierta y gratis, sin anuncios).
   - Radios: canales de SomaFM (radio por internet sin anuncios).
   La ventana se mueve, se agranda/achica en ancho y alto, se minimiza (sigue sonando) y se puede dejar
   semitransparente. Recuerda posición, tamaño, pestaña, volumen y lo último que viste/escuchaste.
   Cuando suena una alerta o un spike, la música baja un momento. */
(function(){
"use strict";
const KEY="eag_mm_v1",API="https://api.audius.co/v1",APP="EAGCharts";
const ld=()=>{try{return JSON.parse(localStorage.getItem(KEY)||"{}")||{}}catch(e){return{}}};
let S=Object.assign({tab:"musica",vol:70,op:0},ld());const sv=()=>{try{localStorage.setItem(KEY,JSON.stringify(S))}catch(e){}};
let win=null,toast=()=>{},au=null,Q=[],qi=-1,now=null,duck=null,LV=null,lvKey="";
const mob=()=>innerWidth<=760;
const esc=s=>String(s==null?"":s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const mmss=s=>{s=Math.max(0,Math.round(+s||0));const h=Math.floor(s/3600),m=Math.floor(s%3600/60),x=s%60;return(h?h+":"+String(m).padStart(2,"0"):m)+":"+String(x).padStart(2,"0")};

/* ---------- íconos (línea, como el resto de la plataforma) ---------- */
const I=(p,f)=>`<svg viewBox="0 0 24 24" width="16" height="16" fill="${f?"currentColor":"none"}" stroke="${f?"none":"currentColor"}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const IC={
  mm:I('<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>'),
  vid:I('<rect x="3" y="6" width="18" height="12" rx="2.5"/><path d="M10 9.5v5l4.5-2.5z" fill="currentColor" stroke="none"/>'),
  mus:I('<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>'),
  rad:I('<rect x="3" y="8" width="18" height="12" rx="2.5"/><path d="M7 8l10-4"/><circle cx="15.5" cy="14" r="2.5"/><path d="M6.5 12.5h4M6.5 15.5h4"/>'),
  min:I('<path d="M6 12h12"/>'),max:I('<rect x="5" y="6" width="14" height="12" rx="2"/>'),x:I('<path d="M6 6l12 12M18 6L6 18"/>'),
  op:I('<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor" stroke="none"/>'),
  play:I('<path d="M8 5v14l11-7z"/>',1),pause:I('<rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/>',1),
  next:I('<path d="M6 5v14l9-7z" fill="currentColor" stroke="none"/><path d="M18 5v14"/>'),prev:I('<path d="M18 5v14l-9-7z" fill="currentColor" stroke="none"/><path d="M6 5v14"/>'),
  vol:I('<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16.5 8.5a5 5 0 0 1 0 7"/>'),mute:I('<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M17 9l5 6M22 9l-5 6"/>'),
  eye:I('<path d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/><path d="M4 20L20 4"/>'),
  srch:I('<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>'),back:I('<path d="M15 6l-6 6 6 6"/>'),list:I('<path d="M4 6h12M4 12h12M4 18h8"/><path d="M18 14v6l3-3z" fill="currentColor" stroke="none"/>')
};

/* ---------- radios (SomaFM, sin anuncios) ---------- */
const RADIOS=[["groovesalad","Groove Salad","Chill y downtempo para concentrarte"],["fluid","Fluid","Hip-hop instrumental y beats"],["deepspaceone","Deep Space One","Ambient espacial, sin voces"],
  ["beatblender","Beat Blender","Deep house tranquilo"],["defcon","DEF CON Radio","Electrónica para enfocarse"],["secretagent","Secret Agent","Lounge con estilo"],
  ["dronezone","Drone Zone","Ambient profundo para leer el gráfico"],["lush","Lush","Voces suaves y electrónica"]];
const radioSrc=(id,n)=>`https://ice${n||1}.somafm.com/${id}-128-mp3`;

/* ---------- YouTube ---------- */
function ytEmbed(raw){let u;raw=String(raw||"").trim();if(!raw)return null;if(/^[\w-]{11}$/.test(raw))raw="https://youtu.be/"+raw;
  try{u=new URL(/^https?:/i.test(raw)?raw:"https://"+raw)}catch(e){return null}
  const h=u.hostname.replace(/^www\.|^m\.|^music\./,"");if(!/^(youtube\.com|youtu\.be|youtube-nocookie\.com)$/.test(h))return null;
  let id=null;const list=u.searchParams.get("list");
  if(h==="youtu.be")id=u.pathname.slice(1,12);else{const m=u.pathname.match(/^\/(?:shorts|live|embed|v)\/([\w-]{11})/);id=m?m[1]:u.searchParams.get("v")}
  if(id&&!/^[\w-]{11}$/.test(id))id=null;
  const tm=String(u.searchParams.get("t")||u.searchParams.get("start")||"").match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/);
  const start=tm?(+tm[1]||0)*3600+(+tm[2]||0)*60+(+tm[3]||0):0;
  const q=new URLSearchParams({autoplay:"1",playsinline:"1",rel:"0",modestbranding:"1"});if(start)q.set("start",String(start));
  if(id){if(list)q.set("list",list);return"https://www.youtube-nocookie.com/embed/"+id+"?"+q}
  if(list){q.set("list",list);return"https://www.youtube-nocookie.com/embed/videoseries?"+q}return null}

/* ---------- Audius ---------- */
async function aud(path,params){const q=new URLSearchParams(Object.assign({app_name:APP},params||{}));
  const r=await fetch(API+path+"?"+q,{headers:{Accept:"application/json"}});if(!r.ok)throw new Error("HTTP "+r.status);const j=await r.json();return j.data||[]}
const art=t=>{const a=t&&(t.artwork||t.cover_art_sizes||{});return(a&&(a["150x150"]||a["480x480"]))||""};
const trackSrc=t=>(t.stream&&t.stream.url)||`${API}/tracks/${encodeURIComponent(t.id)}/stream?app_name=${APP}`;
const playable=L=>(L||[]).filter(t=>t&&t.id&&t.is_streamable!==false&&!t.is_stream_gated);

/* ---------- reproductor de audio ---------- */
function ensureAudio(){if(au)return au;au=new Audio();au.preload="none";au.volume=(S.vol|0)/100;
  au.addEventListener("ended",()=>{if(now&&now.kind==="track")next()});
  au.addEventListener("error",()=>{if(!now)return;if(now.kind==="radio"&&!now.alt){now.alt=1;au.src=radioSrc(now.id,2);au.play().catch(()=>{});return}
    if(now.kind==="track"){toast("No se pudo reproducir esa canción. Paso a la siguiente.");next()}else{toast("La radio no responde ahora. Prueba otra.");paintNow()}});
  ["play","pause","playing","waiting"].forEach(ev=>au.addEventListener(ev,paintNow));
  au.addEventListener("timeupdate",paintTime);return au}
function playTrack(i){if(i<0||i>=Q.length)return;qi=i;const t=Q[i];ensureAudio();now={kind:"track",id:t.id,title:t.title,sub:t.user&&t.user.name,img:art(t),dur:t.duration};
  au.src=trackSrc(t);au.play().catch(()=>toast("Toca ▶ para empezar la música."));S.last={kind:"track",q:Q.slice(0,50).map(slim),i};sv();paintNow();paintList()}
const slim=t=>({id:t.id,title:t.title,duration:t.duration,user:{name:t.user&&t.user.name},artwork:{"150x150":art(t)},stream:t.stream&&t.stream.url?{url:t.stream.url}:undefined});
function playRadio(id){const r=RADIOS.find(x=>x[0]===id);if(!r)return;ensureAudio();Q=[];qi=-1;now={kind:"radio",id,title:r[1],sub:"Radio en vivo · SomaFM"};
  au.src=radioSrc(id,1);au.play().catch(()=>toast("Toca ▶ para empezar la radio."));S.last={kind:"radio",id};sv();paintNow();paintRadios()}
function toggle(){if(!au||!now){if(S.last&&S.last.kind==="radio")return playRadio(S.last.id);if(Q.length)return playTrack(Math.max(0,qi));return}
  au.paused?au.play().catch(()=>{}):au.pause()}
function next(){if(now&&now.kind==="track"&&Q.length)playTrack((qi+1)%Q.length)}
function prev(){if(now&&now.kind==="track"&&Q.length){if(au&&au.currentTime>4){au.currentTime=0;return}playTrack((qi-1+Q.length)%Q.length)}}
function setVol(v){S.vol=Math.max(0,Math.min(100,v|0));sv();if(au)au.volume=S.vol/100;const r=win&&win.querySelector(".mm-vol input");r&&(r.value=S.vol);
  const b=win&&win.querySelector("[data-mm=mute]");b&&(b.innerHTML=S.vol?IC.vol:IC.mute)}
/* la música baja un momento cuando suena una alerta, un spike o un aviso */
function duckNow(){if(!au||au.paused)return;au.volume=Math.min(au.volume,(S.vol/100)*.25);clearTimeout(duck);duck=setTimeout(()=>{if(au)au.volume=S.vol/100},2600)}
function hookDuck(){try{const N=window.EAGN;if(N&&N.play&&!N.play.__mm){const o=N.play;N.play=function(){duckNow();return o.apply(this,arguments)};N.play.__mm=1}}catch(e){}
  try{const o=window.__sndPlay;if(o&&!o.__mm){window.__sndPlay=function(){duckNow();return o.apply(this,arguments)};window.__sndPlay.__mm=1}}catch(e){}}

/* ---------- ventana ---------- */
const OPS=[1,.88,.65];
function geo(){const W=innerWidth,H=innerHeight;
  const w=mob()?W-16:Math.max(300,Math.min(W-16,S.w||470)),h=mob()?Math.min(H*.6,S.h||420):Math.max(240,Math.min(H-80,S.h||460));
  return{w,h,x:mob()?8:(S.x!=null?S.x:W-w-24),y:mob()?Math.max(60,H-h-150):(S.y!=null?S.y:Math.max(70,H-h-60))}}
function place(){if(!win)return;if(win.classList.contains("mm-hid")){clamp();return}const g=geo();if(win.classList.contains("mm-mini")){win.style.width=win.style.height="";}else{win.style.width=g.w+"px";win.style.height=g.h+"px"}
  win.style.left=g.x+"px";win.style.top=g.y+"px";clamp()}
function clamp(){const r=win.getBoundingClientRect();win.style.left=Math.max(4,Math.min(innerWidth-Math.min(r.width,innerWidth-8)-4,r.left))+"px";win.style.top=Math.max(4,Math.min(innerHeight-48,r.top))+"px"}
function saveGeo(){if(win.classList.contains("mm-hid"))return;const r=win.getBoundingClientRect();S.x=Math.round(r.left);S.y=Math.round(r.top);if(!win.classList.contains("mm-mini")&&!mob()){S.w=Math.round(r.width);S.h=Math.round(r.height)}sv()}
function drag(h,fn){h.addEventListener("pointerdown",e=>{if(e.button!==0||e.target.closest("button,input,a,select,label,[data-tab]"))return;e.preventDefault();
  const r=win.getBoundingClientRect(),sx=e.clientX,sy=e.clientY;let moved=false;win.classList.add("mm-drag");
  const mv=ev=>{moved=true;fn(ev,sx,sy,r)},up=()=>{win.classList.remove("mm-drag");removeEventListener("pointermove",mv);removeEventListener("pointerup",up);removeEventListener("pointercancel",up);if(moved){clamp();saveGeo()}};
  addEventListener("pointermove",mv);addEventListener("pointerup",up);addEventListener("pointercancel",up)})}
function applyOp(){const o=OPS[(S.op|0)%OPS.length];win.style.setProperty("--mm-op",o);const b=win.querySelector("[data-mm=op]");if(b){b.title="Transparencia: "+Math.round(o*100)+" % (toca para cambiar)";b.setAttribute("aria-label",b.title)}}

function build(){
  win=document.createElement("div");win.className="mm-win";win.setAttribute("role","dialog");win.setAttribute("aria-label","Multimedia");
  win.innerHTML=`
  <div class="mm-bar" title="Arrastra para mover">
    <span class="mm-logo">${IC.mm}</span><b class="mm-tt">Multimedia</b>
    <nav class="mm-tabs" role="tablist">
      <button role="tab" data-tab="live" title="En vivo" aria-label="En vivo" class="mm-tlive" hidden><i class="mm-dot"></i><span>En vivo</span></button>
      <button role="tab" data-tab="video" title="Video" aria-label="Video">${IC.vid}<span>Video</span></button>
      <button role="tab" data-tab="musica" title="Música" aria-label="Música">${IC.mus}<span>Música</span></button>
      <button role="tab" data-tab="radios" title="Radios" aria-label="Radios">${IC.rad}<span>Radios</span></button>
    </nav>
    <span class="mm-sp"></span>
    <button class="mm-ib" data-mm="op">${IC.op}</button>
    <button class="mm-ib" data-mm="hide" aria-label="Esconder" title="Esconder (sigue sonando): queda una burbujita">${IC.eye}</button>
    <button class="mm-ib" data-mm="min" aria-label="Minimizar" title="Minimizar (sigue sonando)">${IC.min}</button>
    <button class="mm-ib" data-mm="x" aria-label="Cerrar" title="Cerrar">${IC.x}</button>
  </div>
  <div class="mm-body">
    <section class="mm-pane" data-pane="live"><div class="mm-lv"></div></section>
    <section class="mm-pane" data-pane="video">
      <form class="mm-row mm-yt"><input type="url" inputmode="url" placeholder="Pega aquí el enlace de YouTube" aria-label="Enlace de YouTube" autocomplete="off"><button class="mm-go" type="submit">Ver</button></form>
      <div class="mm-stage"><div class="mm-empty"><b>Mira videos mientras operas</b><span>Pega el enlace de un video, un live, un Short o una lista de YouTube.</span><small>Los anuncios de YouTube pueden salir: son de YouTube y no se pueden quitar.</small></div><div class="mm-frame" hidden></div></div>
    </section>
    <section class="mm-pane" data-pane="musica">
      <form class="mm-row mm-q"><span class="mm-qi">${IC.srch}</span><input type="search" placeholder="Busca canciones, artistas o listas" aria-label="Buscar música" autocomplete="off">
        <select aria-label="Qué buscar"><option value="tracks">Canciones</option><option value="playlists">Listas</option></select></form>
      <div class="mm-chips">${[["lofi","Lo-fi"],["chill","Chill"],["electronic","Electrónica"],["hip hop","Hip-hop"],["house","House"],["instrumental","Instrumental"],["focus","Concentración"]].map(([q,l])=>`<button data-q="${q}">${l}</button>`).join("")}</div>
      <div class="mm-list" aria-live="polite"></div>
      <p class="mm-cred">Música de artistas independientes en <a href="https://audius.co" target="_blank" rel="noopener">Audius</a>, gratis y sin anuncios.</p>
    </section>
    <section class="mm-pane" data-pane="radios">
      <div class="mm-radios"></div>
      <p class="mm-cred">Radios de <a href="https://somafm.com" target="_blank" rel="noopener">SomaFM</a>, sin anuncios y sostenidas por sus oyentes.</p>
    </section>
  </div>
  <div class="mm-player">
    <span class="mm-art"></span>
    <span class="mm-meta"><b class="mm-ttl">Nada sonando</b><small class="mm-sub">Elige una canción o una radio</small><span class="mm-prog"><i></i></span></span>
    <button class="mm-ib" data-mm="prev" aria-label="Anterior">${IC.prev}</button>
    <button class="mm-ib mm-pp" data-mm="pp" aria-label="Reproducir">${IC.play}</button>
    <button class="mm-ib" data-mm="next" aria-label="Siguiente">${IC.next}</button>
    <button class="mm-ib mm-hide2" data-mm="hide2" aria-label="Esconder" title="Esconder (sigue sonando)">${IC.eye}</button>
    <span class="mm-vol"><button class="mm-ib" data-mm="mute" aria-label="Silenciar">${IC.vol}</button><input type="range" min="0" max="100" aria-label="Volumen"></span>
  </div>
  <button class="mm-bub" aria-label="Abrir Multimedia" title="Multimedia: toca para abrir · arrastra para mover">${IC.mm}</button>
  <span class="mm-rs" aria-hidden="true" title="Arrastra para cambiar el tamaño"></span><span class="mm-rs mm-rsl" aria-hidden="true" title="Arrastra para cambiar el tamaño"></span>`;
  document.body.appendChild(win);
  const $=s=>win.querySelector(s);
  win.querySelectorAll("[data-tab]").forEach(b=>b.onclick=()=>setTab(b.dataset.tab));
  $("[data-mm=x]").onclick=close;$("[data-mm=min]").onclick=()=>setMini(!win.classList.contains("mm-mini"));
  $("[data-mm=op]").onclick=()=>{S.op=((S.op|0)+1)%OPS.length;sv();applyOp()};
  $("[data-mm=hide]").onclick=()=>setHid(true);$("[data-mm=hide2]").onclick=()=>setHid(true);
  /* la burbuja: toca para abrir, arrastra para moverla */
  const bub=$(".mm-bub");let bMoved=false;
  bub.addEventListener("pointerdown",e=>{if(e.button!==0)return;e.preventDefault();const r=win.getBoundingClientRect(),sx=e.clientX,sy=e.clientY;bMoved=false;
    const mv=ev=>{if(Math.hypot(ev.clientX-sx,ev.clientY-sy)>4)bMoved=true;if(!bMoved)return;win.style.left=(r.left+ev.clientX-sx)+"px";win.style.top=(r.top+ev.clientY-sy)+"px"};
    const up=()=>{removeEventListener("pointermove",mv);removeEventListener("pointerup",up);removeEventListener("pointercancel",up);if(bMoved){clamp();S.bx=parseFloat(win.style.left);S.by=parseFloat(win.style.top);sv()}else setHid(false)};
    addEventListener("pointermove",mv);addEventListener("pointerup",up);addEventListener("pointercancel",up)});
  $("[data-mm=pp]").onclick=toggle;$("[data-mm=next]").onclick=next;$("[data-mm=prev]").onclick=prev;
  $("[data-mm=mute]").onclick=()=>{if(S.vol){S.pv=S.vol;setVol(0)}else setVol(S.pv||70)};
  $(".mm-vol input").oninput=e=>setVol(+e.target.value);
  const yi=$(".mm-yt input");$(".mm-yt").onsubmit=e=>{e.preventDefault();loadVideo(yi.value)};
  yi.addEventListener("paste",()=>setTimeout(()=>{if(ytEmbed(yi.value))loadVideo(yi.value)},0));
  const qIn=$(".mm-q input"),qs=$(".mm-q select");qs.value=S.kind||"tracks";
  $(".mm-q").onsubmit=e=>{e.preventDefault();search(qIn.value,qs.value);qIn.blur()};qs.onchange=()=>{S.kind=qs.value;sv();if(qIn.value.trim())search(qIn.value,qs.value)};
  win.querySelectorAll("[data-q]").forEach(b=>b.onclick=()=>{qIn.value=b.textContent;search(b.dataset.q,qs.value)});
  $(".mm-tt").ondblclick=()=>setMini(false);
  win.addEventListener("dblclick",e=>{if(win.classList.contains("mm-mini")&&!e.target.closest("button,input"))setMini(false)});
  drag($(".mm-bar"),(ev,sx,sy,r)=>{win.style.left=(r.left+ev.clientX-sx)+"px";win.style.top=(r.top+ev.clientY-sy)+"px"});
  drag($(".mm-player"),(ev,sx,sy,r)=>{if(!win.classList.contains("mm-mini"))return;win.style.left=(r.left+ev.clientX-sx)+"px";win.style.top=(r.top+ev.clientY-sy)+"px"});
  drag($(".mm-rsl"),(ev,sx,sy,r)=>{const w=Math.max(300,Math.min(r.right-4,r.width-(ev.clientX-sx)));win.style.width=w+"px";win.style.left=(r.right-w)+"px";
    win.style.height=Math.max(240,Math.min(innerHeight-r.top-4,r.height+ev.clientY-sy))+"px"});
  drag($(".mm-rs:not(.mm-rsl)"),(ev,sx,sy,r)=>{win.style.width=Math.max(300,Math.min(innerWidth-r.left-4,r.width+ev.clientX-sx))+"px";win.style.height=Math.max(240,Math.min(innerHeight-r.top-4,r.height+ev.clientY-sy))+"px"});
  addEventListener("resize",()=>{if(win&&win.isConnected)place()});
  /* según el ancho: primero se esconde el título y luego los nombres de las pestañas (quedan los íconos) */
  try{new ResizeObserver(()=>{if(!win)return;const w=win.getBoundingClientRect().width;const lv=!!(LV&&LV.is_live);win.classList.toggle("mm-n1",w<(lv?600:520));win.classList.toggle("mm-n2",w<(lv?580:430))}).observe(win)}catch(e){}
  setVol(S.vol);applyOp();place();paintRadios();paintNow();
  if(S.url){yi.value=S.url;loadVideo(S.url,true)}
  if(S.last&&S.last.kind==="track"&&S.last.q){Q=S.last.q;qi=S.last.i|0;paintList("Lo último que escuchaste")}
  else trending();
  paintLive(true);setTab(S.tab==="live"&&!(LV&&LV.is_live)?"musica":(S.tab||"musica"));hookDuck()}

/* ---------- directo de Nicolás ---------- */
function ytId(raw){try{const u=new URL(raw);const h=u.hostname.replace(/^www\.|^m\./,"");if(h==="youtu.be")return u.pathname.slice(1,12);
  const m=u.pathname.match(/^\/(?:live|embed|shorts)\/([\w-]{11})/);return m?m[1]:(u.searchParams.get("v")||"")}catch(e){return""}}
function paintLive(force){if(!win)return;const tab=win.querySelector(".mm-tlive"),on=!!(LV&&LV.is_live);tab.hidden=!on;
  if(!on&&S.tab==="live")setTab("musica");
  const k=on?[LV.started_at,LV.title,LV.youtube_url,LV.tiktok_url].join("|"):"off";if(k===lvKey&&!force)return;lvKey=k;
  const box=win.querySelector(".mm-lv");if(!on){box.innerHTML=`<p class="mm-load">No hay directo en este momento. Te aviso cuando empiece.</p>`;return}
  const id=LV.youtube_url?ytId(LV.youtube_url):"",src=LV.youtube_url?ytEmbed(LV.youtube_url):null,tk=LV.tiktok_url||"https://www.tiktok.com/@el_arte_grafico/live";
  box.innerHTML=`<div class="mm-lvh"><span class="mm-live">EN VIVO</span><b>${esc(LV.title||"Nicolás está en vivo")}</b></div>
    <a class="mm-tk" href="${esc(tk)}" target="_blank" rel="noopener"><span>Ver y escribir en TikTok</span><small>TikTok no deja mostrar sus directos dentro de otras páginas: se abre en la app.</small></a>
    ${src?`<div class="mm-lvg"><div class="mm-stage mm-lvv"><div class="mm-frame"><iframe src="${src}" title="Directo en YouTube" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div></div>
      ${id?`<div class="mm-chat"><iframe src="https://www.youtube.com/live_chat?v=${encodeURIComponent(id)}&embed_domain=${encodeURIComponent(location.hostname)}" title="Chat del directo en YouTube"></iframe><small>Para escribir, inicia sesión en YouTube.</small></div>`:""}</div>`:""}`;
  if(src&&au&&!au.paused){au.pause();toast("Pausé la música para que escuches el directo.")}}
function setLive(L){LV=L;paintLive();if(win){const w=win.getBoundingClientRect().width,lv=!!(L&&L.is_live);win.classList.toggle("mm-n1",w<(lv?600:520));win.classList.toggle("mm-n2",w<(lv?580:430))}}
function setTab(t){S.tab=t;sv();win.querySelectorAll("[data-tab]").forEach(b=>{const on=b.dataset.tab===t;b.classList.toggle("on",on);b.setAttribute("aria-selected",on)});
  win.querySelectorAll(".mm-pane").forEach(p=>p.hidden=p.dataset.pane!==t);win.classList.toggle("mm-isvid",t==="video"||t==="live")}
function setHid(v){if(!win)return;if(v){const r=win.getBoundingClientRect();if(!win.classList.contains("mm-hid")){S.gx=Math.round(r.left);S.gy=Math.round(r.top)}}
  win.classList.toggle("mm-hid",v);S.hid=v;sv();
  if(v){const bx=S.bx!=null?S.bx:innerWidth-60,by=S.by!=null?S.by:Math.max(70,(S.gy||120));win.style.width=win.style.height="";win.style.left=bx+"px";win.style.top=by+"px";clamp()}
  else{if(S.gx!=null){S.x=S.gx;S.y=S.gy}place()}}
function setMini(v){win.classList.toggle("mm-mini",v);S.mini=v;sv();const b=win.querySelector("[data-mm=min]");b.innerHTML=v?IC.max:IC.min;
  b.setAttribute("aria-label",v?"Abrir":"Minimizar");b.title=v?"Abrir la ventana":"Minimizar (sigue sonando)";place()}

function loadVideo(raw,quiet){const src=ytEmbed(raw),f=win.querySelector(".mm-frame"),e=win.querySelector(".mm-empty");
  if(!src){if(!quiet)toast("Ese enlace no es de YouTube. En el video toca Compartir → Copiar enlace y pégalo aquí.");return}
  S.url=raw;sv();e.hidden=true;f.hidden=false;
  f.innerHTML=`<iframe src="${src}" title="Video de YouTube" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>`;
  if(au&&!au.paused&&!quiet){au.pause();toast("Pausé la música para que escuches el video.")}}

let reqN=0;
async function search(q,kind){q=String(q||"").trim();if(!q)return trending();const n=++reqN,L=win.querySelector(".mm-list");L.innerHTML=`<p class="mm-load">Buscando «${esc(q)}»…</p>`;
  try{if(kind==="playlists"){const P=await aud("/playlists/search",{query:q,limit:"20"});if(n!==reqN)return;paintPlaylists(P,q)}
    else{const T=playable(await aud("/tracks/search",{query:q,limit:"40"}));if(n!==reqN)return;Q=T;qi=now&&now.kind==="track"?Q.findIndex(t=>t.id===now.id):-1;paintList(T.length?"":`No encontré canciones para «${q}». Prueba con otra palabra.`)}}
  catch(e){if(n===reqN)L.innerHTML=`<p class="mm-load">No pude conectar con Audius. Revisa tu internet e inténtalo otra vez.</p>`}}
async function trending(){const n=++reqN,L=win.querySelector(".mm-list");L.innerHTML=`<p class="mm-load">Cargando lo más escuchado…</p>`;
  try{const T=playable(await aud("/tracks/trending",{limit:"30"}));if(n!==reqN)return;Q=T;qi=-1;paintList("Lo más escuchado ahora")}
  catch(e){if(n===reqN)L.innerHTML=`<p class="mm-load">No pude cargar la música. Revisa tu internet.</p>`}}
async function openPlaylist(id,name){const n=++reqN,L=win.querySelector(".mm-list");L.innerHTML=`<p class="mm-load">Abriendo la lista…</p>`;
  try{const T=playable(await aud("/playlists/"+encodeURIComponent(id)+"/tracks"));if(n!==reqN)return;Q=T;qi=-1;paintList(T.length?"":"Esta lista no tiene canciones disponibles.",name)}
  catch(e){if(n===reqN)L.innerHTML=`<p class="mm-load">No pude abrir la lista.</p>`}}

function paintList(msg,back){if(!win)return;const L=win.querySelector(".mm-list");if(!L)return;
  const head=back?`<button class="mm-back">${IC.back}<span>${esc(back)}</span></button>`:(msg&&Q.length?`<p class="mm-h">${esc(msg)}</p>`:"");
  L.innerHTML=head+(Q.length?Q.map((t,i)=>`<button class="mm-it${now&&now.kind==="track"&&now.id===t.id?" on":""}" data-i="${i}">
      <span class="mm-th">${art(t)?`<img src="${esc(art(t))}" alt="" loading="lazy">`:IC.mus}</span>
      <span class="mm-tx"><b>${esc(t.title)}</b><small>${esc(t.user&&t.user.name)}</small></span><span class="mm-d">${mmss(t.duration)}</span></button>`).join(""):(msg&&!back?`<p class="mm-load">${esc(msg)}</p>`:msg?`<p class="mm-load">${esc(msg)}</p>`:""));
  L.querySelectorAll("[data-i]").forEach(b=>b.onclick=()=>playTrack(+b.dataset.i));
  const bk=L.querySelector(".mm-back");bk&&(bk.onclick=()=>{const qi2=win.querySelector(".mm-q input");search(qi2.value||"",win.querySelector(".mm-q select").value)})}
function paintPlaylists(P,q){const L=win.querySelector(".mm-list");P=(P||[]).filter(p=>p&&p.id);
  L.innerHTML=P.length?`<p class="mm-h">Listas para «${esc(q)}»</p>`+P.map(p=>`<button class="mm-it" data-p="${esc(p.id)}" data-n="${esc(p.playlist_name)}">
      <span class="mm-th">${art(p)?`<img src="${esc(art(p))}" alt="" loading="lazy">`:IC.list}</span>
      <span class="mm-tx"><b>${esc(p.playlist_name)}</b><small>${esc(p.user&&p.user.name)}${p.track_count?" · "+p.track_count+" canciones":""}</small></span><span class="mm-d">${IC.list}</span></button>`).join(""):`<p class="mm-load">No encontré listas para «${esc(q)}».</p>`;
  L.querySelectorAll("[data-p]").forEach(b=>b.onclick=()=>openPlaylist(b.dataset.p,b.dataset.n))}
function paintRadios(){const R=win&&win.querySelector(".mm-radios");if(!R)return;
  R.innerHTML=RADIOS.map(([id,n,d])=>`<button class="mm-rd${now&&now.kind==="radio"&&now.id===id?" on":""}" data-r="${id}"><span class="mm-rdi">${IC.rad}</span><span class="mm-tx"><b>${esc(n)}</b><small>${esc(d)}</small></span>${now&&now.kind==="radio"&&now.id===id?'<span class="mm-live">EN VIVO</span>':""}</button>`).join("");
  R.querySelectorAll("[data-r]").forEach(b=>b.onclick=()=>playRadio(b.dataset.r))}
function paintNow(){if(!win)return;const p=win.querySelector(".mm-player"),playing=!!(au&&!au.paused&&now);
  win.querySelector(".mm-ttl").textContent=now?now.title:"Nada sonando";win.querySelector(".mm-sub").textContent=now?(now.sub||""):"Elige una canción o una radio";
  const a=win.querySelector(".mm-art");a.innerHTML=now&&now.img?`<img src="${esc(now.img)}" alt="">`:(now&&now.kind==="radio"?IC.rad:IC.mus);
  const pp=win.querySelector("[data-mm=pp]");pp.innerHTML=playing?IC.pause:IC.play;pp.setAttribute("aria-label",playing?"Pausar":"Reproducir");
  const isT=now&&now.kind==="track";win.querySelector("[data-mm=prev]").disabled=!isT;win.querySelector("[data-mm=next]").disabled=!isT;
  p.classList.toggle("mm-on",playing);win.classList.toggle("mm-playing",playing);win.querySelector(".mm-bub").title=(playing&&now?"Sonando: "+now.title+" · ":"Multimedia: ")+"toca para abrir · arrastra para mover";
  win.querySelectorAll(".mm-it[data-i]").forEach(b=>b.classList.toggle("on",!!(isT&&Q[+b.dataset.i]&&Q[+b.dataset.i].id===now.id)))}
function paintTime(){if(!win||!au)return;const i=win.querySelector(".mm-prog i");const d=au.duration;i.style.width=(isFinite(d)&&d>0?Math.min(100,au.currentTime/d*100):0)+"%"}

function open(tab){if(!win||!win.isConnected)build();S.open=true;sv();if(win.classList.contains("mm-hid"))setHid(false);setMini(false);if(tab==="live"&&LV&&LV.is_live){paintLive();setTab("live")}else if(tab&&tab!=="live")setTab(tab)}
function close(){if(!win)return;lvKey="";if(au){au.pause();au.removeAttribute("src");try{au.load()}catch(e){}}now=null;
  const f=win.querySelector(".mm-frame");f&&(f.innerHTML="");win.remove();win=null;S.open=false;sv()}
window.EAGMultimedia={init(o){toast=(o&&o.toast)||toast;hookDuck();setTimeout(hookDuck,3000);if(S.open){build();if(S.mini)setMini(true);if(S.hid)setHid(true)}},
  open,close,setLive,toggle:()=>win&&win.isConnected?close():open(),isOpen:()=>!!(win&&win.isConnected),_yt:ytEmbed};
})();
