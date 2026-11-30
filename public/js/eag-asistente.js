/* EAG Charts · Asistente "Arte" (solo administradores)
   Le hablas (o escribes) y Claude entiende lo que quieres hacer en el gráfico; las acciones se hacen aquí mismo
   y te responde en voz alta. La clave de la API nunca pasa por el navegador: la usa el servidor /api/asistente.
   - Botón 🎙 (o mantén presionada la tecla Alt+A) para hablar.
   - "Oye Arte": si activas la escucha continua, basta con decir "Oye Arte, ..." */
(function(){
"use strict";
const AIC={"voz": "<svg viewBox=\"0 0 24 24\" width=\"17\" height=\"17\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M11 5 6 9H2v6h4l5 4V5z\"/><path d=\"M15.5 8.5a5 5 0 0 1 0 7\"/><path d=\"M19 5a10 10 0 0 1 0 14\"/></svg>", "mute": "<svg viewBox=\"0 0 24 24\" width=\"17\" height=\"17\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M11 5 6 9H2v6h4l5 4V5z\"/><path d=\"m22 9-6 6\"/><path d=\"m16 9 6 6\"/></svg>", "oye": "<svg viewBox=\"0 0 24 24\" width=\"17\" height=\"17\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M6 8.5a6 6 0 1 1 12 0c0 3-2 4.5-3 5.5s-1 2-1 3a3 3 0 0 1-6 0\"/><path d=\"M10 9a2 2 0 1 1 4 0\"/></svg>", "convo": "<svg viewBox=\"0 0 24 24\" width=\"17\" height=\"17\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z\"/><path d=\"M8 9h8M8 13h5\"/></svg>", "set": "<svg viewBox=\"0 0 24 24\" width=\"17\" height=\"17\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6\"/></svg>", "min": "<svg viewBox=\"0 0 24 24\" width=\"17\" height=\"17\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M5 12h14\"/></svg>", "x": "<svg viewBox=\"0 0 24 24\" width=\"17\" height=\"17\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M18 6 6 18M6 6l12 12\"/></svg>"};
let X=null,pan=null,btn=null,rec=null,listening=false,wake=null,hist=[],busy=false,talking=false,glow=null,convo=false;
const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
const cfg=()=>{const S=X.SAVE;if(!S.arte||typeof S.arte!=="object")S.arte={};const d={voz:true,oye:false,min:false,x:null,y:null,rate:1.05,vol:1,alias:{},notas:[]};for(const k in d)if(S.arte[k]===undefined)S.arte[k]=d[k];return S.arte};
const esc=s=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));

/* ---------- voz que responde ---------- */
let voice=null;function pickVoice(){const V=speechSynthesis.getVoices()||[];voice=V.find(v=>/es[-_](CO|MX|US|419)/i.test(v.lang)&&/natural|neural|google|paulina|sabina|dalia|salome/i.test(v.name))||V.find(v=>/^es/i.test(v.lang))||null}
try{pickVoice();speechSynthesis.onvoiceschanged=pickVoice}catch(e){}
/* ---------- GPT para oír y hablar, con respaldo automático en el dictado y la voz de Google (navegador) ---------- */
const OAI={ok:false,off:0,warned:false};
const gptOn=()=>OAI.ok&&Date.now()>OAI.off;
function gptFail(j){if(j&&j.sinCreditos){OAI.off=Date.now()+30*60e3;if(!OAI.warned){OAI.warned=true;X.toast("GPT sin créditos: por ahora uso el dictado y la voz de Google.")}}}
/* graba siempre los últimos ~20 s del micrófono (solo en este navegador) para mandar a GPT únicamente lo que dijiste tras "Oye Arte" */
const MIC={st:null,ac:null,ring:[],rate:48000,on:false,
  async start(){if(this.on||!navigator.mediaDevices)return;this.on=true;try{
      this.st=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true,channelCount:1,voiceIsolation:true}});
      this.ac=new (window.AudioContext||window.webkitAudioContext)();this.rate=this.ac.sampleRate;const src=this.ac.createMediaStreamSource(this.st),pr=this.ac.createScriptProcessor(4096,1,1);
      pr.onaudioprocess=e=>{const d=new Float32Array(e.inputBuffer.getChannelData(0));this.ring.push({t:performance.now(),d});const lim=performance.now()-20000;while(this.ring.length&&this.ring[0].t<lim)this.ring.shift()};
      src.connect(pr);const g=this.ac.createGain();g.gain.value=0;pr.connect(g);g.connect(this.ac.destination);this.pr=pr}catch(e){this.on=false}},
  stop(){if(!this.on)return;this.on=false;try{this.st.getTracks().forEach(t=>t.stop())}catch(e){}try{this.ac.close()}catch(e){}this.ring=[];this.st=null;this.ac=null},
  /* audio entre t0 y ahora, en WAV 16 kHz (base64) */
  wav(t0){const ch=this.ring.filter(c=>c.t>=t0);if(!ch.length)return null;let n=0;ch.forEach(c=>n+=c.d.length);if(n<this.rate*.35)return null;const all=new Float32Array(n);let o=0;ch.forEach(c=>{all.set(c.d,o);o+=c.d.length});
    const R=16000,ratio=this.rate/R,m=Math.floor(n/ratio),pcm=new Int16Array(m);for(let i=0;i<m;i++){const a=Math.floor(i*ratio),b=Math.min(n,Math.floor((i+1)*ratio));let sum=0;for(let j=a;j<b;j++)sum+=all[j];const v=Math.max(-1,Math.min(1,sum/Math.max(1,b-a)));pcm[i]=v<0?v*32768:v*32767}
    const buf=new ArrayBuffer(44+pcm.length*2),dv=new DataView(buf),W=(p,s)=>{for(let i=0;i<s.length;i++)dv.setUint8(p+i,s.charCodeAt(i))};
    W(0,"RIFF");dv.setUint32(4,36+pcm.length*2,true);W(8,"WAVE");W(12,"fmt ");dv.setUint32(16,16,true);dv.setUint16(20,1,true);dv.setUint16(22,1,true);dv.setUint32(24,R,true);dv.setUint32(28,R*2,true);dv.setUint16(32,2,true);dv.setUint16(34,16,true);W(36,"data");dv.setUint32(40,pcm.length*2,true);
    new Int16Array(buf,44).set(pcm);let bin="";const u=new Uint8Array(buf);for(let i=0;i<u.length;i+=32768)bin+=String.fromCharCode.apply(null,u.subarray(i,i+32768));return btoa(bin)}};
const micNeeded=()=>cfg().oido!=="google"&&OAI.ok&&(cfg().oye||convo||listening);
function micSync(){if(micNeeded())MIC.start();else if(!listening&&!convo&&!cfg().oye)MIC.stop()}
async function api(body,ms){const token=await X.token();const ctl=new AbortController(),to=setTimeout(()=>ctl.abort(),ms||8000);
  try{const r=await fetch("/api/asistente",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(Object.assign({token},body)),signal:ctl.signal});const j=await r.json().catch(()=>({}));return r.ok?j:Object.assign({fail:true},j)}
  catch(e){return{fail:true}}finally{clearTimeout(to)}}
/* lo que dijiste desde t0: GPT si se puede; si no, lo que entendió Google */
let hearing=false;
async function hear(t0,gq,alts,silent,wake){const C=cfg();let q=(gq||"").trim();
  if(gptOn()&&C.oido!=="google"&&MIC.on){const a=MIC.wav(t0);if(a){hearing=true;paintBtn();const j=await api({action:"oir",audio:a,mime:"audio/wav"},7000);hearing=false;
      if(!j.fail&&j.text){let t=j.text.trim();if(wake){const m=t.toLowerCase().match(WAKE);if(m)t=t.slice(t.length-(m[1]||m[2]||"").length).trim()}if(t.replace(/[\s.,!¿?¡]/g,"").length>1){if(q&&norm(q)!==norm(t))alts=[q].concat(alts||[]);q=t}}
      else gptFail(j)}}
  q=q.replace(/^[\s,.:¡!¿?]+/,"").trim();
  if(q.length>1)ask(q,silent,alts);else if(convo)convoNext();else if(wake){say("Dime");setTimeout(()=>listen(true),600)}else startWake()}

function paintSet(){if(!pan)return;pan.querySelectorAll(".ar-g").forEach(l=>l.hidden=!OAI.ok);const v=pan.querySelector('[data-c="vozGpt"]');v&&(v.hidden=cfg().vozTipo==="google")}

/* sonidos cortos tipo Alexa: "te escucho" (sube) y "listo" (baja) */
let AC=null;function chime(up){try{AC=AC||new (window.AudioContext||window.webkitAudioContext)();if(AC.state==="suspended")AC.resume();const v=.12*Math.max(.2,cfg().vol!=null?+cfg().vol:1),t0=AC.currentTime;
  (up?[660,990]:[880,560]).forEach((f,i)=>{const o=AC.createOscillator(),g=AC.createGain();o.type="sine";o.frequency.value=f;o.connect(g);g.connect(AC.destination);const a=t0+i*.09;g.gain.setValueAtTime(0,a);g.gain.linearRampToValueAtTime(v,a+.015);g.gain.exponentialRampToValueAtTime(.0005,a+.16);o.start(a);o.stop(a+.18)})}catch(e){}}
/* interrumpirlo mientras habla (como Alexa): si le hablas, se calla y te escucha */
const STOP=/^\s*(?:arte[\s,]*)?(?:para|pare|basta|silencio|c[aá]llate|calla|ya|ya ya|stop|espera|alto|ok ya)\b/i;
const norm=t=>(t||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9ñ\s]/g," ");
let barge=null,sayText="";
function bargeStop(){if(barge){const b=barge;barge=null;b.onend=null;b.onresult=null;try{b.abort()}catch(e){}}}
function bargeStart(){if(!SR||barge||listening||!(convo||cfg().oye))return;stopWake();let b;try{b=new SR()}catch(e){return}barge=b;b.lang="es-CO";b.continuous=true;b.interimResults=true;
  const W=x=>x.length>2||/\d/.test(x),mine=new Set(norm(sayText).split(/\s+/).filter(W));let cap=false,fin="",sil=null,capAt=0;
  const done=()=>{clearTimeout(sil);bargeStop();const q=fin.trim();live("");if(q&&!STOP.test(q))hear(capAt-900,q,[],true,!!b.__wk);else if(convo)convoNext();else startWake()};
  b.onresult=e=>{let t="",ff="";for(let i=0;i<e.results.length;i++){const x=e.results[i][0].transcript;t+=x+" ";if(e.results[i].isFinal)ff+=x+" "}
    if(!cap){const raw=t.trim(),w=norm(raw).split(/\s+/).filter(W),nuevas=w.filter(x=>!mine.has(x)).length,wk=raw.toLowerCase().match(WAKE);
      /* lo que oye de su propia voz no cuenta: solo palabras que él no está diciendo */
      if(!(wk||STOP.test(raw)||(convo&&(nuevas>=2||(nuevas>=1&&nuevas/w.length>=.5)))))return;
      cap=true;capAt=performance.now();listening=true;stopSpeak();talking=false;btn&&btn.classList.remove("talk");listening=true;paintBtn();chime(true);
      b.__base=wk?(e.results.length):0;b.__wk=wk?((wk[1]||wk[2]||"").trim()):""}
    let tt="";for(let i=b.__base||0;i<e.results.length;i++)tt+=e.results[i][0].transcript+" ";fin=(b.__wk?b.__wk+" ":"")+tt;live(fin.trim());
    clearTimeout(sil);sil=setTimeout(()=>{listening=false;done()},STOP.test(fin)&&fin.trim().split(/\s+/).length<3?500:1600)};
  b.onend=()=>{if(barge!==b)return;barge=null;if(cap){listening=false;done()}else if(talking)setTimeout(bargeStart,100)};b.onerror=()=>{};try{b.start()}catch(e){barge=null}}
let AUD=null,sayN=0;
function stopSpeak(){sayN++;try{speechSynthesis.cancel()}catch(e){}if(AUD){const a=AUD;AUD=null;try{a.pause()}catch(e){}a.onended&&a.onended()}else if(talking&&!(window.speechSynthesis&&speechSynthesis.speaking)){talking=false;btn&&btn.classList.remove("talk");paintBtn()}}
const isSpeaking=()=>{try{if(speechSynthesis.speaking)return true}catch(e){}return!!AUD};
function talkOn(){talking=true;btn&&btn.classList.add("talk");paintBtn();bargeStart()}
function talkOff(){talking=false;btn&&btn.classList.remove("talk");paintBtn();if(barge&&!listening){bargeStop();if(!convo)setTimeout(startWake,300)}}
async function say(t){if(!cfg().voz||!t)return;stopSpeak();const n=sayN;sayText=t;const C=cfg(),txt=t.replace(/[*_#`]/g,"");
  if(gptOn()&&C.vozTipo!=="google"){talking=true;paintBtn();const j=await api({action:"hablar",texto:txt,voz:C.vozGpt||"coral"},9000);if(n!==sayN)return;talking=false;
    if(!j.fail&&j.audio){try{const a=new Audio("data:"+(j.mime||"audio/mpeg")+";base64,"+j.audio);a.volume=Math.max(0,Math.min(1,C.vol!=null?+C.vol:1));a.playbackRate=Math.max(.7,Math.min(1.6,(C.rate||1.05)/1.05));
        AUD=a;a.onplay=talkOn;a.onended=a.onerror=()=>{if(AUD===a)AUD=null;a.onended=a.onerror=null;talkOff()};await a.play();return}catch(e){AUD=null;talking=false}}
    else gptFail(j)}
  sayBrowser(txt)}
function sayBrowser(t){if(!window.speechSynthesis)return;try{speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(t);u.lang=voice?voice.lang:"es-CO";if(voice)u.voice=voice;u.rate=cfg().rate||1.05;u.volume=Math.max(0,Math.min(1,cfg().vol!=null?+cfg().vol:1));
  u.onstart=talkOn;u.onend=u.onerror=talkOff;speechSynthesis.speak(u)}catch(e){}}

/* ---------- escuchar ---------- */
/* hablar manteniendo una tecla (para lives con música): solo escucha mientras la tienes presionada */
let ptt=false;function pttEnd(){if(!ptt)return;ptt=false;try{rec&&listening&&setTimeout(()=>{try{rec.stop()}catch(e){}},250)}catch(e){}}
function listen(silent){silent=silent===true;if(!SR){X.toast("Tu navegador no deja usar el micrófono para dictar. Escríbeme en el cuadro del asistente.");open();return}
  if(listening){try{rec.stop()}catch(e){}return}stopWake();
  rec=new SR();rec.lang="es-CO";rec.interimResults=true;rec.continuous=true;rec.maxAlternatives=3;let fin="",sil=null,any=false,alts=[];
  /* termina cuando dejas de hablar ~1.6 s (o a los 7 s si no dijiste nada), en vez de cortarse al primer silencio corto */
  const arm=ms=>{clearTimeout(sil);sil=setTimeout(()=>{try{rec.stop()}catch(x){}},ptt?60000:ms)};arm(7000);
  rec.onresult=e=>{any=true;let t="";for(let i=e.resultIndex;i<e.results.length;i++){t+=e.results[i][0].transcript;if(e.results[i].isFinal){const R=e.results[i],pre=fin;fin+=R[0].transcript+" ";for(let j=1;j<Math.min(R.length,3);j++)alts.push((pre+R[j].transcript).trim())}}live(fin+t);arm(1600)};
  rec.onerror=e=>{if(e.error==="not-allowed"&&convo){convo=false;btn&&btn.classList.remove("convo")}if(e.error==="not-allowed")X.toast("Permite el micrófono para hablarle a Arte (candado de la barra de direcciones).")};
  rec.onend=()=>{clearTimeout(sil);listening=false;paintBtn();live("");const q=fin.trim();if(q)hear(t0,q,alts,silent,false);else if(convo)convoNext();else startWake()};
  stopSpeak();bargeStop();listening=true;micSync();const t0=performance.now()-250;paintBtn();if(!silent)open();else{bubble("Te escucho…");chime(true)}try{rec.start()}catch(e){listening=false;paintBtn()}}
/* "Oye Arte": escucha continua en segundo plano que solo reacciona a la palabra clave */
/* acepta cómo suele entenderlo el reconocedor cuando hablas normal: "oye arte", "oyarte", "hoy arte", "olle arte", "hey arte", "o arte"… */
const WAKE=/(?:^|\s)(?:oye|oie|olle|oyes|hoy|oy|hey|ey|hei|hola|o|ok|okay)\s*,?\s*(?:arte|harte|arté|arthe|artes)\b[\s,.:¡!¿?]*(.*)|(?:^|\s)(?:oyarte|oiarte|ollarte|heyarte)\b[\s,.:¡!¿?]*(.*)/i;
let woke=false,wokeT=null,wokeQ="",wokeAt=0,heardAt=0;
function wakeHit(q,al){clearTimeout(wokeT);const t0=(wokeAt||performance.now()-3500)-1200;woke=false;wokeAt=0;stopWake();q=(q||"").trim();if(q.length>2)hear(t0,q,al||[],true,true);else{say("Dime");setTimeout(()=>listen(true),600)}}
function startWake(){if(!SR||!cfg().oye||wake||listening||convo||barge||talking||document.hidden)return;try{wake=new SR();wake.lang="es-CO";wake.continuous=true;wake.interimResults=true;wake.maxAlternatives=5;
  const seen={};wake.onresult=e=>{for(let i=e.resultIndex;i<e.results.length;i++){const r=e.results[i];if(!(i in seen))seen[i]=performance.now();heardAt=seen[i];let m=null;for(let j=0;j<r.length&&!m;j++)m=(r[j].transcript||"").toLowerCase().match(WAKE);if(!m)continue;
    if(cfg().live&&!/\b(?:oye|hey|ey)\s*,?\s*arte\b/i.test(r[0].transcript||""))continue;
    const q=(m[1]||m[2]||"").trim();
    if(r.isFinal){if(!woke)wokeAt=seen[i];const al=[];for(let j=0;j<r.length;j++){const mm=(r[j].transcript||"").toLowerCase().match(WAKE);const qq=mm&&(mm[1]||mm[2]||"").trim();if(qq&&qq!==q.toLowerCase()&&!al.includes(qq))al.push(qq)}wakeHit(q,al.slice(0,3));return}
    /* lo oyó a medias: se ilumina ya y espera un momento a que termines la frase */
    wokeQ=q;if(!woke){woke=true;wokeAt=heardAt||performance.now();paintBtn()}clearTimeout(wokeT);wokeT=setTimeout(()=>{if(woke)wakeHit(wokeQ)},1500)}};
  wake.onend=()=>{wake=null;setTimeout(startWake,600)};wake.onerror=()=>{};wake.start();paintBtn()}catch(e){wake=null}}
function stopWake(){if(wake){const w=wake;wake=null;w.onend=null;try{w.stop()}catch(e){}}paintBtn()}

/* ---------- lo que se ve en pantalla (para tocar cualquier botón como lo harías tú) ---------- */
let UI=new Map(),uiSeq=0;
/* nunca se tocan solos: operar, pagar, borrar, salir… (si se piden, se confirma o se rechaza) */
const DANGER=/cerrar sesi|salir de la cuenta|eliminar|borrar todo|borrar todos|comprar|vender|\bbuy\b|\bsell\b|operar ya|abrir operaci|cerrar operaci|cerrar todas|enviar orden|pagar|suscrib|depositar|retirar|restaurar apariencia|desconectar/i;
const vis=e=>{if(!e.isConnected)return false;const r=e.getBoundingClientRect();if(r.width<4||r.height<4||r.bottom<0||r.right<0||r.top>innerHeight||r.left>innerWidth)return false;const cs=getComputedStyle(e);return cs.visibility!=="hidden"&&cs.display!=="none"&&+cs.opacity>0.05&&!!e.offsetParent};
const labelOf=e=>{let t=e.getAttribute("aria-label")||e.getAttribute("title")||"";const tx=(e.innerText||e.value||"").replace(/\s+/g," ").trim();if(!t||t.length<3)t=tx||t;else if(tx&&tx.length<30&&!t.includes(tx))t=tx+" — "+t;
  if(!t&&e.dataset){const d=Object.entries(e.dataset).map(([k,v])=>k+"="+v).join(" ");t=d}return t.slice(0,70)};
function scanUI(){const out=[];const seen=new Set();
  document.querySelectorAll('button,[role="button"],a[href],input,select,textarea,[data-t],[data-k],[data-cat],[data-a],.tfr,label.ci-sw,.ex-c').forEach(e=>{
    if(seen.has(e)||e.closest(".ar-pan,.ar-btn,.ar-bub")||e.closest(".trd,.mt5-tb,.mt5-dock,[data-trade]"))return;if(!vis(e))return;if(e.tagName==="INPUT"&&/password|hidden/i.test(e.type))return;
    seen.add(e);const lb=labelOf(e);if(!lb)return;let id=e.__arId;if(!id||UI.get(id)!==e){id="u"+(++uiSeq);e.__arId=id;UI.set(id,e)}
    const kind=e.tagName==="INPUT"?(e.type==="checkbox"?`casilla ${e.checked?"marcada":"sin marcar"}`:"campo"):e.tagName==="SELECT"?"lista":e.tagName==="TEXTAREA"?"campo":"";
    out.push({id,lb,kind,zone:e.closest(".smodal,.pop,.ex-pan,.ci-pan,.mir-win,.socp,.ntp,.tmore,.m5sheet")?"menú abierto":e.closest("#top")?"barra superior":e.closest(".dbar")?"barra de dibujo":e.closest(".wbar")?"barra del gráfico":""})});
  if(UI.size>1500){UI=new Map([...UI].slice(-600))}
  return out.slice(0,160)}
const uiText=L=>L.map(u=>`${u.id}: ${u.lb}${u.kind?" ("+u.kind+")":""}${u.zone?" ["+u.zone+"]":""}`).join("\n");

/* ---------- dibujos existentes (con id corto para editarlos) ---------- */
let DR=new Map();
function idxOf(L,ts,ms){if(!L.length)return 0;if(ts>=L[L.length-1].timestamp)return L.length-1+Math.round((ts-L[L.length-1].timestamp)/ms);if(ts<=L[0].timestamp)return Math.round((ts-L[0].timestamp)/ms);
  let a=0,b=L.length-1;while(b-a>1){const m=(a+b)>>1;if(L[m].timestamp<=ts)a=m;else b=m}return ts-L[a].timestamp<L[b].timestamp-ts?a:b}
function msK(L){return L.length>1?Math.max(1000,L[L.length-1].timestamp-L[L.length-2].timestamp):60000}
function drawList(k){if(!k.listOv)return[];const L=k.chart.getDataList(),ms=msK(L),last=L.length-1;let vr=null;try{vr=k.chart.getVisibleRange()}catch(e){}
  DR=new Map();const T=window.EAGTools?window.EAGTools.list():[];
  return k.listOv().slice(-40).map((d,i)=>{const sid="d"+(i+1);DR.set(sid,d.id);const ix=d.points.map(p=>idxOf(L,p.timestamp,ms)),vs=d.points.map(p=>p.value);
    const i0=Math.min(...ix),i1=Math.max(...ix),nm=(T.find(t=>t[0]===d.name)||[0,d.name.replace(/^eag/,"")])[1];
    return{id:sid,tipo:nm,box:d.box,arriba:Math.max(...vs),abajo:Math.min(...vs),precios:[...new Set(vs)].slice(0,4),desde:last-i0,hasta:last-i1,color:d.style&&d.style.color,texto:(d.extendData||{}).text,vis:d.visible,enPantalla:vr?i1>=vr.from&&i0<=vr.to:false}})}

/* ---------- lo que sabe del gráfico ---------- */
function context(deep){const P=X.active(),k=P&&P.kc;if(!k)return"";let s="";try{const sy=k.getSymbol(),pe=k.getPeriod(),L=k.chart.getDataList(),lk=L[L.length-1];const pr=sy.pricePrecision||3;const f=v=>(+v).toFixed(pr);
  s+=`Mercado activo: ${sy.name||sy.ticker} (ticker ${sy.ticker}) · temporalidad ${pe.text} · último precio ${lk?f(lk.close):"?"} · hora ${new Date().toLocaleString("es-CO")}\n`;
  const n=deep?80:20;s+=`Últimas ${Math.min(n,L.length)} velas (hora,apertura,máximo,mínimo,cierre):\n`+L.slice(-n).map(c=>[new Date(c.timestamp).toLocaleString("es-CO",{day:"2-digit",hour:"2-digit",minute:"2-digit"}),f(c.open),f(c.high),f(c.low),f(c.close)].join(",")).join("\n")+"\n";
  try{const D=drawList(k);if(D.length){s+="Dibujos en el gráfico (id: tipo · precios · velas atrás desde→hasta, 0 = vela actual, negativo = futuro · color · en pantalla). Para cambiarlos usa editar_dibujo:\n"+D.map(d=>`${d.id}: ${d.tipo}${d.texto?" «"+d.texto+"»":""} · ${d.box?`${f(d.abajo)}–${f(d.arriba)}`:d.precios.map(f).join(", ")} · ${d.desde}→${d.hasta} · ${d.color||""}${d.vis?"":" · oculto"}${d.enPantalla?" · en pantalla":""}`).join("\n")+"\n"}}catch(e){}
  try{const G=window.EAGGaps&&window.EAGGaps._last()[sy.ticker];if(G&&G.length)s+="Gaps pendientes: "+G.slice(0,10).map(g=>`${g.tf} ${f(g.lo)}–${f(g.hi)}`).join("; ")+"\n"}catch(e){}
  s+=`Espejo ${window.__eagMirror&&window.__eagMirror.state()?"abierto":"cerrado"}.\n`}catch(e){}
  if(cfg().mudo!==false)s+="Cuando solo ejecutas una orden (cambiar mercado, dibujar, abrir algo…), tu texto final debe ser mínimo (\"Listo\" o 2-4 palabras): no se lee en voz alta, solo suena un tono. Si es una consulta o pregunta, responde normal.\n";
  if(cfg().voz)s+="Tu respuesta se lee en voz alta: como Alexa, contesta en 1 o 2 frases cortas, directo al grano; si él pide detalle, ahí sí te extiendes.\n";
  if(convo)s+="Modo conversación activo: él te habla por voz de corrido; responde corto, natural y hablado (sin listas ni símbolos).\n";
  try{const C=cfg();s+=`Tu voz: volumen ${Math.round((C.vol!=null?C.vol:1)*100)}%, velocidad ${(C.rate||1.05).toFixed(2)}${C.voz?"":", en silencio"}.\n`}catch(e){}
  try{const W=window.EAGSpikes&&window.EAGSpikes.state();if(W)s+=`Vigilante de spikes: ${W.on?"encendido":"apagado"}; mercados: ${W.syms.length?W.syms.join(", "):"ninguno (aunque esté encendido no vigila nada)"}.\n`}catch(e){}
  try{const N=cfg().notas||[];if(N.length)s+="Cosas que él te pidió recordar (síguelas SIEMPRE; número: nota):\n"+N.map((n,i)=>`${i+1}: ${n}`).join("\n")+"\n"}catch(e){}
  try{const A=cfg().alias||{};const k2=Object.keys(A);if(k2.length)s+="Alias aprendidos (dice → significa): "+k2.map(x=>x+" → "+A[x]).join("; ")+"\n"}catch(e){}
  try{const A=X.settings();if(A.length)s+="Ajustes de Configuración (id = nombre [estado]): "+A.map(x=>`${x.id} = ${x.label} [${x.on?"encendido":"apagado"}]`).join("; ")+"\n"}catch(e){}
  try{s+="Herramientas de dibujo de EAG Charts (clave = nombre): "+window.EAGTools.list().map(t=>t[0]+"="+t[1]).join("; ")+"\n"}catch(e){}
  try{const U=scanUI();s+="Botones y controles visibles ahora (id: nombre) — con la herramienta tocar puedes usar cualquiera:\n"+uiText(U)+"\n"}catch(e){}
  s+="Mercados disponibles (ticker = nombre): "+X.markets().slice(0,160).map(m=>m.t+"="+m.n).join(", ");return s}

/* ---------- acciones ---------- */
const FEAT={espejo:()=>window.__eagMirror.start(),termino_de_hora:()=>window.EAGCierre.open(),marcar_vela:()=>X.active().kc.markTool(true),aviso_de_gap:()=>window.EAGGaps.open(),
  ver_solo_dibujos:a=>{const k=X.active().kc;k.hideCandles(a==="apagar"?false:a==="activar"?true:!k.hideCandles())},modo_clase:()=>X.tap("clb"),laser:()=>X.tap("lzb"),replay:()=>X.tap("rpb")||X.tap("prob"),
  journal:()=>window.EAGJournal&&window.EAGJournal.toggle(true),marcador:()=>{const b=document.querySelector(".pane.act .wtrk")||document.querySelector(".wtrk");b&&b.click()},aviso_swap:()=>window.EAGSwap&&window.EAGSwap.open(null),
  exclusivas:()=>window.EAGExclusivas.open(),pantalla_completa:()=>X.tap("fsb")};
/* ---------- análisis con datos reales (cualquier mercado y temporalidad, sin cambiar tu gráfico) ---------- */
const GR={"1m":60,"2m":120,"3m":180,"5m":300,"10m":600,"15m":900,"30m":1800,"1h":3600,"2h":7200,"4h":14400,"8h":28800,"1d":86400};
const tfKey=t=>{t=String(t||"").toLowerCase().replace(/\s/g,"");const m=t.match(/^([mhd])(\d+)$/);if(m)t=m[2]+m[1];return GR[t]?t:null};
const hm=t=>new Date(t).toLocaleTimeString("es-CO",{hour:"2-digit",minute:"2-digit",hour12:false});
const dhm=t=>{const d=new Date(t),n=new Date();return(d.toDateString()===n.toDateString()?"":d.toLocaleDateString("es-CO",{day:"2-digit",month:"short"})+" ")+hm(t)};
const med=A=>{if(!A.length)return 0;const B=A.slice().sort((x,y)=>x-y);return B[Math.floor(B.length/2)]};
const avg=A=>A.length?A.reduce((x,y)=>x+y,0)/A.length:0;
function curTk(){try{return X.active().kc.getSymbol().ticker}catch(e){return null}}
function precOf(tk,L){try{const k=X.active().kc;if(k.getSymbol().ticker===tk)return k.getSymbol().pricePrecision||3}catch(e){}let d=2;(L||[]).slice(-50).forEach(c=>{const x=String(c.close).split(".")[1];if(x)d=Math.max(d,Math.min(5,x.length))});return d}
/* velas: si es el mismo mercado y temporalidad del gráfico, usa las que ya están; si no, las pide */
async function velas(tk,tf,n){tk=tk||curTk();const g=GR[tf];n=Math.max(1,Math.min(3000,Math.round(n||300)));
  try{const k=X.active().kc;if(k.getSymbol().ticker===tk&&k.getPeriod().text===tf){const L=k.chart.getDataList();if(L.length>=Math.min(n,L.length)&&L.length>=n*.9)return L.slice(-n)}}catch(e){}
  if(!X.candles)throw new Error("sin acceso a velas");return(await X.candles(tk,g,Math.min(n,1000)))||[]}
function atr(L,p){p=p||14;const tr=[];for(let i=1;i<L.length;i++){const a=L[i],b=L[i-1];tr.push(Math.max(a.high-a.low,Math.abs(a.high-b.close),Math.abs(a.low-b.close)))}return avg(tr.slice(-p))}
const kindOf=tk=>/BOOM/i.test(tk)?"boom":/CRASH/i.test(tk)?"crash":"otro";

/* espera a que el gráfico termine de cargar (después de cambiar de mercado o temporalidad) */
async function ready(k){for(let i=0;i<40;i++){try{if(k.chart.getDataList().length&&!(k.busy&&k.busy()))return true}catch(e){}await new Promise(r=>setTimeout(r,150))}return false}
async function run(name,a){let P=X.active(),k=P&&P.kc;try{switch(name){
  case"cambiar_mercado":{const t=String(a.ticker||"").trim();if(!X.markets().some(m=>m.t===t))return`No encontré el mercado ${t}.`;X.setSym(t);await new Promise(r=>setTimeout(r,200));await ready(X.active().kc);return`Mercado cambiado a ${t}.`}
  case"cambiar_temporalidad":{const p=X.per(a.tf);if(!p)return"Temporalidad no válida.";k.setPeriod(p);await new Promise(r=>setTimeout(r,200));await ready(k);return`Temporalidad ${a.tf}.`}
  case"marcar_zona":{await ready(k);const L=k.chart.getDataList();if(!L.length)return"Sin velas.";const t0=L[Math.max(0,L.length-40)].timestamp,t1=L[L.length-1].timestamp;const hi=Math.max(+a.desde,+a.hasta),lo=Math.min(+a.desde,+a.hasta);
    const col=a.tipo==="compra"?"#089981":a.tipo==="venta"?"#f23645":null;const ex=Object.assign({},col?{color:col,fill:a.tipo==="compra"?"rgba(8,153,129,.14)":"rgba(242,54,69,.14)"}:{},a.texto?{text:a.texto}:{});
    k.importDrawings([{name:"eagZone",points:[{timestamp:t0,value:hi},{timestamp:t1,value:lo}],extendData:ex}]);return`Zona ${a.tipo||""} marcada entre ${lo} y ${hi}.`}
  case"linea_horizontal":{await ready(k);const L=k.chart.getDataList();k.importDrawings([{name:"horizontalStraightLine",points:[{timestamp:L[L.length-1].timestamp,value:+a.precio}]}]);return`Línea en ${a.precio}.`}
  case"borrar_dibujos":{if(a.cuales==="todos"){if(!confirm("¿Borrar TODOS los dibujos de este mercado?"))return"El usuario canceló.";k.clearDrawings();return"Dibujos borrados."}
    return k.removeLastDrawing()?"Último dibujo borrado.":"No hay dibujos."}
  case"usar_herramienta":{const T=window.EAGTools.list();const t=T.find(x=>x[0]===a.clave);if(!t)return"No existe esa herramienta.";k.startTool(a.clave);return`Herramienta "${t[1]}" lista: dibújala en el gráfico.`}
  case"dibujar":{await ready(k);const T=window.EAGTools.list();const t=T.find(x=>x[0]===a.clave);if(!t)return"No existe esa herramienta.";const L=k.chart.getDataList();if(!L.length)return"Sin velas.";
    const back=Math.max(2,Math.min(L.length-1,+a.velas_atras||30)),t0=L[L.length-1-back].timestamp,t1=L[L.length-1].timestamp;const p1=+a.precio,p2=a.precio2!=null?+a.precio2:null;
    if(!isFinite(p1))return"Falta el precio.";
    const pts=p2==null||!isFinite(p2)?[{timestamp:t0,value:p1},{timestamp:t1,value:p1}]:[{timestamp:t0,value:Math.max(p1,p2)},{timestamp:t1,value:Math.min(p1,p2)}];
    if(/^(horizontalStraightLine|horizontalRayLine|priceLine|eagClose)$/.test(a.clave))pts.length=1;
    k.importDrawings([{name:a.clave,points:pts,extendData:a.texto?{text:a.texto}:undefined}]);return`${t[1]} dibujada${p2!=null?` entre ${Math.min(p1,p2)} y ${Math.max(p1,p2)}`:` en ${p1}`}.`}
  case"aprender_alias":{const d=String(a.dice||"").toLowerCase().trim(),m=String(a.significa||"").trim();if(!d||!m)return"Faltan datos.";const C=cfg();C.alias[d]=m;X.save();return`Aprendido: "${d}" es ${m}.`}
  case"spikes":{const tk=String(a.mercado||curTk()||"").toUpperCase(),tf=tfKey(a.temporalidad)||"1m",kd=kindOf(tk);if(kd==="otro"&&!a.direccion)return"Los spikes son de Boom y Crash. Di la dirección (arriba/abajo) si es otro mercado.";
    const L=await velas(tk,tf,a.velas||(tf==="1m"?1000:500));if(L.length<30)return"No pude traer velas suficientes.";const P=precOf(tk,L),F=v=>(+v).toFixed(P);const up=a.direccion?a.direccion==="arriba":kd==="boom";
    const body=L.map(c=>Math.abs(c.close-c.open)),mb=med(body)||1e-9,mv=L.map(c=>up?c.high-c.open:c.open-c.low);
    const thr=Math.max(+a.minimo||0,mb*7,med(mv)*6);const S=[];
    for(let i=0;i<L.length;i++){if(mv[i]>=thr){const c=L[i];if(S.length&&S[S.length-1].i===i-1){const p=S[S.length-1];p.sz+=mv[i];p.ext=up?Math.max(p.ext,c.high):Math.min(p.ext,c.low);continue}S.push({i,t:c.timestamp,sz:mv[i],from:c.open,ext:up?c.high:c.low,close:c.close})}}
    const last=L[L.length-1],gms=GR[tf]*1000;if(!S.length)return`${tk} ${tf}: no hubo spikes en las últimas ${L.length} velas (${dhm(L[0].timestamp)} → ahora). Umbral usado: ${F(thr)} pts.`;
    const iv=S.slice(1).map((x,j)=>x.i-S[j].i),sz=S.map(x=>x.sz),big=S.reduce((m,x)=>x.sz>m.sz?x:m,S[0]),ls=S[S.length-1];
    const drift=[];for(let j=1;j<S.length;j++){const a0=S[j-1].i+1,b0=S[j].i-1;if(b0>a0)drift.push((L[b0].close-L[a0].open)/(b0-a0+1))}
    const n=Math.max(1,Math.min(30,Math.round(a.lista||8)));
    if(a.dibujar){try{const k=X.active().kc;if(k.getSymbol().ticker===tk){k.listOv().filter(d=>d.extendData&&d.extendData.spk).forEach(d=>k.removeOvId(d.id));
      k.importDrawings(S.slice(-60).map(x=>({name:up?"arrowMarkUp":"arrowMarkDown",points:[{timestamp:x.t,value:up?x.from:x.from}],styles:{polygon:{color:"#4d8bff",borderColor:"#4d8bff"}},extendData:{spk:1}})))}}catch(e){}}
    return`${tk} en ${tf}, ${L.length} velas (${dhm(L[0].timestamp)} → ${hm(last.timestamp)}). Spikes ${up?"hacia arriba":"hacia abajo"} (umbral ${F(thr)} pts):\n`+
      `Total: ${S.length} · tamaño promedio ${F(avg(sz))} · mediana ${F(med(sz))} · el más grande ${F(big.sz)} a las ${dhm(big.t)}\n`+
      (iv.length?`Cada cuánto: promedio ${avg(iv).toFixed(1)} velas (${Math.round(avg(iv)*gms/60000)} min) · mín ${Math.min(...iv)} · máx ${Math.max(...iv)} velas\n`:"")+
      `Último spike: ${dhm(ls.t)}, de ${F(ls.from)} a ${F(ls.ext)} = ${F(ls.sz)} pts · hace ${L.length-1-ls.i} velas (${Math.round((Date.now()-ls.t)/60000)} min)\n`+
      (drift.length?`Entre spikes el precio ${avg(drift)<0?"baja":"sube"} en promedio ${F(Math.abs(avg(drift)))} pts por vela\n`:"")+
      `Últimos ${Math.min(n,S.length)}: `+S.slice(-n).reverse().map(x=>`${dhm(x.t)} ${F(x.sz)}`).join(" · ")+(a.dibujar?"\nLos marqué con flechas azules.":"")}
  case"estadisticas":{const tk=String(a.mercado||curTk()||"").toUpperCase(),tf=tfKey(a.temporalidad)||(X.active().kc.getPeriod().text)||"5m";const L=await velas(tk,tf,a.velas||100);if(L.length<15)return"Sin velas suficientes.";
    const P=precOf(tk,L),F=v=>(+v).toFixed(P);let hi=L[0],lo=L[0];L.forEach(c=>{if(c.high>hi.high)hi=c;if(c.low<lo.low)lo=c});const px=L[L.length-1].close,R=hi.high-lo.low;
    const bull=L.filter(c=>c.close>=c.open).length;
    return`${tk} ${tf}, ${L.length} velas (${dhm(L[0].timestamp)} → ${hm(L[L.length-1].timestamp)}):\nMáximo ${F(hi.high)} (${dhm(hi.timestamp)}) · Mínimo ${F(lo.low)} (${dhm(lo.timestamp)}) · Rango ${F(R)} pts\n`+
      `Precio ${F(px)} = ${R?Math.round((px-lo.low)/R*100):0}% del rango · cambio neto ${px-L[0].open>=0?"+":""}${F(px-L[0].open)} pts (${((px/L[0].open-1)*100).toFixed(2)}%)\n`+
      `ATR 14: ${F(atr(L))} · cuerpo promedio ${F(avg(L.map(c=>Math.abs(c.close-c.open))))} · mecha promedio ${F(avg(L.map(c=>c.high-c.low)))} · ${Math.round(bull/L.length*100)}% velas alcistas`}
  case"niveles":{const tk=String(a.mercado||curTk()||"").toUpperCase(),tf=tfKey(a.temporalidad)||(X.active().kc.getPeriod().text)||"5m";const L=await velas(tk,tf,a.velas||400);if(L.length<30)return"Sin velas suficientes.";
    const P=precOf(tk,L),F=v=>(+v).toFixed(P),n=3,px=L[L.length-1].close,tol=Math.max(atr(L)*.35,px*1e-5);const piv=[];
    for(let i=n;i<L.length-n;i++){let h=true,l=true;for(let j=1;j<=n;j++){if(!(L[i].high>=L[i-j].high&&L[i].high>=L[i+j].high))h=false;if(!(L[i].low<=L[i-j].low&&L[i].low<=L[i+j].low))l=false}if(h)piv.push({v:L[i].high,t:L[i].timestamp});if(l)piv.push({v:L[i].low,t:L[i].timestamp})}
    piv.sort((x,y)=>x.v-y.v);const cl=[];piv.forEach(p=>{const c=cl[cl.length-1];if(c&&p.v-c.hi<=tol){c.p.push(p);c.hi=p.v}else cl.push({p:[p],hi:p.v})});
    const lv=cl.filter(c=>c.p.length>=2).map(c=>({v:avg(c.p.map(x=>x.v)),n:c.p.length,t:Math.max(...c.p.map(x=>x.t))}));
    const ab=lv.filter(x=>x.v>px).sort((x,y)=>x.v-y.v).slice(0,4),be=lv.filter(x=>x.v<=px).sort((x,y)=>y.v-x.v).slice(0,4);
    if(a.dibujar){try{const k=X.active().kc;if(k.getSymbol().ticker===tk){k.listOv().filter(d=>d.extendData&&d.extendData.lvl).forEach(d=>k.removeOvId(d.id));const T=k.chart.getDataList();const t=T[T.length-1].timestamp;
      k.importDrawings(ab.map(x=>({name:"horizontalStraightLine",points:[{timestamp:t,value:x.v}],styles:{line:{color:"#f23645",size:1,style:"dashed",dashedValue:[6,4]}},extendData:{lvl:1}})).concat(be.map(x=>({name:"horizontalStraightLine",points:[{timestamp:t,value:x.v}],styles:{line:{color:"#089981",size:1,style:"dashed",dashedValue:[6,4]}},extendData:{lvl:1}}))))}}catch(e){}}
    const f=x=>`${F(x.v)} (${x.n} toques, último ${dhm(x.t)}, a ${F(Math.abs(x.v-px))} pts)`;
    return`${tk} ${tf}, ${L.length} velas, precio ${F(px)}:\nResistencias arriba: ${ab.map(f).join(" · ")||"ninguna clara"}\nSoportes abajo: ${be.map(f).join(" · ")||"ninguno claro"}`+(a.dibujar?"\nLos puse como líneas punteadas (rojo resistencia, verde soporte).":"")}
  case"velas":{const tk=String(a.mercado||curTk()||"").toUpperCase(),tf=tfKey(a.temporalidad)||"5m";const L=await velas(tk,tf,Math.min(200,a.cantidad||40));if(!L.length)return"Sin velas.";const P=precOf(tk,L),F=v=>(+v).toFixed(P);
    return`${tk} ${tf} (hora · apertura máx mín cierre):\n`+L.map(c=>`${dhm(c.timestamp)} ${F(c.open)} ${F(c.high)} ${F(c.low)} ${F(c.close)}`).join("\n")}
  case"medir":{const A=+a.precio_a,B=+a.precio_b;if(!isFinite(A)||!isFinite(B))return"Faltan los dos precios.";const d=B-A;return`De ${A} a ${B}: ${d>=0?"+":""}${(+d.toFixed(5))} pts (${(d/A*100).toFixed(3)}%).`}
  case"termino_de_hora":{const E=window.EAGCierre;if(!E)return"No disponible.";const C=E.cfg();if(a.mascara)C.mask=a.mascara;if(a.fractal!=null)C.fr=Math.max(0,Math.min(5,Math.round(+a.fractal)));if(a.automatico!=null)C.auto=!!a.automatico;
    if(a.cada&&["15m","30m","1H","4H","1D"].includes(a.cada))C.every=a.cada;if(a.mercados)C.where=a.mercados==="abiertos"?"open":"fav";X.save();
    try{X.panes&&X.panes().forEach(p=>{try{p.kc.chart.scrollByDistance(1);p.kc.chart.scrollByDistance(-1)}catch(e){}})}catch(e){}
    let r=`Término de hora: borrar ${({auto:"auto (Boom arriba, Crash abajo)",up:"arriba",down:"abajo",off:"no"})[C.mask]}, ${C.fr?`deja terminar el fractal (${C.fr} velas)`:"corta todo"}, automático ${C.auto?"cada "+C.every:"apagado"}.`;
    if(a.marcar_ya){const o=await E.markNow(a.cada);r+=o.n?` Marqué el cierre de las ${hm(o.at)} en ${o.n} mercado(s).`:" No pude marcar el cierre ahora."}if(a.abrir_panel)E.open();return r}
  case"gaps":{const G=window.EAGGaps;if(!G)return"No disponible.";const C=G.cfg();if(!C.on){C.on=true;X.save()}const tk=curTk();await G.scan(true);const L=(G._last()[tk]||[]);const P=precOf(tk,L),F=v=>(+v).toFixed(P);let px=0;try{const D=X.active().kc.chart.getDataList();px=D[D.length-1].close}catch(e){}
    if(!L.length)return`${tk}: no hay gaps pendientes por rellenar en las temporalidades activas.`;const S=L.slice().sort((x,y)=>Math.abs((x.lo+x.hi)/2-px)-Math.abs((y.lo+y.hi)/2-px)).slice(0,8);
    return`${tk}: ${L.length} gaps pendientes. Más cercanos al precio (${F(px)}):\n`+S.map(g=>`${g.tf||""} ${F(g.lo)}–${F(g.hi)} (${g.up?"abajo del precio":"arriba del precio"}, desde ${dhm(g.t)})`).join("\n")+"\nLos dejé marcados en el gráfico."}
  case"tendencia_emas":{await ready(k);const L=k.chart.getDataList();if(L.length<30)return"Sin velas suficientes.";const P=(Array.isArray(a.periodos)&&a.periodos.length?a.periodos:[20,50,200]).map(n=>Math.round(+n)).filter(n=>n>1&&n<=500).slice(0,5);
    const pr=(k.getSymbol()||{}).pricePrecision||3,F=v=>(+v).toFixed(pr),C=L.map(c=>c.close),last=C.length-1,px=C[last];
    const ema=n=>{if(C.length<n)return null;const kk=2/(n+1),out=new Array(C.length).fill(null);let e=C.slice(0,n).reduce((x,y)=>x+y,0)/n;out[n-1]=e;for(let i=n;i<C.length;i++){e=C[i]*kk+e*(1-kk);out[i]=e}return out};
    const E=P.map(n=>({n,v:ema(n)}));const lines=[];
    E.forEach(({n,v})=>{if(!v){lines.push(`EMA ${n}: faltan velas (hay ${C.length})`);return}const now=v[last],b10=v[Math.max(n-1,last-10)],sl=now-b10;
      lines.push(`EMA ${n}: ${F(now)} · precio ${px>now?"ENCIMA":"DEBAJO"} (${px>now?"+":""}${F(px-now)}) · pendiente 10 velas ${sl>0?"sube":"baja"} ${F(Math.abs(sl))}`)});
    const ok=E.filter(e=>e.v);if(ok.length>=2){const vals=ok.map(e=>e.v[last]);const up=vals.every((x,i)=>i===0||vals[i-1]>x),dn=vals.every((x,i)=>i===0||vals[i-1]<x);
      lines.push(`Orden: ${up?"ALINEADAS ALCISTA (rápida arriba de la lenta)":dn?"ALINEADAS BAJISTA (rápida debajo de la lenta)":"mezcladas (sin tendencia clara)"}`);
      const f=ok[0].v,sl=ok[1].v;for(let i=last;i>Math.max(ok[1].n,last-60);i--){if(f[i-1]!=null&&sl[i-1]!=null&&(f[i]-sl[i])*(f[i-1]-sl[i-1])<0){lines.push(`Último cruce EMA ${ok[0].n}/${ok[1].n}: hace ${last-i} velas, ${f[i]>sl[i]?"alcista (dorado)":"bajista (de la muerte)"}`);break}}}
    if(a.mostrar!==false&&k.showEma)k.showEma(P);
    return`${k.getSymbol().name||k.getSymbol().ticker} ${k.getPeriod().text}, precio ${F(px)} (${C.length} velas):\n`+lines.join("\n")+(a.mostrar!==false?"\nPuse las EMAs en el gráfico.":"")}
  case"marcar_fractales":{await ready(k);const L=k.chart.getDataList();if(L.length<7)return"Sin velas suficientes.";const ms=msK(L),n=Math.max(1,Math.min(5,Math.round(+a.lados||2)));
    let from=0;if(a.velas>0)from=Math.max(0,L.length-Math.round(+a.velas));else{const h=+a.horas>0?+a.horas:3;const t0=L[L.length-1].timestamp-h*3600e3;while(from<L.length&&L[from].timestamp<t0)from++}
    const tipo=a.tipo||"ambos",pr=(k.getSymbol()||{}).pricePrecision||3,F=v=>(+v).toFixed(pr);
    /* quita los fractales que marcó antes (solo los suyos) */
    if(a.borrar_anteriores!==false)k.listOv().filter(d=>d.extendData&&d.extendData.fr).forEach(d=>k.removeOvId(d.id));
    const out=[],hi=[],lo=[];
    for(let i=Math.max(from,n);i<L.length-n;i++){const c=L[i];let up=tipo!=="bajos",dn=tipo!=="altos";
      for(let j=1;j<=n&&(up||dn);j++){if(!(c.high>L[i-j].high&&c.high>=L[i+j].high))up=false;if(!(c.low<L[i-j].low&&c.low<=L[i+j].low))dn=false}
      if(up){hi.push(c);out.push({name:"arrowMarkDown",points:[{timestamp:c.timestamp,value:c.high}],styles:{polygon:{color:"#f23645",borderColor:"#f23645"}},extendData:{fr:1,color:"#f23645"}});
        if(a.lineas)out.push({name:"horizontalRayLine",points:[{timestamp:c.timestamp,value:c.high},{timestamp:c.timestamp+ms,value:c.high}],styles:{line:{color:"#f23645",size:1,style:"dashed",dashedValue:[4,4]}},extendData:{fr:1}})}
      if(dn){lo.push(c);out.push({name:"arrowMarkUp",points:[{timestamp:c.timestamp,value:c.low}],styles:{polygon:{color:"#089981",borderColor:"#089981"}},extendData:{fr:1,color:"#089981"}});
        if(a.lineas)out.push({name:"horizontalRayLine",points:[{timestamp:c.timestamp,value:c.low},{timestamp:c.timestamp+ms,value:c.low}],styles:{line:{color:"#089981",size:1,style:"dashed",dashedValue:[4,4]}},extendData:{fr:1}})}}
    if(!out.length)return`No encontré fractales en ese rango (${L.length-from} velas de ${k.getPeriod().text}).`;k.importDrawings(out);
    return`Marqué ${hi.length} fractales altos y ${lo.length} bajos en ${L.length-from} velas de ${k.getPeriod().text}. Altos: ${hi.slice(-5).map(c=>F(c.high)).join(", ")||"—"}. Bajos: ${lo.slice(-5).map(c=>F(c.low)).join(", ")||"—"}.`}
  case"vigilar_spikes":{const W=window.EAGSpikes;if(!W)return"El vigilante de spikes no está disponible.";const M=X.markets().map(m=>m.t);
    const fix=L=>(L||[]).map(t=>String(t).trim().toUpperCase()).filter(t=>M.includes(t));const bad=[].concat(a.agregar||[],a.solo||[]).filter(t=>!M.includes(String(t).trim().toUpperCase())||!W.ok(String(t).trim().toUpperCase()));
    let cur=null;if(a.mercado_abierto){try{cur=X.active().kc.getSymbol().ticker}catch(e){}}
    const st=W.set({agregar:fix(a.agregar).concat(cur&&W.ok(cur)?[cur]:[]),quitar:fix(a.quitar),solo:a.solo?fix(a.solo):undefined,on:a.encender!=null?a.encender:(a.agregar||a.solo||a.mercado_abierto?true:undefined),show:a.mostrar_grafico,min:a.minimo});
    return`Vigilante de spikes ${st.on?"ENCENDIDO":"apagado"}; mercados vigilados: ${st.syms.length?st.syms.map(W.nm).join(", "):"NINGUNO (no sonará nada hasta marcar alguno)"}.`+(bad.length?` No pude agregar: ${bad.join(", ")} (no existe ese mercado).`:"")}
  case"recordar":{const t=String(a.nota||"").trim().slice(0,300);if(!t)return"Falta la nota.";const C=cfg();if(!Array.isArray(C.notas))C.notas=[];if(C.notas.length>=60)return"Ya tengo 60 notas: pídeme olvidar alguna primero.";C.notas.push(t);X.save();return`Guardado en mi memoria (nota ${C.notas.length}).`}
  case"olvidar_nota":{const C=cfg(),i=Math.round(+a.numero)-1;if(!Array.isArray(C.notas)||!C.notas[i])return"No tengo esa nota.";const t=C.notas.splice(i,1)[0];X.save();return`Olvidé: "${t}".`}
  case"cambiar_nota":{const C=cfg(),i=Math.round(+a.numero)-1;if(!Array.isArray(C.notas)||!C.notas[i])return"No tengo esa nota.";C.notas[i]=String(a.nota||"").trim().slice(0,300);X.save();return`Nota ${i+1} actualizada.`}
  case"olvidar_alias":{const C=cfg(),d=String(a.dice||"").toLowerCase().trim();if(!(d in C.alias))return"Ese alias no estaba guardado.";delete C.alias[d];X.save();return`Olvidé "${d}".`}
  case"alerta_precio":{X.alert(+a.precio);return`Abrí la alerta en ${a.precio} para que la confirmes.`}
  case"funcion":{const f=FEAT[a.nombre];if(!f)return"Función desconocida.";f(a.accion);return`${a.nombre.replace(/_/g," ")} ${a.accion||"abierto"}.`}
  case"ajuste":{const A=X.settings();const t=A.find(x=>x.id===a.id);if(!t)return"No encontré ese ajuste.";const ok=X.setSetting(a.id,a.encender!==false);return ok?`${t.label}: ${a.encender!==false?"encendido":"apagado"}.`:"No pude cambiar ese ajuste."}
  case"tocar":{const e=UI.get(a.id);if(!e||!e.isConnected)return"Ese botón ya no está en pantalla. Revisa la lista nueva.";const lb=labelOf(e);
    if(DANGER.test(lb)&&!confirm(`Arte quiere tocar "${lb}". ¿Lo permites?`))return"El usuario no lo permitió.";
    const before=new Set(scanUI().map(u=>u.id));try{e.scrollIntoView({block:"nearest"})}catch(x){}e.click();await new Promise(r=>setTimeout(r,450));
    const now=scanUI(),nu=now.filter(u=>!before.has(u.id));return`Toqué "${lb}".`+(nu.length?"\nApareció en pantalla:\n"+uiText(nu.slice(0,80)):"\nNo apareció nada nuevo.")+(a.ver_todo?"\nPantalla completa ahora:\n"+uiText(now):"")}
  case"escribir":{const e=UI.get(a.id);if(!e||!e.isConnected||!/^(INPUT|TEXTAREA)$/.test(e.tagName))return"Ese campo no está.";e.focus();e.value=String(a.texto||"");e.dispatchEvent(new Event("input",{bubbles:true}));e.dispatchEvent(new Event("change",{bubbles:true}));
    if(a.enter)e.dispatchEvent(new KeyboardEvent("keydown",{key:"Enter",bubbles:true}));await new Promise(r=>setTimeout(r,400));const now=scanUI();return`Escribí "${a.texto}".\nAhora en pantalla:\n`+uiText(now.filter(u=>u.zone==="menú abierto").slice(0,60))}
  case"cerrar_menus":{document.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true}));document.querySelectorAll(".smodal").forEach(m=>m.remove());return"Cerré los menús."}
  case"editar_dibujo":{await ready(k);const wid=DR.get(a.id);const d=wid&&k.listOv().find(x=>x.id===wid);if(!d)return"No encontré ese dibujo (la lista cambió). Revisa los ids de nuevo.";
    if(a.borrar){k.removeOvId(wid);return"Dibujo borrado."}
    const L=k.chart.getDataList(),ms=msK(L),last=L.length-1,tsAt=i=>i<=last&&i>=0?L[i].timestamp:i>last?L[last].timestamp+(i-last)*ms:L[0].timestamp+i*ms;
    let P=d.points.map(p=>({i:idxOf(L,p.timestamp,ms),v:p.value}));
    if(d.box){let l=Math.min(...P.map(p=>p.i)),r=Math.max(...P.map(p=>p.i)),t=Math.max(...P.map(p=>p.v)),b=Math.min(...P.map(p=>p.v));
      if(a.desde_velas_atras!=null)l=last-Math.round(+a.desde_velas_atras);if(a.hasta_velas_atras!=null)r=last-Math.round(+a.hasta_velas_atras);
      if(a.alargar_derecha)r+=Math.round(+a.alargar_derecha);if(a.alargar_izquierda)l-=Math.round(+a.alargar_izquierda);
      if(a.mover_velas){const n=Math.round(+a.mover_velas);l+=n;r+=n}
      if(a.precio_arriba!=null)t=+a.precio_arriba;if(a.precio_abajo!=null)b=+a.precio_abajo;if(a.mover_precio){t+=+a.mover_precio;b+=+a.mover_precio}
      if(r-l<1)return"Así el dibujo quedaría sin ancho; no lo cambié.";P=[{i:l,v:Math.max(t,b)},{i:r,v:Math.min(t,b)}]}
    else{const first=P.reduce((m,p,j)=>p.i<P[m].i?j:m,0),lastP=P.reduce((m,p,j)=>p.i>P[m].i?j:m,0);
      if(a.alargar_derecha)P[lastP].i+=Math.round(+a.alargar_derecha);if(a.alargar_izquierda)P[first].i-=Math.round(+a.alargar_izquierda);
      if(a.desde_velas_atras!=null)P[first].i=last-Math.round(+a.desde_velas_atras);if(a.hasta_velas_atras!=null&&P.length>1)P[lastP].i=last-Math.round(+a.hasta_velas_atras);
      if(a.mover_velas){const n=Math.round(+a.mover_velas);P.forEach(p=>p.i+=n)}if(a.mover_precio)P.forEach(p=>p.v+=+a.mover_precio);
      if(Array.isArray(a.precios))a.precios.forEach((v,j)=>{if(P[j]&&isFinite(+v))P[j].v=+v})}
    const ch={points:P.map(p=>({timestamp:tsAt(p.i),value:p.v}))};if(a.color)ch.color=a.color;if(a.grosor)ch.size=+a.grosor;if(a.texto!=null)ch.text=a.texto;if(a.bloquear!=null)ch.lock=!!a.bloquear;
    if(!k.editOv(wid,ch))return"No pude cambiar ese dibujo.";const n=drawList(k).find(x=>DR.get(x.id)===wid);
    const pr=(k.getSymbol()||{}).pricePrecision||3,F=v=>(+v).toFixed(pr);return n?`Listo. ${n.tipo} ahora: ${n.box?F(n.abajo)+"–"+F(n.arriba):n.precios.map(F).join(", ")} · velas ${n.desde}→${n.hasta}.`:"Listo."}
  case"ajustar_voz":{const C=cfg();if(a.volumen!=null)C.vol=Math.max(0,Math.min(1,+a.volumen/100));if(a.velocidad!=null)C.rate=Math.max(.7,Math.min(1.6,+a.velocidad));if(a.silencio!=null)C.voz=!a.silencio;X.save();
    if(pan){const v=pan.querySelector('[data-s="vol"]'),r=pan.querySelector('[data-s="rate"]');if(v){v.value=Math.round(C.vol*100);v.nextElementSibling.textContent=v.value+"%"}if(r){r.value=Math.round(C.rate*100);r.nextElementSibling.textContent=C.rate.toFixed(2)+"×"}const vb=pan.querySelector('[data-a="voz"]');vb&&(vb.innerHTML=C.voz?AIC.voz:AIC.mute)}
    return`Voz: volumen ${Math.round(C.vol*100)}%, velocidad ${C.rate.toFixed(2)}×${C.voz?"":", en silencio"}.`}
  case"vista":{const c=k.chart,bs=c.getBarSpace(),W=(k.el&&k.el.querySelector(".wchart")||{}).clientWidth||c.getSize().width||800,n=+a.cantidad;
    switch(a.accion){case"acercar":c.setBarSpace(Math.min(60,bs*(n>1?n:1.6)));return"Acerqué el gráfico.";case"alejar":c.setBarSpace(Math.max(1,bs/(n>1?n:1.6)));return"Alejé el gráfico.";
      case"izquierda":c.scrollByDistance((n>0?n:40)*bs,300);return`Me moví ${n>0?n:40} velas al pasado.`;case"derecha":c.scrollByDistance(-(n>0?n:40)*bs,300);return`Me moví ${n>0?n:40} velas hacia el presente.`;
      case"ultimas":{const N=n>3?n:100;c.setBarSpace(Math.max(1,Math.min(60,(W-70)/N)));c.scrollToRealTime(200);return`Mostrando las últimas ${N} velas.`}
      case"ajustar":try{k.autoScale?k.autoScale():c.setPaneOptions({id:"candle_pane",axisOptions:{scrollZoomEnabled:true}})}catch(e){}c.scrollToRealTime(200);return"Ajusté la escala.";
      case"lupa":k.zoomTool(true);return"Lupa lista: encierra la parte que quieres ver de cerca."}return"Acción de vista desconocida."}
  case"mover_grafico":{if(!a.a||a.a==="ahora"){k.chart.scrollToRealTime(300);return"Al presente."}const t=Date.parse(a.a);if(!isFinite(t))return"Fecha no válida.";k.chart.scrollToTimestamp(t,300);return"Gráfico movido."}
  }}catch(e){return"No se pudo: "+e.message}return"Acción desconocida."}

/* ---------- conversación ---------- */
async function call(messages,deep){const token=await X.token();const r=await fetch("/api/asistente",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({token,messages,analisis:deep})});
  const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.error==="falta_clave"?"Falta la clave de Anthropic en Vercel (ANTHROPIC_API_KEY).":j.error||("Error "+r.status));return j}
/* modo conversación: después de cada respuesta vuelve a escucharte solo, hasta que le digas que terminaron */
const CONVO_ON=/modo\s+(?:de\s+)?conversaci[oó]n|conversemos|hablemos un rato|vamos a conversar/i;
const CONVO_OFF=/(?:listo|bueno|gracias|ya|ok)?[\s,]*arte[\s,]*(?:ya\s+)?(?:terminamos|termina|terminemos|chao|adi[oó]s|hasta luego|pausa|para ya|eso es todo)|^\s*(?:ya\s+)?terminamos\b|^\s*eso es todo\b|sal(?:ir|te)? del modo conversaci|(?:quita|apaga|desactiva)(?:r)? (?:el )?modo conversaci/i;
/* si Arte te hizo una pregunta, espera tu respuesta una vez sin necesidad de "Oye Arte" */
function followUp(){const go=()=>{if(convo||listening||busy)return;if(barge||isSpeaking()||talking){setTimeout(go,250);return}listen(true)};setTimeout(go,350)}
function convoNext(){if(!convo)return;const go=()=>{if(!convo||listening||busy)return;if(barge){setTimeout(go,250);return}if(isSpeaking()||talking){setTimeout(go,250);return}listen(true)};setTimeout(go,350)}
function setConvo(on){convo=!!on;setTimeout(micSync,0);btn&&btn.classList.toggle("convo",convo);if(pan){const b=pan.querySelector('[data-a="convo"]');b&&b.classList.toggle("on",convo)}paintBtn();
  if(convo){stopWake();bubble("💬 Modo conversación: te escucho después de cada respuesta. Di \"Listo Arte, terminamos\" para pausar.",6000);say("Modo conversación activado. Te escucho.");convoNext()}
  else{try{rec&&listening&&rec.abort()}catch(e){}bubble("Conversación en pausa. Di \"Oye Arte\" cuando me necesites.",4500);say("Listo, quedo en pausa.");setTimeout(startWake,1500)}}
async function ask(q,silent,alts){if(convo&&CONVO_OFF.test(q)){add("yo",q);setConvo(false);return}if(!convo&&CONVO_ON.test(q)&&q.replace(CONVO_ON,"").replace(/[\s,.!¡¿?]|activa(r)?|pon(er|me)?|el|en|arte|oye/gi,"").length<3){add("yo",q);setConvo(true);return}
  if(busy)return;busy=true;paintBtn();if(!silent)open();add("yo",q);thinking(true);if(silent)bubble("“"+q+"”");
  const deep=/analiza|análisis|qué ves|que ves|cómo ves|como ves|explica|tendencia|qué opinas|que opinas|spike|mide|medir|mídeme|cu[aá]nto|cada cu[aá]nto|promedio|estad[ií]stica|soporte|resistencia|nivel|rango|m[aá]ximo|m[ií]nimo|compar|por qu[eé]|recomienda|estrategia|gap/i.test(q);
  /* el estado actual del gráfico va pegado a tu pedido (solo en este turno) */
  const turn=hist.length;hist.push({role:"user",content:`[Estado del gráfico]\n${context(deep)}\n\n[Lo que te pido${alts?" — dictado por voz":""}]\n${q}${alts&&alts.length?`\n(El dictado también pudo oír: ${[...new Set(alts)].filter(x=>x&&x!==q).slice(0,3).map(x=>"«"+x+"»").join(" / ")})`:""}`});let final="",fromVoice=!!alts,acted=false,failed=false;
  try{for(let step=0;step<8;step++){const j=await call(hist,deep);const C=j.content||[];hist.push({role:"assistant",content:C});
      const txt=C.filter(c=>c.type==="text").map(c=>c.text).join(" ").trim();if(txt)final=txt;
      const T=C.filter(c=>c.type==="tool_use");
      if(!T.length&&!txt){if(j.stop_reason==="max_tokens"&&step<7){hist.push({role:"user",content:[{type:"text",text:"Sigue: responde ya en una frase corta o usa la herramienta."}]});continue}final=final||"No me llegó respuesta. ¿Me lo repites?";break}
      if(!T.length||j.stop_reason!=="tool_use")break;
      const res=[];for(const t of T){const out=await run(t.name,t.input||{});acted=true;if(/^(No |Falta|Ese |El usuario|Así el dibujo|Función desconocida|Acción de vista desconocida|Temporalidad no válida|Fecha no válida|Sin velas)/.test(out))failed=true;add("acc","⚙ "+out);res.push({type:"tool_result",tool_use_id:t.id,content:out})}
      hist.push({role:"user",content:res})}
    /* como Alexa: si fue una orden y salió bien, no lee nada, solo suena "listo"; las consultas, preguntas y problemas sí se dicen */
    const quiet=cfg().mudo!==false&&acted&&!failed&&!/\?\s*["»)]*\s*$/.test(final||"");
    if(final){add("arte",final);if(quiet){chime(false);if(silent)bubble("✓ "+final,2500)}else{say(final);if(silent)bubble(final,6000)}}else if(acted&&silent){chime(false)}}
  catch(e){add("err",e.message);say("No pude conectarme: "+e.message);if(silent)bubble("⚠ "+e.message,6000)}
  finally{thinking(false);busy=false;setTimeout(paintBtn,0);
    /* turno terminado: se deja solo el texto (sin razonamiento interno ni el estado viejo del gráfico) para el próximo pedido */
    /* si la orden se cortó a mitad (error de red, etc.), cierra las acciones pendientes para no dañar las siguientes */
    try{const lm=hist[hist.length-1];if(lm&&lm.role==="assistant"&&Array.isArray(lm.content)){const ids=lm.content.filter(c=>c.type==="tool_use").map(c=>c.id);if(ids.length)hist.push({role:"user",content:ids.map(id=>({type:"tool_result",tool_use_id:id,content:"Interrumpido."}))})}}catch(e){}
    try{if(hist[turn])hist[turn].content=q;hist=hist.map(m=>m.role==="assistant"&&Array.isArray(m.content)?{role:"assistant",content:m.content.filter(c=>c.type!=="thinking"&&c.type!=="redacted_thinking")}:m).filter(m=>!(m.role==="assistant"&&Array.isArray(m.content)&&!m.content.length))}catch(e){}if(hist.length>30)hist=hist.slice(-20);while(hist.length&&(hist[0].role!=="user"||typeof hist[0].content!=="string"))hist.shift();if(convo)convoNext();else if(fromVoice&&/\?\s*["»)]*\s*$/.test(final||""))followUp();else startWake()}}

/* ---------- interfaz ---------- */
/* globito junto al botón para cuando hablas con "Oye Arte" sin abrir el chat */
let bT=0,arCard=null;function bubble(t,ms){if(!btn)return;
  /* sale arriba, con las demás notificaciones; si ya hay una de Arte, se actualiza */
  if(window.EAGN&&window.EAGN.banner){try{arCard=window.EAGN.banner({key:"arte",cat:"arte",title:"Arte",iconHtml:'<span class="ar-orb" style="width:22px;height:22px"></span>',body:t,ms:ms||4000,onClick:()=>open()});return}catch(e){}}
  let b=document.querySelector(".ar-bub");if(!b){b=document.createElement("div");b.className="ar-bub";b.onclick=()=>{b.remove();open()};(X.host()||document.body).appendChild(b)}
  b.textContent=t;const r=btn.getBoundingClientRect();b.style.right=Math.max(8,innerWidth-r.right)+"px";b.style.bottom=(innerHeight-r.top+10)+"px";clearTimeout(bT);bT=setTimeout(()=>b.remove(),ms||4000)}
/* brillo tipo Siri en los bordes de la pantalla: se ve cuando Arte te escucha, piensa o habla con el chat cerrado */
function paintGlow(){const closed=!pan||pan.hidden,st=!closed?"":listening||woke?"oye":busy||hearing?"piensa":talking?"habla":convo?"convo":"";
  if(!st){if(glow){glow.classList.remove("in");const g=glow;glow=null;setTimeout(()=>g.remove(),350)}return}
  if(!glow){glow=document.createElement("div");glow.className="ar-glow";glow.setAttribute("aria-hidden","true");glow.innerHTML='<b></b><i></i>';document.body.appendChild(glow);requestAnimationFrame(()=>glow&&glow.classList.add("in"))}
  glow.dataset.st=st}
function paintBtn(){try{paintGlow()}catch(e){}if(!btn)return;btn.classList.toggle("lit",!!(listening||busy||talking));btn.classList.toggle("on",listening);btn.classList.toggle("wake",!!wake);btn.title=listening?"Te escucho… (toca para terminar)":wake?'Di "Oye Arte…" o toca para hablar':"Hablar con Arte (Alt+A)"}
function live(t){const el=pan&&pan.querySelector(".ar-live");if(el){el.textContent=t;el.hidden=!t}}
function thinking(on){const el=pan&&pan.querySelector(".ar-dots");if(el)el.hidden=!on}
function add(who,t){if(!pan){open();pan.hidden=true}const box=pan.querySelector(".ar-log");const d=document.createElement("div");d.className="ar-m "+who;d.textContent=t;box.appendChild(d);box.scrollTop=box.scrollHeight}
function open(){if(pan){pan.hidden=false;return}const C=cfg();pan=document.createElement("div");pan.className="ar-pan";pan.setAttribute("role","dialog");pan.setAttribute("aria-label","Asistente Arte");
  pan.innerHTML=`<div class="ar-h"><span class="ar-orb"></span><div class="ar-ht"><b>Arte</b><small>Asistente</small></div><button data-a="voz" title="Voz de respuesta">${C.voz?AIC.voz:AIC.mute}</button><button data-a="oye" class="${C.oye?"on":""}" title='Escucha "Oye Arte"'>${AIC.oye}</button><button data-a="convo" class="${convo?"on":""}" title="Modo conversación (o di: Oye Arte, modo conversación)">${AIC.convo}</button><button data-a="set" title="Volumen y velocidad de la voz">${AIC.set}</button><button data-a="min" title="Minimizar">${AIC.min}</button><button data-a="x" title="Cerrar">${AIC.x}</button></div>
    <div class="ar-set" hidden><label>Volumen <input type="range" data-s="vol" min="0" max="100" step="5" value="${Math.round((C.vol!=null?C.vol:1)*100)}"><output>${Math.round((C.vol!=null?C.vol:1)*100)}%</output></label>
      <label class="ar-g" hidden>Oído <select data-c="oido"><option value="gpt">GPT (entiende mejor)</option><option value="google">Google (navegador)</option></select><i></i></label>
      <label class="ar-g" hidden>Voz <select data-c="vozTipo"><option value="gpt">GPT</option><option value="google">Google (navegador)</option></select><select data-c="vozGpt">${["coral","nova","shimmer","sage","alloy","ash","ballad","echo","fable","onyx","verse"].map(v=>`<option ${C.vozGpt===v?"selected":""}>${v}</option>`).join("")}</select></label>
      <label class="ar-ck"><input type="checkbox" data-k="live" ${C.live?"checked":""}> Modo live (música de fondo): solo reacciona a "Oye Arte" bien dicho</label>
      <p class="ar-tip">Con música en altavoz, lo más seguro: mantén <b>Option + Espacio</b> mientras le hablas y suelta para enviar.</p>
      <label class="ar-ck"><input type="checkbox" data-k="mudo" ${C.mudo!==false?"checked":""}> Órdenes en silencio (solo un tono, como Alexa)</label>
      <label>Velocidad <input type="range" data-s="rate" min="70" max="160" step="5" value="${Math.round((C.rate||1.05)*100)}"><output>${(C.rate||1.05).toFixed(2)}×</output></label></div>
    <div class="ar-log"><div class="ar-m arte">Hola Nicolás. Dime qué hago: "pon Crash 500 en 5 minutos", "márcame una zona de compra entre 15600 y 15650", "abre el espejo" o "¿qué ves en el gráfico?".</div></div>
    <div class="ar-live" hidden></div><div class="ar-dots" hidden><i></i><i></i><i></i></div>
    <form class="ar-in"><button type="button" class="ar-mic" title="Hablar"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M19 10v1a7 7 0 0 1-14 0v-1"/><path d="M12 18v4"/></svg></button><input placeholder="Escríbele a Arte…" aria-label="Mensaje para Arte"><button class="ar-go" title="Enviar">➤</button></form>`;
  (X.host()||document.body).appendChild(pan);pan.classList.toggle("min",!!C.min);
  pan.querySelector('[data-a="x"]').onclick=()=>{pan.hidden=true};
  pan.querySelector('[data-a="min"]').onclick=()=>{C.min=!C.min;X.save();pan.classList.toggle("min",C.min)};
  pan.querySelector('[data-a="voz"]').onclick=e=>{C.voz=!C.voz;X.save();e.currentTarget.innerHTML=C.voz?AIC.voz:AIC.mute;if(!C.voz)stopSpeak()};
  pan.querySelector('[data-a="convo"]').onclick=()=>setConvo(!convo);
  pan.querySelectorAll(".ar-set [data-k]").forEach(c=>c.onchange=()=>{C[c.dataset.k]=c.checked;X.save()});
  pan.querySelectorAll(".ar-set select").forEach(sl=>{const k=sl.dataset.c;if(k!=="vozGpt")sl.value=C[k]||"gpt";sl.onchange=()=>{C[k]=sl.value;X.save();micSync();paintSet();if(k!=="oido")say("Así sueno ahora.")}});paintSet();
  pan.querySelector('[data-a="set"]').onclick=e=>{const b=pan.querySelector(".ar-set");b.hidden=!b.hidden;e.currentTarget.classList.toggle("on",!b.hidden)};
  pan.querySelectorAll(".ar-set input").forEach(r=>{const out=r.nextElementSibling,k=r.dataset.s;r.oninput=()=>{const v=+r.value/100;C[k]=v;out.textContent=k==="vol"?r.value+"%":v.toFixed(2)+"×"};
    r.onchange=()=>{X.save();if(!C.voz){C.voz=true;pan.querySelector('[data-a="voz"]').innerHTML=AIC.voz}say("Así sueno ahora.")}});
  pan.querySelector('[data-a="oye"]').onclick=e=>{C.oye=!C.oye;X.save();e.currentTarget.classList.toggle("on",C.oye);if(C.oye){startWake();X.toast('👂 Di "Oye Arte" y lo que necesites.')}else stopWake();micSync()};
  pan.querySelector(".ar-mic").onclick=listen;
  pan.querySelector(".ar-in").onsubmit=e=>{e.preventDefault();const i=pan.querySelector(".ar-in input");const q=i.value.trim();if(q){i.value="";ask(q)}};
  const h=pan.querySelector(".ar-h");h.onpointerdown=e=>{if(e.target.closest("button"))return;e.preventDefault();const r=pan.getBoundingClientRect(),dx=e.clientX-r.left,dy=e.clientY-r.top;try{h.setPointerCapture(e.pointerId)}catch(x){}pan.classList.add("moving");
    h.onpointermove=ev=>{C.x=Math.round(ev.clientX-dx);C.y=Math.round(ev.clientY-dy);place()};h.onpointerup=()=>{h.onpointermove=null;pan.classList.remove("moving");X.save()}};
  place()}
function place(){if(!pan)return;const C=cfg(),W=innerWidth,H=innerHeight;const w=pan.offsetWidth||340,h=pan.offsetHeight||420;const x=C.x==null?W-w-20:C.x,y=C.y==null?H-h-90:C.y;pan.style.left=Math.max(4,Math.min(W-w-4,x))+"px";pan.style.top=Math.max(4,Math.min(H-60,y))+"px"}
function mount(){btn=document.createElement("button");btn.className="ar-btn";btn.innerHTML='<span class="ar-orb"></span><span class="t">Arte</span>';btn.onclick=e=>{e.stopPropagation();if(pan&&!pan.hidden&&!listening)listen();else{open();listen()}};
  btn.oncontextmenu=e=>{e.preventDefault();open()};(X.host()||document.body).appendChild(btn);paintBtn();
  addEventListener("keydown",e=>{if(e.altKey&&(e.key==="a"||e.key==="A"||e.code==="KeyA")&&!e.repeat){e.preventDefault();open();listen()}});
  /* Option/Alt + Espacio mantenido = hablarle a Arte (suelta para enviar) */
  addEventListener("keydown",e=>{if(e.altKey&&e.code==="Space"){e.preventDefault();if(e.repeat||ptt)return;ptt=true;if(convo)stopWake();listen(true)}},true);
  addEventListener("keyup",e=>{if(ptt&&(e.code==="Space"||e.key==="Alt"))pttEnd()},true);addEventListener("blur",pttEnd);
  document.addEventListener("visibilitychange",()=>{if(document.hidden)stopWake();else startWake()});
  addEventListener("resize",()=>requestAnimationFrame(place));startWake();
  const kick=()=>{if(cfg().oye&&!wake&&!listening)startWake()};addEventListener("pointerdown",kick,{capture:true,passive:true});addEventListener("keydown",kick,{capture:true})}
window.EAGArte={init(ctx){X=ctx;if(!X.isAdmin())return;mount();
    /* revisa una vez si la clave está puesta en Vercel */
    setTimeout(async()=>{try{const token=await X.token();const r=await fetch("/api/asistente",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({token,action:"status"})});const j=await r.json().catch(()=>({}));
      if(r.ok&&!j.key){btn.classList.add("nokey");btn.title="Falta poner ANTHROPIC_API_KEY en Vercel"}if(r.ok&&j.openai){OAI.ok=true;micSync();paintSet()}}catch(e){}},2500)},
  open,listen,ask,_ctx:d=>context(d),_run:run,_k:()=>X.active().kc};
})();
