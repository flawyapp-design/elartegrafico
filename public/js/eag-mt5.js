/* EAG Charts · Operar en MetaTrader 5 con el EA "EAG Bridge" — solo administradores (en prueba).
   - El EA corre en tu MT5 y cada segundo manda a Supabase la cuenta, posiciones, órdenes y cotizaciones,
     y recoge las órdenes que mandes desde aquí (mt5_ea_sync). Este panel lee con mt5_panel_poll y ordena con mt5_panel_command.
   - Una orden que MT5 no recoge en 15 s se descarta: nunca se ejecuta una entrada vieja.
   - Mercado y pendientes (límite/stop según el precio), SL/TP en puntos o precio, break even, cierre parcial y total.
   - Las posiciones y órdenes salen como líneas en el gráfico; arrastra para poner o mover el SL/TP. */
(function(){
"use strict";
const LS_ACC="eag_mt5_acc",LS_MAP="eag_mt5_map",LS_UI="eag_mt5_ui";
const ls={get:(k,d)=>{try{const v=localStorage.getItem(k);return v==null?d:JSON.parse(v)}catch(e){return d}},set:(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}};
const norm=s=>String(s||"").toLowerCase().replace(/[^a-z0-9]/g,"");
const FINAL={done:1,error:1,expired:1,unknown:1};

let S=null,host=null,pollT=null,st=null,accs=[],tokInfo=null,newTok="",lastErr="",busy=false,confirmAsk=null,polling=false,openedOnce=false;
let account=ls.get(LS_ACC,null),manualPick=0;
const cmds={},waiters={},watched={},map=ls.get(LS_MAP,{});
const ui=Object.assign({type:"market",unit:"pts",lot:null,sl:"",tp:"",price:""},ls.get(LS_UI,{}),{sl:"",tp:"",price:""});
const saveUi=()=>ls.set(LS_UI,{type:ui.type,unit:ui.unit,lot:ui.lot});
const API=()=>window.AGAPI;
const esc=s=>S?S.esc(s):String(s);
const cur=()=>(st&&st.account&&st.account.currency)||"USD";
const money=v=>S?S.money(v,cur()):String(v);
const toast=t=>S&&S.toast(t);
const online=()=>!!(st&&st.online);

/* ---------- símbolos: el nombre del gráfico (ej. "Boom 1000 Index") es el mismo de MT5 en Deriv; se puede cambiar a mano ---------- */
function chartName(){try{const o=S.O.cur()||{};return o.name||o.sym||""}catch(e){return""}}
const mtSym=()=>{const t=S.symNow();return map[t]||chartName()||t};
const symInfo=n=>st&&(st.symbols||[]).find(x=>x.symbol===n||norm(x.symbol)===norm(n))||null;
/* posición de MT5 → ticker del gráfico (para dibujar sus líneas) */
function tickerOf(mt){const t=S.symNow();if(mtSym()===mt||norm(mtSym())===norm(mt))return t;
  for(const k in map)if(map[k]===mt)return k;
  try{const L=S.O.syms()||[];const f=L.find(x=>norm(x.name||x.display_name||x.shortName)===norm(mt)||norm(x.ticker||x.symbol)===norm(mt));if(f)return f.ticker||f.symbol}catch(e){}
  return mt}
const decOf=n=>{const i=symInfo(n);return i&&i.digits!=null?+i.digits:2};
const fmtP=(v,n)=>(+v).toFixed(decOf(n));
/* dinero por mover el precio: (Δprecio / tick_size) × tick_value × lotes */
function pnlFor(sym,diff,vol){const i=symInfo(sym);if(!i||!(+i.tick_size>0))return null;return diff/(+i.tick_size)*(+i.tick_value)*vol}

/* ---------- red ---------- */
async function poll(){if(polling)return;polling=true;
  try{const r=await API().mt5Poll(account);accs=r.accounts||[];tokInfo=r.token||null;
    if(r.state&&(!account||String(r.state.login)===String(account)))st=r.state;else if(!r.state)st=null;
    if(!account&&st){account=String(st.login);ls.set(LS_ACC,account)}
    {const me=accs.find(x=>String(x.login)===String(account)),on=accs.filter(x=>x.online);
     if(on.length===1&&(!me||!me.online)&&!manualPick&&String(on[0].login)!==String(account)){account=String(on[0].login);ls.set(LS_ACC,account);st=null;toast("MT5: cambié a la cuenta conectada "+account)}}
    (r.commands||[]).forEach(c=>{const prev=cmds[c.id];cmds[c.id]=c;if(FINAL[c.status]&&(!prev||!FINAL[prev.status])&&waiters[c.id]){const w=waiters[c.id];delete waiters[c.id];w(c)}});
    lastErr="";ensureWatch()}
  catch(e){lastErr=e.message||"Sin conexión"}
  finally{polling=false;try{mtNotes()}catch(e){}paint();paintQT();autoTB();paintTB();S.syncLinesSoon()}}
/* la terminal abajo sale sola cuando MT5 está conectado y se quita cuando se desconecta (si la ocultas, no vuelve a salir en esta sesión) */
let tbAuto=false;
function autoTB(){if(!S||!(S.O&&S.O.admin))return;const on=online();
  if(on&&!tbUserHid&&(!tb||tb.hidden)){tbAuto=true;openTB(true)}
  else if(!on&&tb&&!tb.hidden&&(tbAuto||G.tb.dock)){tb.hidden=true;dockApply()}}
/* avisos de MT5: operación abierta / cerrada (con SL o TP), orden pendiente que se activó, y si el EA se desconecta o vuelve */
let nPrev=null,nOn=null,nPend={},nLogin=null;
function mtNotes(){const N=window.EAGN;if(!N||!st)return;if(String(st.login)!==nLogin){nLogin=String(st.login);nPrev=null;nOn=null;nPend={}}const fmt=v=>(v>=0?"+":"−")+"$"+Math.abs(+v).toFixed(2);
  const P={};(st.positions||[]).forEach(p=>P[p.ticket]=p);const on=!!st.online;
  if(nOn!==null&&on!==nOn)N.notify({cat:"sistema",title:on?"MT5 conectado":"MT5 se desconectó",body:on?`Cuenta ${st.login} en línea`:"Revisa que MT5 esté abierto y el EA con Algo Trading activado",tone:on?"ok":"bad",sound:on?"ding":"error",important:!on,key:"mt5on-"+on});
  nOn=on;
  if(nPrev){Object.keys(P).forEach(t=>{if(!nPrev[t]){const p=P[t];N.notify({cat:"trade",title:`MT5: ${p.type==="sell"?"venta":"compra"} abierta`,body:`${p.symbol} · ${S.fmtLot(p.volume)} lotes a ${p.open_price}`,sound:"moneda",key:"mt5o-"+t})}});
    Object.keys(nPrev).forEach(t=>{if(P[t])return;nPend[t]={p:nPrev[t],at:Date.now()}})}
  /* el resultado real llega en el historial: se espera hasta 20 s para leerlo */
  Object.keys(nPend).forEach(t=>{const x=nPend[t],p=x.p;const d=(st.history||[]).find(h=>String(h.position)===String(t));
    if(!d&&Date.now()-x.at<20000)return;delete nPend[t];
    const pr=d?(+d.profit||0)+(+d.commission||0)+(+d.swap||0):(+p.profit||0)+(+p.swap||0),cp=d?+d.price:null,tol=Math.abs(+p.open_price)*0.00005+1e-9;
    const why=cp!=null&&+p.tp>0&&Math.abs(cp-p.tp)<=Math.max(tol,Math.abs(p.tp-p.open_price)*0.02)?"Take profit":cp!=null&&+p.sl>0&&Math.abs(cp-p.sl)<=Math.max(tol,Math.abs(p.sl-p.open_price)*0.02)?"Stop loss":"";
    N.notify({cat:"trade",title:`MT5: ${why?why+" · ":""}${pr>=0?"ganaste":"perdiste"} ${fmt(pr).replace(/^[+−]/,"")}`,body:`${p.symbol} · ${p.type==="sell"?"venta":"compra"} ${S.fmtLot(p.volume)} cerrada${cp!=null?" en "+cp:""}`,tone:pr>=0?"ok":"bad",sound:pr>=0?"exito":"error",important:true,key:"mt5c-"+t})});
  nPrev=P}
function schedule(){clearTimeout(pollT);if(OFF())return;const fast=(S&&S.isOpen()&&S.cfg.broker==="mt5")||qtVisible()||(G.tb.open&&!G.tb.min);
  pollT=setTimeout(async()=>{await poll();schedule()},fast?1000:(st&&((st.positions||[]).length||(st.orders||[]).length)?2500:8000))}
async function send(action,params,quiet){
  let r;try{r=await API().mt5Cmd(Object.assign({action,account},params||{}))}catch(e){toast(e.message);return{ok:false,msg:e.message}}
  if(!r||!r.ok){toast((r&&r.error)||"No se pudo enviar");return{ok:false,msg:r&&r.error}}
  const c=r.command;cmds[c.id]=c;paintLog();clearTimeout(pollT);setTimeout(()=>{poll().then(schedule)},300);
  const fin=await new Promise(res=>{waiters[c.id]=res;setTimeout(()=>{if(waiters[c.id]){delete waiters[c.id];res(Object.assign({},cmds[c.id]||c,{status:"unknown"}))}},20000)});
  const msg=(fin.result&&fin.result.msg)||({done:"Listo",expired:"Expiró: MT5 no la recogió",unknown:"Sin confirmación de MT5"})[fin.status]||fin.status;
  if(!quiet)toast((fin.status==="done"?"MT5: ":"MT5 ✗ ")+msg);paintLog();return{ok:fin.status==="done",msg}}
function ensureWatch(){if(!online()||!S)return;const n=mtSym();if(!n||symInfo(n)||watched[n])return;watched[n]=1;send("watch",{symbol:n},true).then(r=>{if(!r.ok)watched[n]="x";paintQuote()})}

/* ---------- órdenes ---------- */
function lotVal(){const i=symInfo(mtSym());let v=+(ui.lot!=null?ui.lot:S.cfg.lot)||0;if(i&&+i.vol_step>0)v=Math.round(v/(+i.vol_step))*(+i.vol_step);return Math.round(v*1e6)/1e6}
function levels(side,entry){const n=mtSym(),toP=(v,k)=>{if(!(+v>0))return undefined;if(ui.unit==="price")return+v;
    const sgn=(side==="buy")===(k==="tp")?1:-1;return+(entry+sgn*(+v)).toFixed(decOf(n))};
  return{sl:toP(ui.sl,"sl"),tp:toP(ui.tp,"tp")}}
async function order(side,ok){const n=mtSym(),i=symInfo(n),vol=lotVal();
  if(!online()){toast("MT5 no está conectado");return}if(!(vol>0)){toast("Pon un lote válido");return}
  const real=st.account&&st.account.trade_mode==="real";
  if(real&&S.cfg.confirmReal&&!ok&&!S.cfg.oneClick){confirmAsk=side;rerender();return}
  const px=i?(side==="buy"?+i.ask:+i.bid):0;let r;busy=true;rerender();
  try{if(ui.type==="market"){const L=levels(side,px||0);if(ui.unit==="pts"&&!(px>0)&&(L.sl||L.tp)){toast("Esperando cotización de MT5 para calcular SL/TP");return}
      r=await send("open_market",{symbol:n,side,volume:vol,sl:L.sl,tp:L.tp,comment:"EAG Charts"})}
    else{const P=+ui.price;if(!(P>0)){toast("Pon el precio de la orden pendiente");return}
      const ref=side==="buy"?+(i&&i.ask||P):+(i&&i.bid||P);const ot=side==="buy"?(P<ref?"buy_limit":"buy_stop"):(P>ref?"sell_limit":"sell_stop");
      const L=levels(side,P);r=await send("open_pending",{symbol:n,order_type:ot,volume:vol,price:P,sl:L.sl,tp:L.tp,comment:"EAG Charts"})}}
  finally{busy=false;rerender()}}
const closePos=(t,vol)=>send("close_position",{ticket:String(t),volume:vol});
const be=p=>send("modify_position",{ticket:String(p.ticket),sl:+p.open_price});

/* ---------- líneas en el gráfico (usa el motor de eag-trade.js) ---------- */
const BROKER={positions(){if(!st)return[];const out=[];
    (st.positions||[]).forEach(p=>{const up=p.type==="buy",pr=+p.profit+(+p.swap||0);
      out.push({key:"mt5:p"+p.ticket,sym:tickerOf(p.symbol),up,entry:+p.open_price,tp:+p.tp>0?+p.tp:null,sl:+p.sl>0?+p.sl:null,
        tpTxt:+p.tp>0?`TP ${moneyAt(p,+p.tp)}`:"",slTxt:+p.sl>0?`SL ${moneyAt(p,+p.sl)}`:"",pnl:pr,dec:+p.digits||decOf(p.symbol),t:(+p.time||0)*1000,
        label:`MT5 ${up?"▲ Compra":"▼ Venta"} ${S.fmtLot(p.volume)} · ${pr>=0?"+":""}${money(pr)}`,mt:p,kind:"p"})});
    (st.orders||[]).forEach(o=>{const up=o.type.startsWith("buy");
      out.push({key:"mt5:o"+o.ticket,sym:tickerOf(o.symbol),up,entry:+o.price,tp:+o.tp>0?+o.tp:null,sl:+o.sl>0?+o.sl:null,tpTxt:+o.tp>0?"TP":"",slTxt:+o.sl>0?"SL":"",
        pnl:0,dec:+o.digits||decOf(o.symbol),t:(+o.time||0)*1000,label:`MT5 ${ORDN[o.type]||o.type} ${S.fmtLot(o.volume)}`,mt:o,kind:"o"})});
    return out},
  close:p=>p.kind==="p"?closePos(p.mt.ticket):send("cancel_order",{ticket:String(p.mt.ticket)}),
  preview:(p,kind,P)=>`${kind.toUpperCase()} ${p.kind==="p"?moneyAt(p.mt,P):(+P).toFixed(p.dec)}`,
  setLevel:(p,kind,P,from)=>{const v=P==null?0:+(+P).toFixed(p.dec);const o={ticket:String(p.mt.ticket)};o[kind]=v;
    if(from&&from!=="e"&&from!==kind)o[from]=0;
    if(p.kind==="p"){p.mt[kind]=v;send("modify_position",o)}else{p.mt[kind]=v;send("modify_order",o)}S.syncLinesSoon()}};
const ORDN={buy_limit:"Buy Limit",sell_limit:"Sell Limit",buy_stop:"Buy Stop",sell_stop:"Sell Stop",buy_stop_limit:"Buy Stop Limit",sell_stop_limit:"Sell Stop Limit"};
function moneyAt(p,P){const d=(P-(+p.open_price))*(p.type==="buy"?1:-1);const m=pnlFor(p.symbol,d,+p.volume);return m==null?(+P).toFixed(+p.digits||2):(m>=0?"+":"")+money(m)}

/* ---------- panel ---------- */
const rerender=()=>{if(host&&host.isConnected)render(host)};
let shownSetup=null;
function paint(){if(!host||!host.isConnected)return;const setup=!tokInfo||!tokInfo.has;if(!host.querySelector("[data-mbody]")||setup!==shownSetup){rerender();return}
  paintAcc();paintQuote();paintPos();paintLog();host.querySelectorAll("[data-mbuy],[data-msell]").forEach(b=>b.disabled=busy||!online())}
function paintAcc(){const el=host.querySelector("[data-macc]");if(!el)return;const a=st&&st.account||{},hide=S.cfg.hide,m=v=>hide?"••••":money(v);
  const real=a.trade_mode==="real";el.className="mt5-acc "+(real?"real":"demo");
  const old=el.querySelector("[data-mpick]"),keep=old&&(document.activeElement===old||old.dataset.k===accKey());
  if(keep){const h=el.querySelector("[data-mstat]");h.className="mt5-dot "+(online()?"on":"");el.querySelector("[data-mstxt]").textContent=online()?"Conectado":"Sin conexión";
    el.querySelectorAll("[data-mrest]").forEach(n=>n.remove());el.insertAdjacentHTML("beforeend",accRest(a,real,hide,m));if(document.activeElement!==old)old.value=String(account);return}
  el.innerHTML=`<div class="mt5-ah"><span class="mt5-dot ${online()?"on":""}" data-mstat></span><b data-mstxt>${online()?"Conectado":"Sin conexión"}</b>
      ${accs.length>1?`<select data-mpick data-k="${esc(accKey())}" aria-label="Cuenta de MT5">${accs.map(x=>`<option value="${esc(x.login)}"${String(x.login)===String(account)?" selected":""}>${esc(x.login)} · ${esc(x.trade_mode==="real"?"Real":x.trade_mode==="demo"?"Demo":(x.trade_mode||""))}${x.online?" ●":""}</option>`).join("")}</select>`:`<span class="mt5-lg">${esc(a.login||"")} · ${esc(a.trade_mode==="real"?"Real":a.trade_mode==="demo"?"Demo":(a.trade_mode||""))}</span>`}</div>`+accRest(a,real,hide,m);
  const pk=el.querySelector("[data-mpick]");pk&&(pk.onchange=()=>{account=pk.value;ls.set(LS_ACC,account);manualPick=Date.now();st=null;poll()})}
const accKey=()=>accs.map(x=>x.login+(x.online?"1":"0")+(x.trade_mode||"")).join("|");
function accRest(a,real,hide,m){return `<div data-mrest>
    <div class="mt5-grid"><span><small>Balance</small><b>${m(a.balance)}</b></span><span><small>Equidad</small><b>${m(a.equity)}</b></span>
      <span><small>Flotante</small><b class="${+a.profit>=0?"t-up":"t-dn"}">${hide?"••••":(+a.profit>=0?"+":"")+money(a.profit)}</b></span>
      <span><small>Margen libre</small><b>${m(a.free_margin)}</b></span><span><small>Nivel margen</small><b>${+a.margin>0?Math.round(+a.margin_level)+"%":"—"}</b></span>
      <span><small>Hoy</small><b class="${st&&st.today&&+st.today.pnl>=0?"t-up":"t-dn"}">${st&&st.today?(hide?"••••":(+st.today.pnl>=0?"+":"")+money(st.today.pnl))+` <i>(${st.today.trades})</i>`:"—"}</b></span></div>
    ${real?`<div class="trd-warn">Cuenta REAL de MT5: es dinero de verdad.</div>`:""}
    ${st&&a.algo_trading===false?`<div class="trd-err">En MT5 está apagado <b>Algo Trading</b>: el EA no puede operar.</div>`:""}
    ${st&&!online()?`<div class="trd-err">Esta cuenta no está enviando datos. En MT5 tiene que estar abierta esta cuenta con el EA en un gráfico.</div>`:""}</div>`}
function paintQuote(){const el=host&&host.querySelector("[data-mq]");if(!el)return;const n=mtSym(),i=symInfo(n);
  el.innerHTML=i?`<span class="t-dn">${fmtP(i.bid,n)}</span><span class="mt5-sp">${Math.round((+i.ask-+i.bid)/(+i.point||1))} pts</span><span class="t-up">${fmtP(i.ask,n)}</span>`
    :watched[n]==="x"?`<span class="trd-bad">“${esc(n)}” no existe en tu MT5. Escribe el nombre exacto abajo.</span>`:`<span class="mt5-mut">${online()?"Pidiendo cotización a MT5…":"—"}</span>`;
  paintRisk()}
function paintRisk(){const el=host&&host.querySelector("[data-mrisk]");if(!el)return;const n=mtSym(),i=symInfo(n),vol=lotVal();
  if(!i||!(vol>0)){el.textContent="";return}
  const ref=ui.type==="market"?(+i.ask+ +i.bid)/2:+ui.price;if(!(ref>0)){el.textContent="";return}
  const L=levels("buy",ref),dist=k=>L[k]?Math.abs(L[k]-ref):null,out=[];
  ["sl","tp"].forEach(k=>{const d=dist(k);if(d){const m=pnlFor(n,d,vol);if(m!=null)out.push(`${k==="sl"?"Riesgo":"Objetivo"} ${money(m)}`)}});
  if(out.length===2){const a=dist("sl"),b=dist("tp");out.push(`R:R 1:${(b/a).toFixed(2)}`)}
  el.textContent=out.join(" · ")}
function paintPos(){const box=host&&host.querySelector("[data-mpos]");if(!box)return;const P=(st&&st.positions)||[],O=(st&&st.orders)||[];
  const tot=P.reduce((s,p)=>s+(+p.profit)+(+p.swap||0),0);
  box.innerHTML=(P.length?`<div class="trd-ph"><b>Posiciones (${P.length})</b><span class="${tot>=0?"t-up":"t-dn"}">${tot>=0?"+":""}${money(tot)}</span></div>`+
    P.map(p=>{const pr=+p.profit+(+p.swap||0),up=p.type==="buy";return`<div class="trd-row mt5-row"><span class="trd-d ${up?"t-up":"t-dn"}">${up?"▲":"▼"}</span>
      <span class="trd-s"><b>${esc(p.symbol)}</b><small>${S.fmtLot(p.volume)} · ${esc(p.open_price)}${+p.sl>0?" · SL "+esc(p.sl):""}${+p.tp>0?" · TP "+esc(p.tp):""}</small></span>
      <span class="trd-p ${pr>=0?"t-up":"t-dn"}">${pr>=0?"+":""}${money(pr)}</span>
      <span class="mt5-acts"><button class="trd-x" data-mbe="${esc(p.ticket)}" title="Break even: SL a la entrada">BE</button><button class="trd-x" data-mhalf="${esc(p.ticket)}" title="Cerrar la mitad">½</button><button class="trd-x" data-mclose="${esc(p.ticket)}">Cerrar</button></span></div>`}).join("")+
    (P.length>1?`<div class="mt5-all"><button class="trd-x" data-mall="profit">Cerrar ganadoras</button><button class="trd-x" data-mall="loss">Cerrar perdedoras</button><button class="trd-x" data-mall="all">Cerrar todas</button></div>`:"")
    :`<div class="trd-empty">Sin posiciones abiertas</div>`)+
    (O.length?`<div class="trd-ph"><b>Órdenes pendientes (${O.length})</b>${O.length>1?`<button class="trd-x" data-mcanall>Cancelar todas</button>`:""}</div>`+
    O.map(o=>`<div class="trd-row mt5-row"><span class="trd-d ${o.type.startsWith("buy")?"t-up":"t-dn"}">${o.type.startsWith("buy")?"▲":"▼"}</span>
      <span class="trd-s"><b>${esc(ORDN[o.type]||o.type)} · ${esc(o.symbol)}</b><small>${S.fmtLot(o.volume)} @ ${esc(o.price)}${+o.sl>0?" · SL "+esc(o.sl):""}${+o.tp>0?" · TP "+esc(o.tp):""}</small></span>
      <span class="mt5-acts"><button class="trd-x" data-mcan="${esc(o.ticket)}">Cancelar</button></span></div>`).join(""):"");
  const q=s=>box.querySelectorAll(s);
  q("[data-mclose]").forEach(b=>b.onclick=()=>{b.disabled=true;b.textContent="…";closePos(b.dataset.mclose)});
  q("[data-mhalf]").forEach(b=>b.onclick=()=>{const p=P.find(x=>String(x.ticket)===b.dataset.mhalf);const i=symInfo(p.symbol),stp=i&&+i.vol_step>0?+i.vol_step:0.01;
    const v=Math.max(stp,Math.round(+p.volume/2/stp)*stp);b.disabled=true;closePos(p.ticket,+v.toFixed(6))});
  q("[data-mbe]").forEach(b=>b.onclick=()=>{const p=P.find(x=>String(x.ticket)===b.dataset.mbe);b.disabled=true;be(p)});
  q("[data-mall]").forEach(b=>b.onclick=()=>send("close_all",{filter:b.dataset.mall}));
  q("[data-mcan]").forEach(b=>b.onclick=()=>{b.disabled=true;send("cancel_order",{ticket:b.dataset.mcan})});
  q("[data-mcanall]").forEach(b=>b.onclick=()=>send("cancel_all",{}))}
const STN={queued:"en cola",sent:"enviada",done:"ok",error:"error",expired:"expiró",unknown:"sin confirmar"};
const ACTN={open_market:"Mercado",open_pending:"Pendiente",modify_position:"SL/TP",close_position:"Cerrar",modify_order:"Modificar orden",cancel_order:"Cancelar orden",close_all:"Cerrar todas",cancel_all:"Cancelar órdenes",watch:"Cotización"};
function paintLog(){const el=host&&host.querySelector("[data-mlog]");if(!el)return;
  const L=Object.values(cmds).filter(c=>c.action!=="watch").sort((a,b)=>b.createdAt-a.createdAt).slice(0,6);
  el.innerHTML=L.length?L.map(c=>`<div class="mt5-lg-r st-${esc(c.status)}"><span>${esc(ACTN[c.action]||c.action)}${c.params&&c.params.otype?" "+esc(c.params.otype):""}${c.params&&c.params.volume?" "+esc(c.params.volume):""}</span><b>${esc(STN[c.status]||c.status)}</b>${c.result&&c.result.msg&&c.status!=="done"?`<small>${esc(c.result.msg)}</small>`:""}</div>`).join(""):`<div class="mt5-mut">Aún no hay órdenes.</div>`}

function render(el){host=el;const cfg=S.cfg;
  if(OFF()){el.innerHTML=`<div class="trd-state">⏻ MT5 está desconectado en este navegador.</div><div class="trd-bt"><button class="trd-go" data-mon>Conectar MT5</button></div>`;el.querySelector("[data-mon]").onclick=()=>reconnect();return}
  if(!tokInfo&&!openedOnce){openedOnce=true;el.innerHTML=`<div class="trd-state">Conectando con MT5…</div>`;poll().then(schedule);return}
  const n=mtSym(),i=symInfo(n),lot=ui.lot!=null?ui.lot:cfg.lot;
  const setup=!tokInfo||!tokInfo.has;shownSetup=setup;
  el.innerHTML=`${lastErr?`<div class="trd-err">${esc(lastErr)}</div>`:""}
    ${setup?`<p class="trd-help">Conecta tu <b>MetaTrader 5</b> con el EA <b>EAG Bridge</b>: genera el token, pégalo en el EA y listo.</p>`:`<div data-macc></div>`}
    <div data-mbody>
    ${setup?"":`<button class="mt5-qtt${G.qt.on?" on":""}" data-mqtt title="Botones de compra y venta a un clic sobre el gráfico">⚡ Click rápido en el gráfico: <b>${G.qt.on?"visible":"oculto"}</b></button>
    <div class="trd-sym"><b>${esc(n||"—")}</b><span class="mt5-q" data-mq></span></div>
    <div class="trd-mode"><button data-mtype="market" class="${ui.type==="market"?"on":""}">Mercado</button><button data-mtype="pending" class="${ui.type==="pending"?"on":""}">Pendiente</button></div>
    ${ui.type==="pending"?`<label class="trd-f"><span>Precio <small>(límite o stop según dónde quede respecto al precio)</small></span><input data-mprice type="number" step="any" inputmode="decimal" value="${esc(ui.price)}" placeholder="${i?fmtP((+i.bid+ +i.ask)/2,n):"—"}"></label>`:""}
    <label class="trd-f"><span>Lote${i?` <small>(mín. ${esc(i.vol_min)} · paso ${esc(i.vol_step)})</small>`:""}</span><input data-mlot type="number" min="0" step="0.01" inputmode="decimal" value="${esc(lot)}"></label>
    <div class="trd-chips">${[0.2,0.5,1,2,5].map(v=>`<button data-mlt="${v}" class="${+lot===v?"on":""}">${v}</button>`).join("")}</div>
    <div class="trd-mode mt5-unit"><button data-munit="pts" class="${ui.unit==="pts"?"on":""}">SL/TP en puntos</button><button data-munit="price" class="${ui.unit==="price"?"on":""}">en precio</button></div>
    <div class="trd-two"><label class="trd-f"><span>Stop loss <small>(opcional)</small></span><input data-msl type="number" min="0" step="any" inputmode="decimal" value="${esc(ui.sl)}" placeholder="—"></label>
      <label class="trd-f"><span>Take profit <small>(opcional)</small></span><input data-mtp type="number" min="0" step="any" inputmode="decimal" value="${esc(ui.tp)}" placeholder="—"></label></div>
    <div class="mt5-risk" data-mrisk></div>
    ${confirmAsk?`<div class="trd-conf"><p>¿${ui.type==="market"?"Abrir":"Poner"} <b>${confirmAsk==="buy"?"▲ Compra":"▼ Venta"}</b> de <b>${esc(S.fmtLot(lotVal()))} lotes</b> en ${esc(n)} en cuenta REAL?</p><div><button class="trd-x" data-mno>Cancelar</button><button class="trd-go t-${confirmAsk==="buy"?"up":"dn"}" data-myes>Sí</button></div></div>`:
    `<div class="trd-bt"><button class="trd-buy t-up" data-mbuy ${busy||!online()?"disabled":""}>▲ ${ui.type==="market"?"Comprar":"Buy"} ${esc(S.fmtLot(lotVal()))}</button><button class="trd-buy t-dn" data-msell ${busy||!online()?"disabled":""}>▼ ${ui.type==="market"?"Vender":"Sell"} ${esc(S.fmtLot(lotVal()))}</button></div>`}
    <p class="trd-fine">Arrastra la línea de la operación en el gráfico para poner o mover el SL/TP.</p>
    <div class="trd-pos" data-mpos></div>
    <div class="mt5-tbrow"><button class="trd-x" data-mtb2>☰ Terminal: operaciones e historial</button></div>
    <details class="trd-adv"><summary>Últimas órdenes</summary><div data-mlog></div></details>`}
    <details class="trd-adv"${setup?" open":""}><summary>Conexión con MT5</summary>
      ${newTok?`<div class="mt5-tok"><p>Copia este token y pégalo en el EA (campo <b>InpEAToken</b>). <b>Solo se muestra esta vez.</b></p><code data-mtok>${esc(newTok)}</code><button class="trd-x" data-mcopy>Copiar</button></div>`:""}
      <p class="trd-fine">${tokInfo&&tokInfo.has?`Hay un token activo${tokInfo.at?" desde "+esc(new Date(tokInfo.at).toLocaleString("es-CO")):""}. Si generas otro, el anterior deja de servir.`:"Todavía no hay token."}</p>
      ${setup?"":`<label class="trd-ck"><input type="checkbox" data-mqt ${G.qt.on?"checked":""}> Botones rápidos de compra y venta en el gráfico</label>
      <button class="trd-x" data-mtbopen>Abrir terminal (operaciones e historial)</button>`}
      ${setup?"":`<button class="trd-x" data-moff>⏻ Desconectar…</button>`}
      <button class="trd-go" data-mgen>${tokInfo&&tokInfo.has?"Generar token nuevo":"Generar token"}</button>
      ${setup?"":`<label class="trd-f"><span>Nombre del símbolo en MT5 <small>(si tu broker lo llama distinto)</small></span><input data-mmap value="${esc(map[S.symNow()]||"")}" placeholder="${esc(chartName()||S.symNow())}"></label>`}
    </details></div>
    <div class="trd-ft">${!setup&&st&&st.account&&st.account.trade_mode==="real"?`<label class="trd-ck"><input type="checkbox" data-mconfirm ${cfg.confirmReal?"checked":""}> Confirmar cada operación en real</label>`:""}</div>`;
  const q=x=>el.querySelector(x),qa=x=>el.querySelectorAll(x);
  qa("[data-mtype]").forEach(b=>b.onclick=()=>{ui.type=b.dataset.mtype;saveUi();confirmAsk=null;rerender()});
  qa("[data-munit]").forEach(b=>b.onclick=()=>{ui.unit=b.dataset.munit;ui.sl=ui.tp="";saveUi();rerender()});
  const li=q("[data-mlot]");li&&(li.oninput=()=>{ui.lot=li.value;saveUi();qa("[data-mlt]").forEach(b=>b.classList.toggle("on",+b.dataset.mlt===+li.value));
    const l=S.fmtLot(lotVal()),bu=q("[data-mbuy]"),se=q("[data-msell]");bu&&(bu.textContent=`▲ ${ui.type==="market"?"Comprar":"Buy"} ${l}`);se&&(se.textContent=`▼ ${ui.type==="market"?"Vender":"Sell"} ${l}`);paintRisk()});
  qa("[data-mlt]").forEach(b=>b.onclick=()=>{ui.lot=+b.dataset.mlt;saveUi();rerender()});
  const sl=q("[data-msl]");sl&&(sl.oninput=()=>{ui.sl=sl.value;paintRisk()});const tp=q("[data-mtp]");tp&&(tp.oninput=()=>{ui.tp=tp.value;paintRisk()});
  const pr=q("[data-mprice]");pr&&(pr.oninput=()=>{ui.price=pr.value;paintRisk()});
  const bu=q("[data-mbuy]");bu&&(bu.onclick=()=>order("buy"));const se=q("[data-msell]");se&&(se.onclick=()=>order("sell"));
  const y=q("[data-myes]");y&&(y.onclick=()=>{const d=confirmAsk;confirmAsk=null;order(d,true)});const no=q("[data-mno]");no&&(no.onclick=()=>{confirmAsk=null;rerender()});
  const cc=q("[data-mconfirm]");cc&&(cc.onchange=()=>{cfg.confirmReal=cc.checked;S.saveCfg()});
  const mm=q("[data-mmap]");mm&&(mm.onchange=()=>{const v=mm.value.trim();if(v)map[S.symNow()]=v;else delete map[S.symNow()];ls.set(LS_MAP,map);delete watched[mtSym()];ensureWatch();rerender();S.syncLinesSoon()});
  const qtt=q("[data-mqtt]");qtt&&(qtt.onclick=()=>{G.qt.on=!G.qt.on;saveG();paintQT();rerender();if(G.qt.on)toast("Click rápido visible en el gráfico")});
  const qq=q("[data-mqt]");qq&&(qq.onchange=()=>{G.qt.on=qq.checked;saveG();paintQT()});
  const tb2=q("[data-mtb2]");tb2&&(tb2.onclick=()=>openTB());
  const tbo=q("[data-mtbopen]");tbo&&(tbo.onclick=()=>openTB());
  const mo=q("[data-moff]");mo&&(mo.onclick=()=>offAsk(mo));
  const g=q("[data-mgen]");g&&(g.onclick=async()=>{if(tokInfo&&tokInfo.has&&!confirm("El token actual dejará de funcionar. ¿Generar uno nuevo?"))return;
    try{newTok=await API().mt5NewToken();tokInfo={has:true,at:new Date().toISOString()};rerender()}catch(e){toast(e.message)}});
  const cp=q("[data-mcopy]");cp&&(cp.onclick=()=>{try{navigator.clipboard.writeText(newTok);toast("Token copiado")}catch(e){const c=q("[data-mtok]");const r=document.createRange();r.selectNodeContents(c);getSelection().removeAllRanges();getSelection().addRange(r)}});
  if(host.querySelector("[data-mbody]"))setTimeout(paint,0)}

/* ---------- ventanas flotantes: botones rápidos (como TradingView) y terminal (como MT5) ---------- */
const LS_GEO="eag_mt5_geo";
const G=Object.assign({qt:{on:true,x:null,y:null,lot:null},tb:{open:false,min:false,x:null,y:null,w:760,h:300,tab:"pos"}},ls.get(LS_GEO,{}));
G.qt=Object.assign({on:true,x:null,y:null,lot:null},G.qt);G.tb=Object.assign({open:false,min:false,x:null,y:null,w:760,h:300,tab:"pos",dock:true,dh:230},G.tb);
let tbUserHid=false;try{tbUserHid=sessionStorage.getItem("eag_mt5_tbhid")==="1"}catch(e){}
const OFF=()=>ls.get("eag_mt5_off",false);
const saveG=()=>ls.set(LS_GEO,G);
const clampXY=(el,x,y)=>[Math.max(0,Math.min(innerWidth-Math.min(el.offsetWidth,innerWidth),x)),Math.max(0,Math.min(innerHeight-36,y))];
function makeDrag(el,handle,onEnd){let st=null;handle.addEventListener("pointerdown",e=>{if(e.target.closest("button,input,select,a"))return;const r=el.getBoundingClientRect();st={dx:e.clientX-r.left,dy:e.clientY-r.top};handle.setPointerCapture(e.pointerId);e.preventDefault()});
  handle.addEventListener("pointermove",e=>{if(!st)return;const [x,y]=clampXY(el,e.clientX-st.dx,e.clientY-st.dy);el.style.left=x+"px";el.style.top=y+"px";el.style.right="auto";el.style.bottom="auto"});
  handle.addEventListener("pointerup",()=>{if(!st)return;st=null;const r=el.getBoundingClientRect();onEnd(r.left,r.top)})}

/* botones rápidos: VENTA bid · lote · COMPRA ask, a un clic (en real pide confirmar si así lo tienes) */
let qt=null,qtAsk=null;
const qtVisible=()=>!!(S&&S.O&&S.O.admin&&G.qt.on&&st&&tokInfo&&tokInfo.has);
function qtLot(){const v=G.qt.lot!=null?G.qt.lot:(ui.lot!=null?ui.lot:S.cfg.lot);return v}
function buildQT(){qt=document.createElement("div");qt.className="mt5-qt";qt.innerHTML=`<span class="mt5-qg" title="Mover">⋮⋮</span>
    <button class="mt5-qs" data-qs><small>VENTA</small><b data-qbid>—</b></button>
    <span class="mt5-qm"><input data-qlot type="number" min="0" step="0.01" inputmode="decimal" aria-label="Lote"><small data-qsp></small></span>
    <button class="mt5-qb" data-qb><small>COMPRA</small><b data-qask>—</b></button>
    <span class="mt5-qx"><button data-qtb title="Terminal: operaciones e historial">☰</button><button data-qhide title="Ocultar botones">×</button></span>
    <div class="mt5-qc" data-qc hidden></div>`;
  document.body.appendChild(qt);
  const li=qt.querySelector("[data-qlot]");li.value=qtLot();li.oninput=()=>{G.qt.lot=li.value;saveG()};
  qt.querySelector("[data-qs]").onclick=()=>quick("sell");qt.querySelector("[data-qb]").onclick=()=>quick("buy");
  qt.querySelector("[data-qhide]").onclick=()=>{G.qt.on=false;saveG();paintQT();toast("Click rápido oculto. Vuelve a abrirlo con ⚡ en Operar → MT5 o en la Terminal.");rerender()};
  qt.querySelector("[data-qtb]").onclick=()=>openTB();
  makeDrag(qt,qt.querySelector(".mt5-qg"),(x,y)=>{G.qt.x=x;G.qt.y=y;saveG()});
  placeQT()}
function placeQT(){if(!qt)return;let x=G.qt.x,y=G.qt.y;
  if(x==null){try{const d=S.chart().getDom("candle_pane","main").getBoundingClientRect();x=d.left+10;y=d.top+44}catch(e){x=70;y=130}}
  [x,y]=clampXY(qt,x,y);qt.style.left=x+"px";qt.style.top=y+"px"}
function paintQT(){if(!S)return;const vis=qtVisible();if(!vis){if(qt)qt.hidden=true;return}if(!qt)buildQT();qt.hidden=false;
  const n=mtSym(),i=symInfo(n),on=online();qt.classList.toggle("off",!on||!i);
  qt.querySelector("[data-qbid]").textContent=i?fmtP(i.bid,n):"—";qt.querySelector("[data-qask]").textContent=i?fmtP(i.ask,n):"—";
  qt.querySelector("[data-qsp]").textContent=i?Math.round((+i.ask-+i.bid)/(+i.point||1))+"":"";
  qt.title=on?(i?n:"Pidiendo cotización de "+n+" a MT5…"):"MT5 sin conexión";
  const li=qt.querySelector("[data-qlot]");if(document.activeElement!==li&&String(li.value)!==String(qtLot()))li.value=qtLot()}
async function quick(side,ok){const n=mtSym(),i=symInfo(n);if(!online()||!i){toast(online()?"Esperando cotización de MT5":"MT5 sin conexión");return}
  let vol=+qtLot()||0;if(+i.vol_step>0)vol=Math.round(vol/(+i.vol_step))*(+i.vol_step);vol=Math.round(vol*1e6)/1e6;if(!(vol>0)){toast("Pon un lote válido");return}
  const real=st.account&&st.account.trade_mode==="real",box=qt.querySelector("[data-qc]");
  if(real&&S.cfg.confirmReal&&!ok){qtAsk=side;box.hidden=false;box.innerHTML=`<span>¿${side==="buy"?"Comprar":"Vender"} ${S.fmtLot(vol)} en REAL?</span><button data-qy>Sí</button><button data-qn>No</button>`;
    box.querySelector("[data-qy]").onclick=()=>{box.hidden=true;quick(side,true)};box.querySelector("[data-qn]").onclick=()=>{box.hidden=true};return}
  const b=qt.querySelector(side==="buy"?"[data-qb]":"[data-qs]");b.classList.add("busy");
  try{await send("open_market",{symbol:n,side,volume:vol,comment:"EAG Charts rápido"})}finally{b.classList.remove("busy")}}

/* terminal: Operaciones · Historial · Diario, con el resumen de la cuenta abajo (como la caja de herramientas de MT5) */
let tb=null;
function openTB(keep){G.tb.open=true;if(!keep)G.tb.min=false;tbUserHid=false;try{sessionStorage.removeItem("eag_mt5_tbhid")}catch(e){}saveG();if(!tb)buildTB();tb.hidden=false;dockApply();paintTB();if(!keep)poll().then(schedule)}
/* fija abajo como la caja de herramientas de MT5: el gráfico se achica para dejarle espacio */
function dockApply(){const h=document.documentElement,on=!!(tb&&!tb.hidden&&G.tb.dock);h.classList.toggle("mt5-dock",on);
  if(tb)tb.classList.toggle("dock",!!G.tb.dock);
  if(on){const g=document.getElementById("main")||document.getElementById("grid");const r=g?g.getBoundingClientRect():{left:0,right:innerWidth};
    const mob=h.classList.contains("m5"),hh=G.tb.min?34:Math.max(120,Math.min(G.tb.dh,innerHeight*.6));
    tb.style.left=(mob?0:Math.max(0,r.left))+"px";tb.style.width=(mob?innerWidth:Math.max(300,(document.getElementById("main")||document.body).getBoundingClientRect().width))+"px";tb.style.height=hh+"px";tb.style.top="";
    h.style.setProperty("--mt5h",hh+"px")}
  else h.style.removeProperty("--mt5h");
  clearTimeout(dockApply.t);dockApply.t=setTimeout(()=>dispatchEvent(new Event("resize")),60)}
addEventListener("resize",()=>{if(tb&&!tb.hidden&&G.tb.dock&&!dockApply.busy){dockApply.busy=true;const h=G.tb.min?34:Math.max(120,Math.min(G.tb.dh,innerHeight*.6));const g=document.getElementById("main");if(g){const r=g.getBoundingClientRect();tb.style.left=Math.max(0,r.left)+"px";tb.style.width=r.width+"px"}tb.style.height=h+"px";setTimeout(()=>{dockApply.busy=false},50)}});
function buildTB(){tb=document.createElement("div");tb.className="mt5-tb";tb.innerHTML=`<div class="mt5-th"><b>Terminal MT5</b>
    <span class="mt5-tt">${[["pos","Operaciones"],["hist","Historial"],["log","Diario"]].map(([k,t])=>`<button data-tt="${k}">${t}</button>`).join("")}</span><span class="mt5-tms" data-tms></span><span class="sp"></span>
    <button data-tqt title="Operar con un clic: botones de compra y venta en el gráfico">⚡</button><button data-tdock title="Fijar abajo / ventana flotante">⧉</button><button data-toff title="Desconectar MT5">⏻</button><button data-tmin title="Minimizar">–</button><button data-tclose title="Ocultar (vuelve con Operar → MT5 o clic derecho en el gráfico)">×</button></div><i class="mt5-rz" data-trz title="Arrastra para cambiar el alto"></i><div class="mt5-tbody" data-tbody></div><div class="mt5-tsum" data-tsum></div>`;
  document.body.appendChild(tb);
  tb.querySelectorAll("[data-tt]").forEach(b=>b.onclick=()=>{G.tb.tab=b.dataset.tt;G.tb.min=false;saveG();const bd=tb.querySelector("[data-tbody]");bd.scrollTop=0;bd.scrollLeft=0;paintTB()});
  tb.querySelector("[data-tdock]").onclick=()=>{G.tb.dock=!G.tb.dock;saveG();if(!G.tb.dock){tb.style.width=Math.min(G.tb.w,innerWidth-12)+"px";tb.style.height=Math.min(G.tb.h,innerHeight-80)+"px";const x=Math.max(6,(innerWidth-tb.offsetWidth)/2),y=innerHeight-tb.offsetHeight-12;tb.style.left=x+"px";tb.style.top=y+"px"}dockApply();paintTB()};
  tb.querySelector("[data-toff]").onclick=()=>offAsk(tb.querySelector("[data-toff]"));
  {const rz=tb.querySelector("[data-trz]");rz.onpointerdown=e=>{if(!G.tb.dock||G.tb.min)return;e.preventDefault();rz.setPointerCapture(e.pointerId);const y0=e.clientY,h0=tb.offsetHeight;
    rz.onpointermove=ev=>{G.tb.dh=Math.max(120,Math.min(innerHeight*.7,h0+(y0-ev.clientY)));tb.style.height=G.tb.dh+"px";document.documentElement.style.setProperty("--mt5h",G.tb.dh+"px")};
    rz.onpointerup=()=>{rz.onpointermove=null;saveG();dispatchEvent(new Event("resize"))}}}
  tb.querySelector("[data-tmin]").onclick=()=>{if(G.tb.dock){G.tb.min=!G.tb.min;saveG();paintTB();dockApply();return}const bot=tb.getBoundingClientRect().bottom;G.tb.min=!G.tb.min;if(!G.tb.min)tb.style.height=Math.min(G.tb.h,innerHeight-80)+"px";paintTB();
    /* como MT5: se encoge hacia abajo y crece hacia arriba, manteniendo el borde de abajo */
    const t=Math.max(0,Math.min(innerHeight-36,bot-tb.offsetHeight));tb.style.top=t+"px";G.tb.y=t;saveG()};
  tb.querySelector("[data-tqt]").onclick=()=>{G.qt.on=!G.qt.on;saveG();paintQT();paintTB();rerender()};
  tb.querySelector("[data-tclose]").onclick=()=>{G.tb.open=false;saveG();tb.hidden=true;tbUserHid=true;try{sessionStorage.setItem("eag_mt5_tbhid","1")}catch(e){}dockApply();toast("Terminal oculta. Vuelve con clic derecho en el gráfico → Terminal MT5.")};
  makeDrag(tb,tb.querySelector(".mt5-th"),(x,y)=>{if(G.tb.dock)return;G.tb.x=x;G.tb.y=y;saveG()});
  if(window.ResizeObserver){let t=0;new ResizeObserver(()=>{if(G.tb.min||tb.hidden||G.tb.dock)return;clearTimeout(t);t=setTimeout(()=>{G.tb.w=tb.offsetWidth;G.tb.h=tb.offsetHeight;saveG()},250)}).observe(tb)}
  const mob=innerWidth<700;tb.style.width=(mob?innerWidth-12:Math.min(G.tb.w,innerWidth-12))+"px";tb.style.height=Math.min(G.tb.h,innerHeight-80)+"px";
  let x=G.tb.x,y=G.tb.y;if(x==null||mob){x=mob?6:Math.max(6,(innerWidth-tb.offsetWidth)/2);y=innerHeight-tb.offsetHeight-(mob?70:12)}
  [x,y]=clampXY(tb,x,y);tb.style.left=x+"px";tb.style.top=y+"px"}
const tfmt=s=>{if(!(+s>0))return"";const d=new Date(+s*1000);const p=v=>String(v).padStart(2,"0");return`${p(d.getDate())}.${p(d.getMonth()+1)} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`};
const tdName=t=>({buy:"buy",sell:"sell"})[t]||(ORDN[t]||t).toLowerCase();
function paintTB(){if(!tb||tb.hidden)return;const tab=G.tb.tab,a=(st&&st.account)||{},hide=S.cfg.hide,m=v=>hide?"••••":(+v).toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2});
  tb.classList.toggle("min",!!G.tb.min);tb.querySelector("[data-tqt]").classList.toggle("on",!!G.qt.on);tb.querySelector("[data-tdock]").classList.toggle("on",!!G.tb.dock);{const mb=tb.querySelector("[data-tmin]");mb.textContent=G.tb.min?"▢":"–";mb.title=G.tb.min?"Restaurar":"Minimizar"}tb.querySelectorAll("[data-tt]").forEach(b=>b.classList.toggle("on",b.dataset.tt===tab));
  const ms=tb.querySelector("[data-tms]");
  if(G.tb.min){if(!G.tb.dock)tb.style.height="";const pf=+a.profit||0;
    ms.innerHTML=st?`<span>Balance: <b>${m(a.balance)} ${esc(a.currency||"")}</b></span><span>Equidad: <b>${m(a.equity)}</b></span><span>Margen: <b>${m(a.margin)}</b></span><span>Margen libre: <b>${m(a.free_margin)}</b></span><span>Nivel de margen: <b>${+a.margin>0?(+a.margin_level).toFixed(2)+" %":"—"}</b></span><span>Flotante: <b class="${pf>=0?"t-up":"t-dn"}">${m(pf)}</b></span>`
      :`<span>${online()?"…":"MT5 sin conexión"}</span>`;return}
  ms.innerHTML="";if(!tb.style.height&&!G.tb.dock)tb.style.height=Math.min(G.tb.h,innerHeight-80)+"px";
  const body=tb.querySelector("[data-tbody]"),sum=tb.querySelector("[data-tsum]"),sc=body.scrollTop;
  if(tab==="pos"){const P=(st&&st.positions)||[],O=(st&&st.orders)||[];
    body.innerHTML=`<table class="mt5-tbl"><thead><tr><th>Símbolo</th><th>Ticket</th><th>Hora</th><th>Tipo</th><th>Volumen</th><th>Precio</th><th>S / L</th><th>T / P</th><th>Precio actual</th><th>Swap</th><th>Beneficio</th><th></th></tr></thead><tbody>
      ${P.map(p=>{const pr=+p.profit;return`<tr><td>${esc(p.symbol)}</td><td>${esc(p.ticket)}</td><td>${tfmt(p.time)}</td><td class="${p.type==="buy"?"t-up":"t-dn"}">${p.type}</td><td>${S.fmtLot(p.volume)}</td><td>${esc(p.open_price)}</td>
        <td>${+p.sl>0?esc(p.sl):""}</td><td>${+p.tp>0?esc(p.tp):""}</td><td>${esc(p.current_price)}</td><td>${m(p.swap||0)}</td><td class="${pr>=0?"t-up":"t-dn"}"><b>${m(pr)}</b></td><td><button class="mt5-tx" data-tclosep="${esc(p.ticket)}" title="Cerrar posición">×</button></td></tr>`}).join("")}
      ${O.map(o=>`<tr class="ord"><td>${esc(o.symbol)}</td><td>${esc(o.ticket)}</td><td>${tfmt(o.time)}</td><td>${esc(tdName(o.type))}</td><td>${S.fmtLot(o.volume)}</td><td>${esc(o.price)}</td><td>${+o.sl>0?esc(o.sl):""}</td><td>${+o.tp>0?esc(o.tp):""}</td><td>${esc(o.current_price||"")}</td><td></td><td>colocada</td><td><button class="mt5-tx" data-tcan="${esc(o.ticket)}" title="Cancelar orden">×</button></td></tr>`).join("")}
      ${!P.length&&!O.length?`<tr><td colspan="12" class="mt5-temp">${st?"No hay operaciones abiertas.":"MT5 sin conexión."}</td></tr>`:""}</tbody></table>`;
    body.querySelectorAll("[data-tclosep]").forEach(b=>b.onclick=()=>{b.disabled=true;closePos(b.dataset.tclosep)});
    body.querySelectorAll("[data-tcan]").forEach(b=>b.onclick=()=>{b.disabled=true;send("cancel_order",{ticket:b.dataset.tcan})});
    sum.innerHTML=st?`<span>Balance: <b>${m(a.balance)} ${esc(a.currency||"")}</b></span><span>Equidad: <b>${m(a.equity)}</b></span><span>Margen: <b>${m(a.margin)}</b></span><span>Margen libre: <b>${m(a.free_margin)}</b></span><span>Nivel de margen: <b>${+a.margin>0?(+a.margin_level).toFixed(2)+" %":"—"}</b></span><span class="sp"></span><span>Flotante: <b class="${+a.profit>=0?"t-up":"t-dn"}">${m(a.profit)}</b></span>`:""}
  else if(tab==="hist"){const H=((st&&st.history)||[]).slice().sort((x,y)=>(+y.time)-(+x.time)),tot=H.reduce((s2,h)=>s2+(+h.profit),0),w=H.filter(h=>+h.profit>0).length;
    body.innerHTML=`<table class="mt5-tbl"><thead><tr><th>Hora apertura</th><th>Posición</th><th>Símbolo</th><th>Tipo</th><th>Volumen</th><th>Precio apertura</th><th>Hora cierre</th><th>Precio cierre</th><th>Comisión</th><th>Swap</th><th>Beneficio</th></tr></thead><tbody>
      ${H.map(h=>`<tr><td>${tfmt(h.open_time)}</td><td>${esc(h.position)}</td><td>${esc(h.symbol)}</td><td class="${h.type==="buy"?"t-up":"t-dn"}">${esc(h.type)}</td><td>${S.fmtLot(h.volume)}</td><td>${esc(h.open_price!=null?h.open_price:"")}</td><td>${tfmt(h.time)}</td><td>${esc(h.price)}</td><td>${h.commission!=null?m(h.commission):""}</td><td>${h.swap!=null?m(h.swap):""}</td><td class="${+h.profit>=0?"t-up":"t-dn"}"><b>${m(h.profit)}</b></td></tr>`).join("")
      ||`<tr><td colspan="11" class="mt5-temp">Sin operaciones cerradas en los últimos días.</td></tr>`}</tbody></table>`;
    sum.innerHTML=`<span>Operaciones: <b>${H.length}</b></span><span>Ganadas: <b>${w}</b> (${H.length?Math.round(100*w/H.length):0} %)</span><span>Hoy: <b class="${st&&st.today&&+st.today.pnl>=0?"t-up":"t-dn"}">${st&&st.today?m(st.today.pnl):"—"}</b></span><span class="sp"></span><span>Beneficio: <b class="${tot>=0?"t-up":"t-dn"}">${m(tot)}</b></span>`}
  else{const L=Object.values(cmds).filter(c=>c.action!=="watch").sort((x,y)=>y.createdAt-x.createdAt);
    body.innerHTML=`<table class="mt5-tbl"><thead><tr><th>Hora</th><th>Orden</th><th>Símbolo</th><th>Volumen</th><th>Estado</th><th>Mensaje de MT5</th></tr></thead><tbody>
      ${L.map(c=>`<tr><td>${tfmt(c.createdAt/1000)}</td><td>${esc(ACTN[c.action]||c.action)}${c.params&&c.params.otype?" "+esc(c.params.otype):""}</td><td>${esc(c.params&&c.params.symbol||"")}</td><td>${esc(c.params&&c.params.volume||"")}</td><td class="st-${esc(c.status)}">${esc(STN[c.status]||c.status)}</td><td>${esc(c.result&&c.result.msg||"")}</td></tr>`).join("")||`<tr><td colspan="6" class="mt5-temp">Aún no hay órdenes.</td></tr>`}</tbody></table>`;
    sum.innerHTML=`<span>Órdenes enviadas desde EAG Charts a tu MT5</span>`}
  body.scrollTop=sc}

/* ---------- desconectar ---------- */
function offAsk(anchor){let p=document.querySelector(".mt5-off");if(p){p.remove();return}p=document.createElement("div");p.className="mt5-off";
  p.innerHTML=`<b>Desconectar MT5</b><button data-off1>Desconectar en este navegador<small>Deja de leer tu MT5 aquí. El EA sigue corriendo.</small></button><button data-off2 class="danger">Desconectar el EA<small>Anula el token: tu MT5 deja de enviar datos y de recibir órdenes. Para volver, genera un token nuevo y pégalo en el EA.</small></button>`;
  document.body.appendChild(p);const r=anchor.getBoundingClientRect();p.style.left=Math.max(6,Math.min(innerWidth-p.offsetWidth-6,r.right-p.offsetWidth))+"px";p.style.top=Math.max(6,r.top-p.offsetHeight-8)+"px";
  setTimeout(()=>addEventListener("pointerdown",function f(e){if(!p.contains(e.target)){p.remove();removeEventListener("pointerdown",f,true)}},true),0);
  p.querySelector("[data-off1]").onclick=()=>{p.remove();disconnect(false)};p.querySelector("[data-off2]").onclick=e=>{const b=e.currentTarget;if(!b.dataset.ok){b.dataset.ok=1;b.firstChild.textContent="Toca otra vez para anular el token";return}p.remove();disconnect(true)}}
async function disconnect(revoke){if(revoke){try{await API().mt5NewToken();tokInfo={has:true,at:new Date().toISOString()};newTok=""}catch(e){toast(e.message||"No se pudo desconectar el EA");return}}
  ls.set("eag_mt5_off",true);clearTimeout(pollT);st=null;accs=[];if(tb){tb.hidden=true}dockApply();if(qt)qt.hidden=true;try{S.syncLinesSoon()}catch(e){}if(S.isOpen())rerender();
  toast(revoke?"⏻ EA desconectado: el token anterior ya no sirve.":"⏻ MT5 desconectado en este navegador. Vuelve a conectarlo en Operar → MT5.")}
function reconnect(){ls.set("eag_mt5_off",false);openedOnce=false;poll().then(schedule);if(S.isOpen())rerender()}
/* ---------- clic derecho en el gráfico: operar aquí ---------- */
function ctxItems(price){if(!S||!(S.O&&S.O.admin))return[];if(OFF())return[{k:"mt5on",t:"⏻ Conectar MT5"}];if(!st)return[];
  const n=mtSym(),i=symInfo(n),lot=S.fmtLot(+qtLot()||0),P=+price,L=[];
  if(online()&&i){const d=+i.digits||decOf(n),px=(+P).toFixed(d),bk=P<+i.ask?"Buy Limit":"Buy Stop",sk=P>+i.bid?"Sell Limit":"Sell Stop";
    L.push({k:"mt5buy",t:`▲ Comprar ${lot} a mercado`,c:"up"},{k:"mt5sell",t:`▼ Vender ${lot} a mercado`,c:"dn"},{k:"mt5bp",t:`${bk} ${lot} en ${px}`},{k:"mt5sp",t:`${sk} ${lot} en ${px}`})}
  L.push({k:"mt5qt",t:G.qt.on?"✓ Operar con un clic (ocultar botones)":"⚡ Operar con un clic (botones en el gráfico)"},{k:"mt5tb",t:tb&&!tb.hidden?"Ocultar terminal MT5":"☰ Terminal MT5 abajo"});
  return L}
async function ctxDo(k,price){const n=mtSym(),i=symInfo(n);let vol=+qtLot()||0;if(i&&+i.vol_step>0)vol=Math.round(vol/(+i.vol_step))*(+i.vol_step);vol=Math.round(vol*1e6)/1e6;
  const real=st&&st.account&&st.account.trade_mode==="real",ask=t=>!(real&&S.cfg.confirmReal)||confirm(t+" en cuenta REAL?");
  if(k==="mt5on")return reconnect();if(k==="mt5qt"){G.qt.on=!G.qt.on;saveG();paintQT();if(S.isOpen())rerender();return}
  if(k==="mt5tb"){if(tb&&!tb.hidden){tb.hidden=true;tbUserHid=true;try{sessionStorage.setItem("eag_mt5_tbhid","1")}catch(e){}dockApply()}else openTB();return}
  if(!online()||!i){toast("MT5 sin conexión o sin cotización");return}if(!(vol>0)){toast("Pon un lote válido en los botones de un clic");return}
  if(k==="mt5buy"||k==="mt5sell"){const side=k==="mt5buy"?"buy":"sell";if(!ask(`¿${side==="buy"?"Comprar":"Vender"} ${vol}`))return;await send("open_market",{symbol:n,side,volume:vol,comment:"EAG Charts clic derecho"});return}
  if(k==="mt5bp"||k==="mt5sp"){const d=+i.digits||decOf(n),P=+(+price).toFixed(d),side=k==="mt5bp"?"buy":"sell",ot=side==="buy"?(P<+i.ask?"buy_limit":"buy_stop"):(P>+i.bid?"sell_limit":"sell_stop");
    if(!ask(`¿Poner ${ORDN[ot]} ${vol} en ${P}`))return;await send("open_pending",{symbol:n,order_type:ot,volume:vol,price:P,comment:"EAG Charts clic derecho"})}}
window.EAGMT5B={ctxItems,ctxDo,disconnect,reconnect,
  init(shared){S=shared;S.addBroker("mt5",BROKER)},
  render,
  onOpen(){poll().then(schedule)},
  onChange(){confirmAsk=null;ensureWatch();paintQT();if(S.isOpen()&&S.cfg.broker==="mt5")rerender()},
  autoConnect(){if(OFF())return;if(ls.get(LS_ACC,null)||G.tb.open)poll().then(()=>{schedule();if(G.tb.open)openTB(true)})},
  /* operaciones cerradas de un mercado del gráfico (para el historial con flechas, como en MT5) */
  historyFor:tk=>!st||!Array.isArray(st.history)?[]:st.history.filter(h=>tickerOf(h.symbol)===tk&&+h.open_time&&+h.time).map(h=>({id:"mt5:"+(h.deal||h.position),side:h.type==="sell"?"sell":"buy",
    openT:+h.open_time*1000,openP:+h.open_price,closeT:+h.time*1000,closeP:+h.price,profit:+((+h.profit||0)+(+h.commission||0)+(+h.swap||0)).toFixed(2),tag:"MT5 "+S.fmtLot(h.volume)})),
  history:()=>st&&Array.isArray(st.history)?{login:st.login,server:st.server,name:st.name,currency:st.currency,deals:st.history.slice()}:null,
  _test:{state:()=>st,cmds:()=>cmds,poll}};
})();
