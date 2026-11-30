/* Mercados de Bridge (Kynex) dentro de EAG Charts.
   Se "enchufa" al mismo canal de precios que usa Deriv: los pedidos de mercados que empiezan por KX_ se responden aquí con
   el mismo formato de Deriv, así TODO lo de los charts (velas, espejo, término de hora, spikes, gaps, Arte…) funciona igual.
   Cuidados para no ser bloqueados por Kynex (manual, "Límites de uso"):
   - El token NUNCA está en este código: el histórico va por /api/kynex (servidor) y solo un administrador recibe el token para el WebSocket.
   - Un solo WebSocket por pestaña; cambios de suscripción agrupados y como máximo 1 mensaje cada 1,5 s (límite: 30 cada 10 s).
   - Sin pings propios (el servidor hace el ping del protocolo). Reconexión 1, 2, 4… hasta 30 s con azar; si el token es rechazado
     o la IP bloqueada (token_revoked, banned, cierre inmediato repetido) se detiene y NO insiste. */
(function(){
const P="KX_";
const isKX=s=>typeof s==="string"&&s.startsWith(P);
const raw=s=>s.slice(P.length);
let ST={on:false,checked:false,why:"",syms:[],relay:null};
let authTok=async()=>null;
/* los gráficos que ya estaban en un mercado de Bridge al recargar piden velas antes de que cargue la lista: esperan aquí */
let doneRes;const initDone=new Promise(r=>doneRes=r);
const waitInit=()=>ST.checked&&!ST.loading?Promise.resolve():Promise.race([initDone,new Promise(r=>setTimeout(r,20000))]);
const DIG={};                         /* decimales por símbolo */
const LAST={};                        /* último precio por símbolo: {b,t} */
const TK={};                          /* ticks recientes por símbolo (para el gráfico de ticks) */

/* ---------- servidor propio ---------- */
async function api(q){const t=await authTok();const r=await fetch("/api/kynex?"+new URLSearchParams(q),{headers:t?{authorization:"Bearer "+t}:{}});
  const j=await r.json().catch(()=>({}));if(!r.ok){const e=new Error(j.message||j.error||("Error "+r.status));e.code=j.error;e.status=r.status;throw e}return j}

async function init(getTok){authTok=getTok||authTok;if(ST.checked&&!ST.loading)return ST;if(ST.loading)return initDone.then(()=>ST);ST.checked=true;ST.loading=true;
  try{const s=await api({r:"status"});ST.relay=s.relay||null;if(!s.token){ST.why="Falta KYNEX_TOKEN en Vercel.";return ST}
    const j=await api({r:"symbols"});ST.syms=(j.symbols||[]).filter(x=>!/\\(C & B Indices|V Indices)$/i.test(x.category||"")).filter(x=>!/^(boom|crash)(?![a-z])/i.test(x.symbol)&&!/^(boom|crash)(?![a-z])/i.test(x.description||"")).map(x=>{DIG[x.symbol]=+x.digits||2;return x});ST.on=ST.syms.length>0}
  catch(e){ST.why=e.message;ST.on=false}
  ST.loading=false;doneRes();return ST}

/* mercados en el formato de Deriv (active_symbols) */
/* familia de cada mercado (para los botones dentro de la pestaña Bridge) */
const famOf=c=>/Lion Mode/i.test(c)?"lion":/Synthetic/i.test(c)?"syn":/Stock/i.test(c)?"acc":/Crypto/i.test(c)?"cr":/Forex/i.test(c)?"fx":/Commodit/i.test(c)?"cm":"ix";
const nice=n=>String(n||"").replace(/\.+$/,"").replace(/\s+Idx$/," Idx");
function activeSymbols(){return ST.on?ST.syms.map(x=>{const cat=String(x.category||"Bridge").split("\\"),last=cat[cat.length-1],soon=/COMING SOON/i.test(x.category||"");
  /* los sintéticos propios tienen descripciones largas: se muestra su nombre (Bull400, VorteX20…); el resto, su descripción */
  const fam=famOf(x.category||""),dn=fam==="syn"||fam==="lion"||!x.description||x.description.length>40?nice(x.symbol):x.description;
  return{symbol:P+x.symbol,display_name:dn,
  market:"bridge",market_display_name:"Bridge",submarket:"bridge_"+fam,submarket_display_name:(soon?"Próximamente · ":"")+last,pip:+(Math.pow(10,-(+x.digits||2))).toFixed(+x.digits||2),exchange_is_open:1}}):[]}

/* ---------- histórico (velas) ---------- */
const HC=new Map();
async function bars(sym,g,from,to){const k=sym+"|"+g+"|"+from+"|"+to;const c=HC.get(k);if(c&&Date.now()-c.t<15000)return c.p;
  /* con relevo, el histórico sale de Railway (una sola puerta a Kynex, con fila y memoria para todos) */
  const p=(ST.relay?fetch(ST.relay.replace(/^wss:/,"https:").replace(/\/ws$/,"/bars")+"?"+new URLSearchParams({symbol:sym,g,from,to})).then(async r=>{const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.error||("Error "+r.status));return j}):api({r:"bars",symbol:sym,g,from,to})).then(j=>{if(j.digits!=null)DIG[sym]=+j.digits;return(j.candles||[]).map(a=>({epoch:a[0],open:a[1],high:a[2],low:a[3],close:a[4]}))});
  HC.set(k,{t:Date.now(),p});if(HC.size>60)HC.delete(HC.keys().next().value);p.catch(()=>HC.delete(k));return p}
async function history(req){const sym=raw(req.ticks_history),now=Math.floor(Date.now()/1000);
  if(req.style==="ticks"){const L=(TK[sym]||[]).slice(-(req.count||1000));
    if(L.length>=20)return{history:{prices:L.map(x=>x.b),times:L.map(x=>Math.floor(x.t/1000))},pip_size:DIG[sym]};
    /* Kynex no guarda ticks viejos: se arranca con los cierres de 1 minuto */
    const C=await bars(sym,60,now-6*3600,now);return{history:{prices:C.map(c=>c.close).concat(L.map(x=>x.b)),times:C.map(c=>c.epoch).concat(L.map(x=>Math.floor(x.t/1000)))},pip_size:DIG[sym]}}
  /* la lista de mercados pide la vela diaria de cada uno: con Bridge no se pide (serían cientos de pedidos); usa el precio en vivo */
  if(req.granularity>=86400&&(+req.count||0)<=2&&(req.end==="latest"||req.end==null)&&!req.start){const lp=LAST[sym];return{candles:lp?[{epoch:Math.floor(lp.t/1000/86400)*86400,open:lp.b,high:lp.b,low:lp.b,close:lp.b}]:[],pip_size:DIG[sym]}}
  const g=Math.max(60,Math.round((req.granularity||60)/60)*60);let end=req.end==="latest"||req.end==null?now:Math.min(now,+req.end);
  const cnt=Math.max(1,Math.min(5000,+req.count||500));let start=req.start&&+req.start>1?+req.start:end-cnt*g;
  /* minuto exacto (mejor caché) */
  end=req.end==="latest"||req.end==null?now:end;start=Math.floor(start/3600)*3600;
  let C=await bars(sym,g,start,Math.min(now,end));
  /* vela en curso con el último precio en vivo */
  const lp=LAST[sym];if(lp&&C.length&&(req.end==="latest"||req.end==null)){const k=C[C.length-1],bt=Math.floor(lp.t/1000/g)*g;if(bt===k.epoch){k.close=lp.b;k.high=Math.max(k.high,lp.b);k.low=Math.min(k.low,lp.b)}else if(bt>k.epoch)C.push({epoch:bt,open:k.close,high:Math.max(k.close,lp.b),low:Math.min(k.close,lp.b),close:lp.b})}
  if(req.start===1&&req.count===1)C=C.slice(0,1);else if(!req.start||req.adjust_start_time)C=C.slice(-cnt);
  return{candles:C,pip_size:DIG[sym]}}

/* ---------- en vivo (WebSocket de Kynex, solo administradores por ahora) ---------- */
let ws=null,wsTok=null,retry=0,stopLive=false,wantSyms=new Set(),sentSyms=new Set(),pendT=null,lastSend=0,openAt=0,quick=0,idleT=null;
const L_SUBS=new Map();               /* key → {sym, kind:"tick"|"candle", g, on, cur} */
function need(){const s=new Set();L_SUBS.forEach(x=>s.add(x.sym));return s}
function schedule(){clearTimeout(pendT);pendT=setTimeout(flush,Math.max(250,1500-(Date.now()-lastSend)))}
function flush(){wantSyms=need();
  if(!wantSyms.size){clearTimeout(idleT);idleT=setTimeout(()=>{if(!need().size&&ws){try{ws.close(1000)}catch(e){}ws=null;sentSyms=new Set()}},60000);return}
  if(!ws||ws.readyState>1){connect();return}if(ws.readyState!==1)return;
  const add=[...wantSyms].filter(s=>!sentSyms.has(s)),rm=[...sentSyms].filter(s=>!wantSyms.has(s));
  if(!add.length&&!rm.length)return;
  /* un solo mensaje: "set" reemplaza la suscripción entera */
  try{ws.send(JSON.stringify({op:"set",symbols:[...wantSyms].slice(0,2000)}));lastSend=Date.now();sentSyms=new Set(wantSyms)}catch(e){}}
async function connect(){if(stopLive||ws&&ws.readyState<=1)return;
  /* con relevo propio (Railway): todos se conectan ahí con su sesión; el token de Kynex nunca llega al navegador */
  if(ST.relay){const syms=[...need()];if(!syms.length)return;const jwt=await authTok();if(!jwt){later();return}
    try{ws=new WebSocket(ST.relay+"?"+new URLSearchParams({jwt,symbols:syms.join(",")}))}catch(e){later();return}
    openAt=Date.now();sentSyms=new Set(syms);lastSend=Date.now();
    ws.onopen=()=>{retry=0;quick=0};
    ws.onmessage=e=>{let m;try{m=JSON.parse(e.data)}catch(x){return}if(m.type==="tick")onTick(m);else if(m.type==="snapshot")(m.ticks||[]).forEach(onTick)};
    ws.onclose=ev=>{const fast=Date.now()-openAt<3000;ws=null;sentSyms=new Set();if(fast){if(++quick>=6){stopLive=true;note("No se pudo conectar al relevo de Bridge.");return}}else quick=0;if(!stopLive&&need().size)later()};
    ws.onerror=()=>{};return}
  if(!wsTok){try{wsTok=await api({r:"ws"})}catch(e){if(e.status===403||e.code==="sin_token"||e.code==="pausado"){stopLive=true;note("Bridge en vivo no disponible: "+e.message)}else later();return}}
  const syms=[...need()];if(!syms.length)return;
  try{ws=new WebSocket(wsTok.url+"?"+new URLSearchParams({token:wsTok.token,symbols:syms.join(",")}))}catch(e){later();return}
  openAt=Date.now();sentSyms=new Set(syms);lastSend=Date.now();
  ws.onopen=()=>{retry=0};
  ws.onmessage=e=>{let m;try{m=JSON.parse(e.data)}catch(x){return}
    if(m.type==="tick")onTick(m);
    else if(m.type==="snapshot")(m.ticks||[]).forEach(onTick);
    else if(m.type==="error"&&["token_revoked","banned"].includes(m.error)){stopLive=true;note(m.error==="banned"?"Kynex bloqueó la IP: se detuvo la conexión en vivo.":"El token de Kynex fue revocado.")}
    else if(m.type==="error"&&m.error==="rate_limited"){lastSend=Date.now()+10000}
    else if(m.type==="catalog_changed"){ST.checked=false}};
  ws.onclose=ev=>{const fast=Date.now()-openAt<3000;ws=null;sentSyms=new Set();
    /* 1006 al abrir = token rechazado o demasiadas conexiones: se detiene al primero (dos tokens inválidos bloquean la IP); al recargar se intenta de nuevo */
    if(fast&&ev.code===1006){quick++;if(quick>=1){stopLive=true;note("Kynex rechazó la conexión en vivo. Se detuvo para no bloquear la IP.");return}}else quick=0;
    if(stopLive||!need().size)return;later()};
  ws.onerror=()=>{}}
function later(){const wait=Math.min(30000,1000*2**retry++)*(0.8+Math.random()*0.4);setTimeout(()=>{if(!stopLive&&need().size)connect()},wait)}
function note(t){console.warn("[Bridge]",t);try{window.EAGN&&EAGN.notify({cat:"sistema",title:"Bridge",body:t})}catch(e){}}
function onTick(t){const s=t.s;if(!s)return;const b=+(t.b||t.l);if(!isFinite(b)||b<=0)return;const ts=+t.t||Date.now();LAST[s]={b,t:ts};
  const A=TK[s]||(TK[s]=[]);A.push({b,t:ts});if(A.length>1500)A.splice(0,A.length-1200);
  L_SUBS.forEach(x=>{if(x.sym!==s)return;try{
    if(x.kind==="tick")x.on({tick:{symbol:P+s,quote:b,epoch:Math.floor(ts/1000),pip_size:DIG[s]}});
    else{const g=x.g,bt=Math.floor(ts/1000/g)*g;let c=x.cur;if(!c||bt>c.open_time)c=x.cur={open_time:bt,open:c&&bt>c.open_time?c.close:b,high:b,low:b,close:b};
      if(bt<c.open_time)return;c.high=Math.max(c.high,b);c.low=Math.min(c.low,b);c.close=b;x.on({ohlc:{open_time:c.open_time,epoch:Math.floor(ts/1000),open:c.open,high:c.high,low:c.low,close:c.close,granularity:g,symbol:P+s}})}}catch(e){}})}
function sub(key,req,on,err){unsub(key);const tsym=req.ticks||req.ticks_history;const sym=raw(tsym);
  if(!ST.on){err&&err({message:"Bridge no disponible"});return}
  const x={sym,kind:req.ticks?"tick":"candle",g:Math.max(60,+req.granularity||60),on,cur:null};L_SUBS.set(key,x);
  /* la vela actual arranca con su histórico, para que máximo y mínimo salgan bien */
  if(x.kind==="candle")history({ticks_history:tsym,style:"candles",granularity:x.g,end:"latest",count:1}).then(m=>{const c=(m.candles||[])[0];if(c&&L_SUBS.get(key)===x&&(!x.cur||x.cur.open_time<=c.epoch)){x.cur={open_time:c.epoch,open:c.open,high:c.high,low:c.low,close:c.close};on({ohlc:Object.assign({epoch:c.epoch,granularity:x.g,symbol:tsym},x.cur)})}}).catch(()=>{});
  if(stopLive)return;schedule()}
function unsub(key){if(L_SUBS.delete(key))schedule()}

/* ---------- envoltura del canal de precios ---------- */
function wrap(feed){if(!feed||feed.__kx)return feed;const subs=new Set();
  const W={__kx:true,
    ask(o,ms){if(o&&isKX(o.ticks_history))return waitInit().then(()=>{if(!ST.on)throw new Error("Bridge no disponible");return history(o)});
      if(o&&o.active_symbols)return feed.ask(o,ms).then(m=>{if(ST.on&&m&&Array.isArray(m.active_symbols))m=Object.assign({},m,{active_symbols:m.active_symbols.concat(activeSymbols())});return m});
      return feed.ask(o,ms)},
    sub(key,req,on,err){const s=req&&(req.ticks||req.ticks_history);if(isKX(s)){subs.add(key);if(ST.on)return sub(key,req,on,err);waitInit().then(()=>{if(subs.has(key))sub(key,req,on,err)});return}return feed.sub(key,req,on,err)},
    unsub(key){if(subs.has(key)){subs.delete(key);return unsub(key)}return feed.unsub(key)},
    has(key){return subs.has(key)?L_SUBS.has(key):feed.has(key)},
    pause(){return feed.pause()},resume(){return feed.resume()},paused(){return feed.paused()}};
  return W}

window.EAGKynex={init,wrap,activeSymbols,isKX,state:()=>Object.assign({},ST,{live:!!ws&&ws.readyState===1,stopped:stopLive,subs:L_SUBS.size}),
  _tick:onTick /* pruebas */};
})();
