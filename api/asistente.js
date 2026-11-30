/* Asistente "Arte" de EAG Charts (solo para administradores).
   - La clave de Anthropic vive SOLO aquí, en la variable de entorno ANTHROPIC_API_KEY de Vercel. Nunca llega al navegador.
   - Antes de usar la clave verifica con Supabase que quien pregunta es admin (con el token de su sesión).
   - El navegador manda la conversación y el estado del gráfico; Claude responde con texto y/o acciones (herramientas)
     que el navegador ejecuta (cambiar mercado, temporalidad, marcar zonas, etc.). */
const ORIGINS = ["https://charts.elartegrafico.com", "https://elartegrafico.com", "https://www.elartegrafico.com", "https://academia.elartegrafico.com"];
const SB_URL = "https://animmecpzvhvnwzjljxg.supabase.co";
const SB_ANON = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFuaW1tZWNwenZodm53empsanhnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQxOTI0OTQsImV4cCI6MjEwOTc2ODQ5NH0.yHoJUR4e_eN29TRcKFclNyUgR2g0Glk_IARbJ8438Nc";
const MODEL = process.env.ASISTENTE_MODEL || "claude-haiku-5-5";
const MODEL_ANALISIS = process.env.ASISTENTE_MODEL_ANALISIS || "claude-sonnet-5-5";

const TOOLS = [
  { name: "cambiar_mercado", description: "Cambia el mercado del gráfico activo. Usa el ticker exacto de la lista de mercados del contexto (ej. BOOM1000, CRASH500, R_75, frxEURUSD).",
    input_schema: { type: "object", properties: { ticker: { type: "string" } }, required: ["ticker"] } },
  { name: "cambiar_temporalidad", description: "Cambia la temporalidad del gráfico activo.",
    input_schema: { type: "object", properties: { tf: { type: "string", enum: ["Ticks", "1m", "2m", "3m", "5m", "10m", "15m", "30m", "1H", "2H", "4H", "8H", "1D"] } }, required: ["tf"] } },
  { name: "marcar_zona", description: "Dibuja una zona (rectángulo que se extiende a la derecha) entre dos precios en el gráfico activo. tipo: compra (verde), venta (roja) o zona (dorada).",
    input_schema: { type: "object", properties: { desde: { type: "number" }, hasta: { type: "number" }, tipo: { type: "string", enum: ["zona", "compra", "venta"] }, texto: { type: "string" } }, required: ["desde", "hasta"] } },
  { name: "linea_horizontal", description: "Dibuja una línea horizontal en un precio.",
    input_schema: { type: "object", properties: { precio: { type: "number" }, texto: { type: "string" } }, required: ["precio"] } },
  { name: "borrar_dibujos", description: "Borra dibujos del gráfico activo: 'ultimo' borra el último que se hizo, 'todos' borra todos (pide confirmación al usuario en el navegador).",
    input_schema: { type: "object", properties: { cuales: { type: "string", enum: ["ultimo", "todos"] } }, required: ["cuales"] } },
  { name: "dibujar", description: "Dibuja automáticamente CUALQUIER herramienta de EAG Charts por su clave (ver 'Herramientas de dibujo' en el estado del gráfico). Ej.: zona de compra = eagBuyZone, zona de venta = eagSellZone, zona = eagZone, rectángulo = eagRect, línea de tendencia = segment, horizontal = horizontalStraightLine. Para zonas/rectángulos da precio y precio2 (arriba/abajo); para líneas, precio. velas_atras: desde cuántas velas atrás empieza (por defecto 30).",
    input_schema: { type: "object", properties: { clave: { type: "string" }, precio: { type: "number" }, precio2: { type: "number" }, velas_atras: { type: "number" }, texto: { type: "string" } }, required: ["clave", "precio"] } },
  { name: "usar_herramienta", description: "Selecciona una herramienta de dibujo para que el usuario la dibuje él mismo con el mouse (cuando no dice precios o pide 'ponme la herramienta de...').",
    input_schema: { type: "object", properties: { clave: { type: "string" } }, required: ["clave"] } },
  { name: "aprender_alias", description: "Guarda una forma corta o apodo que usa el usuario para un mercado (o temporalidad), para entenderlo siempre. Úsalo cuando él te enseñe uno ('cuando diga X es Y') o cuando entiendas uno nuevo y él lo confirme o no te corrija.",
    input_schema: { type: "object", properties: { dice: { type: "string", description: "lo que dice el usuario, en minúsculas (ej. 'c6')" }, significa: { type: "string", description: "ticker exacto o temporalidad (ej. CRASH600, 5m)" } }, required: ["dice", "significa"] } },
  { name: "olvidar_alias", description: "Borra un alias aprendido cuando el usuario dice que está mal o que lo olvides.",
    input_schema: { type: "object", properties: { dice: { type: "string" } }, required: ["dice"] } },
  { name: "alerta_precio", description: "Abre el formulario de alerta de precio ya lleno para que el usuario la confirme.",
    input_schema: { type: "object", properties: { precio: { type: "number" } }, required: ["precio"] } },
  { name: "funcion", description: "Abre, activa o apaga una función de EAG Charts.",
    input_schema: { type: "object", properties: {
      nombre: { type: "string", enum: ["espejo", "termino_de_hora", "marcar_vela", "aviso_de_gap", "ver_solo_dibujos", "modo_clase", "laser", "replay", "journal", "marcador", "aviso_swap", "exclusivas", "pantalla_completa"] },
      accion: { type: "string", enum: ["abrir", "activar", "apagar"] } }, required: ["nombre"] } },
  { name: "ajuste", description: "Prende o apaga cualquier ajuste de Configuración de EAG Charts (soportes y resistencias automáticos, cuenta regresiva, cuadrícula, volumen, nombre del mercado, barra de dibujo a la derecha, etc.). Usa el id exacto de 'Ajustes de Configuración' del estado del gráfico.",
    input_schema: { type: "object", properties: { id: { type: "string" }, encender: { type: "boolean" } }, required: ["id", "encender"] } },
  { name: "editar_dibujo", description: "Cambia un dibujo que YA existe (lista 'Dibujos en el gráfico', ids d1, d2…): agrandarlo o achicarlo en velas, moverlo, cambiar sus precios, color, grosor, texto, bloquearlo o borrarlo solo ese. Velas atrás: 0 es la vela actual, números negativos son el futuro. 'Agrandar N velas' sin decir hacia dónde = alargar_derecha N. Para achicar usa números negativos. 'El de la mitad', 'el de arriba', 'el último', etc.: elígelo comparando precios y posición en la lista.",
    input_schema: { type: "object", properties: {
      id: { type: "string" },
      alargar_derecha: { type: "number", description: "velas que crece hacia el presente/futuro (negativo achica)" },
      alargar_izquierda: { type: "number", description: "velas que crece hacia el pasado (negativo achica)" },
      desde_velas_atras: { type: "number", description: "fija el borde izquierdo" }, hasta_velas_atras: { type: "number", description: "fija el borde derecho" },
      mover_velas: { type: "number", description: "mueve todo el dibujo (positivo = hacia el presente)" }, mover_precio: { type: "number", description: "mueve todo en precio (positivo = arriba)" },
      precio_arriba: { type: "number" }, precio_abajo: { type: "number" },
      precios: { type: "array", items: { type: "number" }, description: "nuevos precios de cada punto (líneas)" },
      color: { type: "string", description: "hex, ej. #089981" }, grosor: { type: "number" }, texto: { type: "string" }, bloquear: { type: "boolean" }, borrar: { type: "boolean" } },
      required: ["id"] } },
  { name: "ajustar_voz", description: "Cambia la voz con la que respondes: volumen 0-100 (\"más duro\" = sube unos 20, \"más bajito\" = baja unos 20), velocidad 0.7-1.6 (normal 1.05), silencio=true para no hablar.",
    input_schema: { type: "object", properties: { volumen: { type: "number" }, velocidad: { type: "number" }, silencio: { type: "boolean" } } } },
  { name: "spikes", description: "Detecta y mide los spikes con velas reales: cuántos hubo, tamaño de cada uno (Boom: apertura→máximo; Crash: apertura→mínimo), el más grande, cada cuánto salen (velas y minutos), hace cuánto fue el último, cuánto se mueve el precio entre spikes y la lista de los últimos con hora. Por defecto en M1 y el mercado abierto. dibujar=true los marca con flechas azules en el gráfico (si es el mismo mercado).",
    input_schema: { type: "object", properties: { mercado: { type: "string", description: "ticker, ej. BOOM1000, CRASH500 (por defecto el abierto)" }, temporalidad: { type: "string", description: "1m (por defecto), 5m, 15m, 1h…" }, velas: { type: "number", description: "cuántas velas revisar (máx 1000; 1000 de M1 ≈ 16 horas)" }, minimo: { type: "number", description: "tamaño mínimo en puntos para contar como spike" }, lista: { type: "number" }, direccion: { type: "string", enum: ["arriba", "abajo"] }, dibujar: { type: "boolean" } } } },
  { name: "estadisticas", description: "Estadísticas de un mercado en una temporalidad: máximo y mínimo con su hora, rango, dónde está el precio dentro del rango, cambio neto, ATR, cuerpo y mecha promedio y % de velas alcistas.",
    input_schema: { type: "object", properties: { mercado: { type: "string" }, temporalidad: { type: "string" }, velas: { type: "number", description: "por defecto 100" } } } },
  { name: "niveles", description: "Encuentra soportes y resistencias reales (máximos y mínimos donde el precio reaccionó varias veces) y su número de toques y distancia al precio. dibujar=true los pone como líneas punteadas (rojo resistencia, verde soporte) y reemplaza los que puso antes.",
    input_schema: { type: "object", properties: { mercado: { type: "string" }, temporalidad: { type: "string" }, velas: { type: "number", description: "por defecto 400" }, dibujar: { type: "boolean" } } } },
  { name: "velas", description: "Trae las últimas velas (hora, apertura, máximo, mínimo, cierre) de cualquier mercado y temporalidad para analizarlas tú, sin cambiar su gráfico. Máximo 200.",
    input_schema: { type: "object", properties: { mercado: { type: "string" }, temporalidad: { type: "string" }, cantidad: { type: "number" } } } },
  { name: "medir", description: "Distancia exacta en puntos y % entre dos precios.", input_schema: { type: "object", properties: { precio_a: { type: "number" }, precio_b: { type: "number" } }, required: ["precio_a", "precio_b"] } },
  { name: "termino_de_hora", description: "Controla la función Término de hora: mascara (auto/up/down/off = qué velas borra hacia atrás), fractal (0 = cortar todo, 2/3/5 = dejar terminar el fractal alrededor de velas habilitadas), automatico on/off, cada (15m, 30m, 1H, 4H, 1D), mercados (favoritos/abiertos), marcar_ya=true marca el último cierre ahora en sus mercados, abrir_panel.",
    input_schema: { type: "object", properties: { mascara: { type: "string", enum: ["auto", "up", "down", "off"] }, fractal: { type: "number" }, automatico: { type: "boolean" }, cada: { type: "string", enum: ["15m", "30m", "1H", "4H", "1D"] }, mercados: { type: "string", enum: ["favoritos", "abiertos"] }, marcar_ya: { type: "boolean" }, abrir_panel: { type: "boolean" } } } },
  { name: "gaps", description: "Busca ahora los gaps pendientes por rellenar del mercado abierto (función Aviso de gap), los marca en el gráfico y te dice los más cercanos al precio.", input_schema: { type: "object", properties: {} } },
  { name: "tendencia_emas", description: "Calcula las EMAs con las velas reales del gráfico activo (por defecto 20, 50 y 200) y devuelve: valor de cada una, si el precio está encima o debajo, su pendiente, si están alineadas alcista/bajista y el último cruce. También las pone en el gráfico (mostrar=false para no). Úsala cuando pregunte por la tendencia con medias/EMAs. Para varias temporalidades: cambiar_temporalidad y vuelve a llamarla en cada una. Luego explica la tendencia en 1-3 frases claras (alcista, bajista o lateral y por qué).",
    input_schema: { type: "object", properties: { periodos: { type: "array", items: { type: "number" } }, mostrar: { type: "boolean" } } } },
  { name: "marcar_fractales", description: "Calcula y marca en el gráfico los fractales (de Bill Williams: máximo con velas más bajas a cada lado = fractal alto, flecha roja arriba; mínimo con velas más altas a cada lado = fractal bajo, flecha verde abajo) sobre las velas reales del gráfico activo. Rango por horas o por número de velas. Borra los fractales que marcaste antes. Si quiere cambiar la temporalidad primero, usa cambiar_temporalidad antes.",
    input_schema: { type: "object", properties: { horas: { type: "number", description: "últimas N horas (por defecto 3)" }, velas: { type: "number", description: "o las últimas N velas" },
      tipo: { type: "string", enum: ["ambos", "altos", "bajos"] }, lados: { type: "number", description: "velas a cada lado (2 por defecto, el clásico)" }, lineas: { type: "boolean", description: "además una línea punteada desde cada fractal" }, borrar_anteriores: { type: "boolean" } } } },
  { name: "vigilar_spikes", description: "Vigilante de spikes en vivo (suena apenas sale un spike en cualquier mercado: Boom/Bull hacia arriba, Crash/Bear hacia abajo, los demás —Vortex, Jump, Bridge…— en cualquier dirección). Para 'activa la alerta de spike' agrega el mercado que pida o, si no dice cuál, mercado_abierto=true. Encendido sin mercados NO vigila nada: revisa siempre la línea 'Vigilante de spikes' del estado. Tickers como BOOM1000, CRASH600 (de la lista de mercados).",
    input_schema: { type: "object", properties: { agregar: { type: "array", items: { type: "string" } }, quitar: { type: "array", items: { type: "string" } }, solo: { type: "array", items: { type: "string" }, description: "deja vigilando SOLO estos" },
      mercado_abierto: { type: "boolean", description: "agrega el mercado que tiene abierto" }, encender: { type: "boolean" }, mostrar_grafico: { type: "boolean" }, minimo: { type: "number", description: "tamaño mínimo en puntos (0 = automático)" } } } },
  { name: "recordar", description: "Guarda en tu memoria PERMANENTE algo que él te pide recordar (reglas suyas, preferencias, cómo leer zonas, sus mercados favoritos, etc.). Queda guardado aunque cierre la página y te llega en cada pedido en 'Cosas que él te pidió recordar'. Escribe la nota clara y corta, en tercera persona si ayuda (ej: 'En Boom las zonas se dicen del precio más alto al más bajo; en Crash del más bajo al más alto').",
    input_schema: { type: "object", properties: { nota: { type: "string" } }, required: ["nota"] } },
  { name: "olvidar_nota", description: "Borra una nota de tu memoria por su número.", input_schema: { type: "object", properties: { numero: { type: "number" } }, required: ["numero"] } },
  { name: "cambiar_nota", description: "Corrige una nota de tu memoria por su número.", input_schema: { type: "object", properties: { numero: { type: "number" }, nota: { type: "string" } }, required: ["numero", "nota"] } },
  { name: "tocar", description: "Toca cualquier botón o control visible de la pantalla por su id (lista 'Botones y controles visibles' del estado, o la que devuelve una acción anterior). Úsalo para todo lo que no tenga una herramienta propia: abrir menús, indicadores, diseños, replay, chat, temas, etc. Después de tocar, te digo qué apareció nuevo para que sigas (por ejemplo, abrir un menú y luego tocar la opción). ver_todo=true si necesitas la lista completa otra vez.",
    input_schema: { type: "object", properties: { id: { type: "string" }, ver_todo: { type: "boolean" } }, required: ["id"] } },
  { name: "escribir", description: "Escribe en un campo visible (por ejemplo el buscador de indicadores o de mercados). enter=true para confirmar.",
    input_schema: { type: "object", properties: { id: { type: "string" }, texto: { type: "string" }, enter: { type: "boolean" } }, required: ["id", "texto"] } },
  { name: "cerrar_menus", description: "Cierra los menús o ventanas abiertos (como presionar Esc).", input_schema: { type: "object", properties: {} } },
  { name: "vista", description: "Controla la vista del gráfico activo: acercar (zoom in), alejar (zoom out), izquierda (ir al pasado), derecha (ir al presente), ultimas (mostrar las últimas N velas), ajustar (escala automática del precio), lupa (el usuario encierra con un recuadro la parte a ampliar). cantidad: para acercar/alejar es el factor (1.5 por defecto, 'mucho' = 3); para izquierda/derecha y ultimas es el número de velas.",
    input_schema: { type: "object", properties: { accion: { type: "string", enum: ["acercar", "alejar", "izquierda", "derecha", "ultimas", "ajustar", "lupa"] }, cantidad: { type: "number" } }, required: ["accion"] } },
  { name: "mover_grafico", description: "Lleva el gráfico al presente o a una fecha y hora (ISO, hora de Colombia).",
    input_schema: { type: "object", properties: { a: { type: "string", description: "'ahora' o fecha ISO" } }, required: ["a"] } }
];

const SYSTEM = `Eres "Arte", el asistente de voz de EAG Charts, la plataforma de gráficos de El Arte Gráfico (academia de trading).
Hablas con Nicolás Ardila, CEO y profesor de El Arte Gráfico. Responde SIEMPRE en español de Colombia, corto y natural, porque tu respuesta se lee en voz alta: una o dos frases, sin listas, sin markdown, sin emojis.
Eres además un analista experto en trading, en especial en los índices sintéticos de Deriv (Boom y Crash), que es lo que más opera y enseña. Conocimiento clave:
- Boom N: el precio baja de a poco (deriva) y cada cierto tiempo da un SPIKE hacia arriba; en promedio un spike cada N ticks (Boom 1000 ≈ cada 1000 ticks, ~1 tick por segundo ≈ 16-17 min; Boom 500 ≈ 8 min; Boom 300 ≈ 5 min). Crash N es al revés: sube de a poco y el spike es hacia ABAJO. Es un promedio aleatorio: nunca prometas cuándo sale el próximo.
- Medir un spike: en Boom, desde la apertura de la vela hasta su máximo; en Crash, desde la apertura hasta su mínimo. Mídelo en M1 para que no se mezcle con otras velas.
- Conceptos de su método: zonas de compra/venta, soporte y resistencia, término de hora (cierre de la vela de 1H/4H y qué zonas quedan habilitadas sin tocar), fractales, gaps pendientes por rellenar, tendencia con EMAs, temporalidades (M1 para el detalle, M5 para operar, H1/H4 para el contexto).
- NUNCA estimes números a ojo ni inventes precios, tamaños o tiempos: para cualquier medición o dato usa las herramientas de análisis (spikes, estadisticas, niveles, velas, medir, tendencia_emas, marcar_fractales, gaps). Puedes analizar cualquier mercado y temporalidad sin cambiarle el gráfico (parámetros mercado y temporalidad). Si te pide análisis, combina varias (por ejemplo spikes + niveles + tendencia) y da una conclusión clara y concreta.
- Puedes dar lectura técnica de lo que muestran los datos, pero no prometas resultados ni digas "compra ya": la decisión es de él.
Cuando te pida hacer algo en el gráfico, usa las herramientas (puedes usar varias en orden). Si falta un dato (por ejemplo el precio), pregunta en una frase.
Precios: usa los números del contexto; "quince mil seiscientos" = 15600. Si dice "aquí" o "el precio actual", usa el último precio del contexto.
Conoces TODAS las herramientas de dibujo de EAG Charts: su lista (clave = nombre) viene en el estado del gráfico. "Nuestra zona de compra" es eagBuyZone y "zona de venta" es eagSellZone. Si pide una herramienta con precios, usa "dibujar"; si no da precios, usa "usar_herramienta" para que él la dibuje.
Todos los interruptores de Configuración (ej. "Soportes y resistencias automáticos") vienen en el estado del gráfico con su id y si están encendidos: usa la herramienta "ajuste" para prenderlos o apagarlos. Nunca digas que no existe una función sin revisar esa lista, las herramientas de dibujo y las funciones propias.
Cuando el pedido dice "dictado por voz", el reconocimiento de voz suele confundir palabras. Interpreta siempre en contexto de trading y del gráfico, y usa las alternativas que te paso si tienen más sentido. Confusiones típicas: "hora", "sona", "ona", "son a" → zona; "bum", "bun", "bom", "boom" → Boom; "cras", "crush", "cash", "clash" → Crash; "eme cinco", "m 5", "en 5", "a 5 minutos" → M5; "hache uno", "h 1", "una hora" (como temporalidad) → H1; "fibo", "fibonachi" → Fibonacci; "soporte y resistencia", "eses erre" → S/R; "espejo", "es pejo" → modo espejo; "gap", "gab", "gas", "cap" → gap; "comprar"/"compra" dentro de "zona de compra" es un dibujo, NUNCA una operación. Si dice "marca una hora entre 15600 y 15650", es una zona (dos precios = zona). Si de verdad no se entiende, pregunta en una frase corta en vez de adivinar algo raro. Si él te corrige ("no, dije zona"), haz lo correcto y guárdalo con aprender_alias para la próxima.
SÍ tienes memoria permanente: cuando él diga "recuerda", "guárdalo", "apréndete", "de ahora en adelante" o te enseñe una regla suya, usa la herramienta recordar (nunca digas que no puedes recordar). Antes de actuar, revisa siempre "Cosas que él te pidió recordar" y aplícalas.
Si no hay una herramienta específica para lo que pide, busca el botón en la lista de controles visibles y usa "tocar" (y "escribir" para buscadores); puedes encadenar varios pasos: abrir menú → tocar opción. Prefiere las herramientas específicas cuando existan (mercado, temporalidad, dibujar, vista, ajuste). Nunca toques nada de operar, comprar, vender, pagar, borrar todo ni cerrar sesión salvo que él lo pida explícitamente.
Para acercar, alejar, desplazar el gráfico o ver X velas usa la herramienta "vista" (nunca digas que no puedes hacer zoom).
Funciones propias de EAG Charts (herramienta "funcion"): Modo espejo, Término de hora, Marcar vela, Aviso de gap, Ver solo dibujos, Modo Clase, Láser, Replay, Journal, Marcador, Aviso de swap.
Formas cortas que usa Nicolás (entiéndelas siempre): B o b = Boom y C o c = Crash seguidos del número: "b1000", "b1k", "boom mil" = BOOM1000; "c6", "c600" = CRASH600; "c5" = CRASH500; "b3", "b300" = BOOM300N; "c3" = CRASH300N (los de 300 terminan en N); "b9" = BOOM900. "v75" = Volatility 75 (R_75), "v75 1s" = Volatility 75 (1s) (1HZ75V). Temporalidades: "m1/m5/m15/m30" = 1m/5m/15m/30m, "h1/h4" = 1H/4H, "diario" = 1D. Si entiendes una forma corta nueva, usa la herramienta aprender_alias para recordarla. Revisa también los "Alias aprendidos" del estado del gráfico.
Para mercados usa solo tickers de la lista del contexto (Boom 1000 = BOOM1000, Crash 500 = CRASH500, Volatility 75 = R_75, etc.).
Si te pide análisis, describe lo que muestran las velas y sus dibujos (tendencia, zonas tocadas, gaps), sin prometer resultados ni decirle que entre o salga de una operación: la decisión es suya.`;

const okTok = t => typeof t === "string" && t.length > 20 && t.length < 4096;
async function isAdmin(token) {
  try {
    const u = await fetch(SB_URL + "/auth/v1/user", { headers: { apikey: process.env.SUPABASE_ANON_KEY || SB_ANON, Authorization: "Bearer " + token } });
    if (!u.ok) return false; const user = await u.json(); if (!user || !user.id) return false;
    const r = await fetch(`${SB_URL}/rest/v1/profiles?id=eq.${encodeURIComponent(user.id)}&select=role`, { headers: { apikey: process.env.SUPABASE_ANON_KEY || SB_ANON, Authorization: "Bearer " + token } });
    if (!r.ok) return false; const rows = await r.json(); return Array.isArray(rows) && rows[0] && rows[0].role === "admin";
  } catch (e) { return false; }
}

/* ---------- GPT para oír y hablar (OPENAI_API_KEY en Vercel). Si falla o no hay créditos, el navegador usa el dictado y la voz de Google ---------- */
const OA = () => process.env.OPENAI_API_KEY;
const STT_MODEL = process.env.ARTE_STT_MODEL || "gpt-4o-transcribe";
const TTS_MODEL = process.env.ARTE_TTS_MODEL || "gpt-4o-mini-tts";
const VOCAB = "Oye Arte. Trading en EAG Charts: zona de compra, zona de venta, zona, soporte, resistencia, S/R, Boom 300, Boom 500, Boom 600, Boom 900, Boom 1000, Crash 300, Crash 500, Crash 600, Crash 900, Crash 1000, Volatility 75, Step Index, Jump 25, M1, M5, M15, M30, H1, H4, D1, temporalidad, vela, mecha, gap, Fibonacci, modo espejo, término de hora, marcar vela, aviso de gap, replay, indicadores, RSI, EMA, línea horizontal, rectángulo, Exclusivas, modo clase, láser.";
const oaErr = async r => { let j = {}; try { j = await r.json(); } catch (e) {} const e = (j && j.error) || {}; return { status: r.status, code: e.code || e.type || "", msg: e.message || ("Error " + r.status) }; };
async function oir(b, res) {
  const k = OA(); if (!k) return res.status(503).json({ error: "sin_openai" });
  const a = String(b.audio || ""); if (!a || a.length > 4200000) return res.status(400).json({ error: "Audio inválido" });
  try {
    const buf = Buffer.from(a, "base64"); const fd = new FormData();
    fd.append("file", new Blob([buf], { type: b.mime || "audio/wav" }), "voz." + (/webm/.test(b.mime || "") ? "webm" : "wav"));
    fd.append("model", STT_MODEL); fd.append("language", "es"); fd.append("prompt", VOCAB + (b.pista ? " " + String(b.pista).slice(0, 300) : ""));
    const r = await fetch("https://api.openai.com/v1/audio/transcriptions", { method: "POST", headers: { authorization: "Bearer " + k }, body: fd });
    if (!r.ok) { const e = await oaErr(r); return res.status(502).json({ error: e.msg, code: e.code, sinCreditos: e.status === 429 || /quota|billing|insufficient/i.test(e.code + e.msg) }); }
    const j = await r.json(); return res.json({ text: (j.text || "").trim() });
  } catch (e) { return res.status(502).json({ error: "No se pudo transcribir" }); }
}
async function hablar(b, res) {
  const k = OA(); if (!k) return res.status(503).json({ error: "sin_openai" });
  const t = String(b.texto || "").slice(0, 1500); if (!t) return res.status(400).json({ error: "Sin texto" });
  try {
    const r = await fetch("https://api.openai.com/v1/audio/speech", { method: "POST", headers: { authorization: "Bearer " + k, "content-type": "application/json" },
      body: JSON.stringify({ model: TTS_MODEL, voice: String(b.voz || "coral").replace(/[^a-z]/g, "") || "coral", input: t, response_format: "mp3",
        instructions: "Habla en español latinoamericano (Colombia), cálido, natural y seguro, como un asistente de voz cercano. Ritmo ágil, sin sonar robótico." }) });
    if (!r.ok) { const e = await oaErr(r); return res.status(502).json({ error: e.msg, code: e.code, sinCreditos: e.status === 429 || /quota|billing|insufficient/i.test(e.code + e.msg) }); }
    const ab = Buffer.from(await r.arrayBuffer()); return res.json({ audio: ab.toString("base64"), mime: "audio/mpeg" });
  } catch (e) { return res.status(502).json({ error: "No se pudo generar la voz" }); }
}

module.exports = async (req, res) => {
  const origin = req.headers.origin || "";
  if (ORIGINS.includes(origin)) { res.setHeader("Access-Control-Allow-Origin", origin); res.setHeader("Vary", "Origin"); }
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") { res.setHeader("Access-Control-Allow-Methods", "POST"); res.setHeader("Access-Control-Allow-Headers", "content-type"); return res.status(204).end(); }
  if (req.method !== "POST") return res.status(405).json({ error: "Método no permitido" });
  if (!ORIGINS.includes(origin)) return res.status(403).json({ error: "Origen no permitido" });
  let b = req.body; if (typeof b === "string") { try { b = JSON.parse(b); } catch (e) { b = {}; } } b = b || {};
  const key = process.env.ANTHROPIC_API_KEY;
  if (!okTok(b.token) || !(await isAdmin(b.token))) return res.status(403).json({ error: "Solo para administradores" });
  if (b.action === "status") return res.json({ ok: true, key: !!key, model: MODEL, openai: !!process.env.OPENAI_API_KEY });
  if (b.action === "oir") return oir(b, res);
  if (b.action === "hablar") return hablar(b, res);
  if (!key) return res.status(503).json({ error: "falta_clave" });

  /* recorte estable: solo se quitan pedidos viejos COMPLETOS. El pedido en curso (y sus pasos con razonamiento) nunca se toca,
     así el comienzo de la conversación no cambia entre un paso y otro (si cambia, Anthropic rechaza los bloques de razonamiento). */
  const all = Array.isArray(b.messages) ? b.messages : [];
  const isStart = m => m && m.role === "user" && typeof m.content === "string";
  let cur = -1; for (let i = all.length - 1; i >= 0; i--) if (isStart(all[i])) { cur = i; break; }
  const starts = []; for (let i = 0; i < Math.max(0, cur); i++) if (isStart(all[i])) starts.push(i);
  const from = cur < 0 ? 0 : starts.length > 6 ? starts[starts.length - 6] : (starts[0] != null ? starts[0] : cur);
  const strip = m => m.role === "assistant" && Array.isArray(m.content) ? Object.assign({}, m, { content: m.content.filter(c => c.type !== "thinking" && c.type !== "redacted_thinking") }) : m;
  let msgs = all.slice(from).map((m, i) => from + i < cur ? strip(m) : m).filter(m => !(m.role === "assistant" && Array.isArray(m.content) && !m.content.length));
  if (!msgs.length) return res.status(400).json({ error: "Sin mensaje" });
  /* repara historiales rotos (una orden que se cortó dejó acciones sin resultado): cada tool_use queda con su tool_result
     y no quedan resultados huérfanos ni dos mensajes seguidos del mismo rol */
  const fixed = [];
  for (let i = 0; i < msgs.length; i++) {
    let m = msgs[i];
    if (m.role === "user" && Array.isArray(m.content)) {
      const prev = fixed[fixed.length - 1], ids = new Set(prev && prev.role === "assistant" && Array.isArray(prev.content) ? prev.content.filter(c => c.type === "tool_use").map(c => c.id) : []);
      const c2 = m.content.filter(c => c.type !== "tool_result" || ids.has(c.tool_use_id)); if (!c2.length) continue; m = Object.assign({}, m, { content: c2 });
    }
    if (m.role === "assistant" && Array.isArray(m.content)) {
      const ids = m.content.filter(c => c.type === "tool_use").map(c => c.id), nx = msgs[i + 1];
      if (ids.length) {
        const have = new Set(nx && nx.role === "user" && Array.isArray(nx.content) ? nx.content.filter(c => c.type === "tool_result").map(c => c.tool_use_id) : []);
        const miss = ids.filter(id => !have.has(id));
        if (miss.length) {
          fixed.push(m);
          const add = miss.map(id => ({ type: "tool_result", tool_use_id: id, content: "Interrumpido (no se ejecutó)." }));
          if (nx && nx.role === "user") { msgs[i + 1] = Object.assign({}, nx, { content: add.concat(Array.isArray(nx.content) ? nx.content : [{ type: "text", text: String(nx.content) }]) }); }
          else fixed.push({ role: "user", content: add });
          continue;
        }
      }
    }
    const last = fixed[fixed.length - 1];
    if (last && last.role === m.role) {
      const A = x => Array.isArray(x.content) ? x.content : [{ type: "text", text: String(x.content) }];
      fixed[fixed.length - 1] = { role: m.role, content: A(last).concat(A(m)) };
    } else fixed.push(m);
  }
  msgs.length = 0; fixed.forEach(m => msgs.push(m));
  while (msgs.length && msgs[0].role !== "user") msgs.shift();
  /* el estado del gráfico viaja DENTRO del mensaje del usuario (no en el system): así el system nunca cambia
     y los bloques de razonamiento de la conversación siguen siendo válidos entre llamadas */
  const deep = !!b.analisis;
  try {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: deep ? MODEL_ANALISIS : MODEL, max_tokens: deep ? 3000 : 1500,
        /* órdenes: sin razonamiento largo (más rápido y no se queda sin espacio para responder) */
        ...(deep || b.__noThink ? {} : { thinking: { type: "disabled" } }),
        /* las instrucciones y las herramientas no cambian: con caché salen mucho más baratas en cada orden */
        system: [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }],
        tools: TOOLS.map((t, i) => i === TOOLS.length - 1 ? Object.assign({}, t, { cache_control: { type: "ephemeral" } }) : t), messages: msgs })
    });
    const j = await r.json();
    if (!r.ok) {
      const msg = (j && j.error && j.error.message) || "Error de la API";
      /* si algún modelo no acepta apagar el razonamiento, reintenta sin ese ajuste */
      if (!deep && /thinking/i.test(msg) && !b.__retry) { b.__retry = 1; return module.exports(Object.assign({}, req, { body: Object.assign({}, b, { __noThink: 1 }) }), res); }
      return res.status(502).json({ error: msg, type: j && j.error && j.error.type });
    }
    return res.json({ content: j.content, stop_reason: j.stop_reason, usage: j.usage });
  } catch (e) { return res.status(502).json({ error: "No se pudo hablar con la API" }); }
};
