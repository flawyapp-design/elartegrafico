/* EAG Charts · Directos de Nicolás.
   - Cualquier usuario activa "Avisarme cuando Nicolás esté en vivo": el celular pide permiso, se suscribe a las
     notificaciones y queda marcado (profiles.live_alerts). Solo a ellos les llega el aviso del directo.
   - El admin marca "Estoy en vivo" (título, enlace de TikTok y, si transmite también en YouTube, ese enlace) y avisa.
   - Con la página abierta: cuando hay directo sale un aviso arriba y la pestaña "En vivo" en Multimedia.
   Necesita supabase/directos.sql y la función send-push actualizada. */
(function(){
"use strict";
let X=null,LIVE=null,lastKey="",timer=null,mine=null;
const esc=s=>String(s==null?"":s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const N=()=>window.EAGN;
const ls={get:k=>{try{return localStorage.getItem(k)}catch(e){return null}},set:(k,v)=>{try{localStorage.setItem(k,v)}catch(e){}}};
const isIOS=()=>/iP(hone|ad|od)/.test(navigator.userAgent)||(navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1);
const standalone=()=>matchMedia("(display-mode: standalone)").matches||navigator.standalone===true;
const pushOK=()=>"serviceWorker" in navigator&&"PushManager" in window&&"Notification" in window;
const b64u=s=>{const p="=".repeat((4-s.length%4)%4),b=atob((s+p).replace(/-/g,"+").replace(/_/g,"/"));return Uint8Array.from([...b].map(c=>c.charCodeAt(0)))};

/* ---------- suscribir este celular/navegador ---------- */
async function swReg(){let r=await navigator.serviceWorker.getRegistration("/").catch(()=>null);if(!r)r=await navigator.serviceWorker.register("/sw.js").catch(()=>null);
  if(!r)throw new Error("No se pudo preparar el aviso. Recarga la página e inténtalo otra vez.");
  for(let i=0;i<50&&!r.active;i++)await new Promise(ok=>setTimeout(ok,100));return r}
async function subscribe(){
  if(!pushOK()){if(isIOS()&&!standalone())throw new Error("En iPhone primero instala los charts: en Safari toca Compartir → «Agregar a inicio», ábrelos desde ahí y activa el aviso.");
    throw new Error("Este navegador no permite notificaciones. Prueba con Chrome o instala los charts en tu celular.")}
  const perm=await Notification.requestPermission();
  if(perm!=="granted")throw new Error(perm==="denied"?"Bloqueaste las notificaciones de esta página. Actívalas en los ajustes del navegador y vuelve a intentarlo.":"No se activaron las notificaciones.");
  const reg=await swReg(),key=await X.API.pushKey();
  let sub=await reg.pushManager.getSubscription();if(!sub)sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:b64u(key)});
  await X.API.savePushSub(sub,navigator.userAgent)}
async function setAlerts(on){
  if(!X.logged()){X.toast("Inicia sesión para activar el aviso de los directos.");return false}
  try{if(on)await subscribe();await X.API.setLiveAlerts(on);mine=!!on;ls.set("eag_live_ask","done");
    X.toast(on?"🔴 Listo: te aviso en el celular cuando Nicolás esté en vivo.":"Ya no te aviso de los directos.");refreshCard();return true}
  catch(e){X.toast(esc(e.message||"No se pudo activar el aviso"));return false}}
async function myAlerts(){if(mine!=null)return mine;try{mine=!!(await X.API.myLiveAlerts())}catch(e){mine=false}return mine}

/* invitación (una vez; si la cierra, vuelve a preguntar en 7 días) */
async function maybeAsk(){if(!X.logged()||X.isAdmin())return;const a=ls.get("eag_live_ask");if(a==="done")return;if(a&&Date.now()-(+a)<7*864e5)return;
  if(await myAlerts()){ls.set("eag_live_ask","done");return}
  ls.set("eag_live_ask",String(Date.now()));
  N()&&N().banner({key:"live-ask",cat:"sistema",icon:"🔴",tint:"#f23645",title:"¿Te aviso cuando esté en vivo?",body:"Te llega una notificación al celular apenas empiece un directo. Solo eso, nada más.",
    sticky:true,act:{label:"Activar aviso",fn:()=>setAlerts(true)}})}

/* ---------- estado del directo ---------- */
async function poll(){let L=null;try{L=await X.API.liveStatus()}catch(e){return}
  const was=LIVE&&LIVE.is_live;LIVE=L;const k=L&&L.is_live?(L.started_at||"1"):"";
  try{window.EAGMultimedia&&window.EAGMultimedia.setLive&&window.EAGMultimedia.setLive(L)}catch(e){}
  if(k&&k!==lastKey){lastKey=k;if(ls.get("eag_live_seen")!==k&&!X.isAdmin()){ls.set("eag_live_seen",k);
      N()&&N().banner({key:"live-now",cat:"sistema",icon:"🔴",tint:"#f23645",title:"Nicolás está en vivo",body:L.title||"Entra ya al directo",sticky:true,important:true,act:{label:"Ver el directo",fn:watch}})}}
  if(!k){lastKey="";if(was)try{N()&&N().banner({key:"live-now",cat:"sistema",icon:"⏹",title:"Terminó el directo",body:"Gracias por estar. Te aviso en el próximo.",ms:5000})}catch(e){}}
  refreshCard()}
function watch(){if(window.EAGMultimedia){window.EAGMultimedia.open("live")}else if(LIVE&&LIVE.tiktok_url)open(LIVE.tiktok_url,"_blank","noopener")}

/* ---------- panel del admin: "Estoy en vivo" ---------- */
async function adminPanel(){if(!X.isAdmin())return;let L=LIVE;try{L=await X.API.liveStatus()}catch(e){}L=L||{};let cnt="…";
  const m=document.createElement("div");m.className="dl-ov";m.innerHTML=`<div class="dl-box" role="dialog" aria-modal="true" aria-label="Directo">
    <div class="dl-h"><b>${L.is_live?"🔴 Estás en vivo":"Avisar que estoy en vivo"}</b><button class="dl-x" aria-label="Cerrar">✕</button></div>
    <label>Título del directo<input name="t" maxlength="120" value="${esc(L.is_live?L.title:"")}" placeholder="Ej.: Operando Boom y Crash en vivo"></label>
    <label>Enlace de TikTok<input name="tk" value="${esc(L.tiktok_url||"https://www.tiktok.com/@el_arte_grafico/live")}"></label>
    <label>Enlace de YouTube <small>(opcional: si también transmites en YouTube, se ve dentro de los charts con su chat)</small><input name="yt" value="${esc(L.youtube_url||"")}" placeholder="https://youtube.com/live/…"></label>
    <label class="dl-chk"><input type="checkbox" name="push" checked><span>Avisar al celular a <b class="dl-n">${cnt}</b> personas que activaron el aviso (y a Discord)</span></label>
    <div class="dl-act">${L.is_live?`<button class="btn dl-end">Terminé el directo</button>`:""}<button class="btn gold dl-go">${L.is_live?"Actualizar":"🔴 Estoy en vivo"}</button></div></div>`;
  document.body.appendChild(m);const q=s=>m.querySelector(s),close=()=>m.remove();
  X.API.adminLiveCount().then(n=>{q(".dl-n").textContent=n||0}).catch(()=>{q(".dl-n").textContent="?"});
  m.onclick=e=>{if(e.target===m)close()};q(".dl-x").onclick=close;
  q(".dl-go").onclick=async()=>{const b=q(".dl-go");b.disabled=true;const t=q("[name=t]").value.trim(),tk=q("[name=tk]").value.trim(),yt=q("[name=yt]").value.trim(),first=!L.is_live;
    try{const r=await X.API.adminSetLive({on:true,title:t,tiktok:tk,youtube:yt});
      if(first&&q("[name=push]").checked){const url=location.origin+location.pathname+"?live=1";
        try{const s=await X.API.sendPush({title:"🔴 Nicolás está en vivo",body:t||"Entra ya al directo de El Arte Gráfico",url,audience:"lives",tag:"live"});X.toast(`🔴 Estás en vivo. Aviso enviado a ${s&&s.sent!=null?s.sent:0} celulares.`)}
        catch(e){X.toast("Quedó en vivo, pero no se pudo enviar el aviso: "+esc(e.message))}}
      else X.toast(first?"🔴 Estás en vivo.":"Directo actualizado.");
      close();poll()}catch(e){X.toast(esc(e.message||"No se pudo marcar el directo"));b.disabled=false}};
  const end=q(".dl-end");end&&(end.onclick=async()=>{end.disabled=true;try{await X.API.adminSetLive({on:false});X.toast("Directo terminado.");close();poll()}catch(e){X.toast(esc(e.message));end.disabled=false}})}

/* tarjetas de Exclusivas se repintan con el estado */
function refreshCard(){try{window.EAGExclusivas&&window.EAGExclusivas.repaint&&window.EAGExclusivas.repaint()}catch(e){}}

window.EAGDirectos={
  init(o){X=o;poll();timer=setInterval(()=>{if(!document.hidden)poll()},45000);document.addEventListener("visibilitychange",()=>{if(!document.hidden)poll()});
    setTimeout(maybeAsk,25000);myAlerts().then(refreshCard);
    if(/[?&]live=1\b/.test(location.search))setTimeout(watch,1500)},
  live:()=>LIVE,isLive:()=>!!(LIVE&&LIVE.is_live),alertsOn:()=>!!mine,
  toggleAlerts:()=>setAlerts(!mine),adminPanel,watch,poll};
})();
