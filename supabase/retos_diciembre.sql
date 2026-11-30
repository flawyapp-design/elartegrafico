-- 20 retos diarios del 30 de noviembre al 19 de diciembre de 2026 (hora Colombia, UTC-5). El último cierra el 20 de diciembre.
-- Igual que retos_noviembre.sql: cada uno sale publicado a su hora (y se envía la notificación), dura 20 horas,
-- vale 100 puntos y tiene 5 cupos de ganadores. Son de tipo "cuestionario": la respuesta queda guardada aparte y se revela al cerrar.
-- Temas nuevos (no repiten los de noviembre). Se puede correr varias veces: si un reto ya existe (mismo título y hora) no lo duplica.

do $$
declare r record; cid uuid;
begin
  for r in select * from (values
    ('2026-11-30 18:00-05'::timestamptz, 'Apalancamiento: ¿cuánto controlas?',
     'Tienes una cuenta de 100 USD y tu bróker te da apalancamiento 1:100. ¿De qué tamaño es la posición máxima que puedes controlar?',
     '["100 USD","1.000 USD","10.000 USD","100.000 USD"]'::jsonb, 2,
     'Con 1:100 cada dólar tuyo controla 100: 100 × 100 = 10.000 USD. El apalancamiento agranda las ganancias, pero también las pérdidas: úsalo con gestión de riesgo.'),
    ('2026-12-01 08:30-05', 'El spread',
     '¿Qué es el spread cuando abres una operación?',
     '["La diferencia entre el precio de compra (ask) y el de venta (bid)","Una comisión mensual fija del bróker","La ganancia que te queda al cerrar","La distancia entre tu entrada y tu stop loss"]', 0,
     'El spread es la diferencia entre el precio al que compras (ask) y al que vendes (bid). Por eso toda operación arranca un poquito en negativo.'),
    ('2026-12-02 12:00-05', 'Forex: ¿cuánto es un lote?',
     'En forex, ¿cuántas unidades de la divisa base tiene 1 lote estándar?',
     '["1.000","10.000","100.000","1.000.000"]', 2,
     '1 lote estándar = 100.000 unidades. Un minilote (0,10) son 10.000 y un microlote (0,01) son 1.000.'),
    ('2026-12-03 19:00-05', 'Valor del pip',
     'Operas EUR/USD con 0,10 lotes. ¿Cuánto vale aproximadamente cada pip que se mueve el precio?',
     '["0,10 USD","1 USD","10 USD","100 USD"]', 1,
     'En EUR/USD, 1 lote estándar vale unos 10 USD por pip. Con 0,10 lotes (la décima parte) cada pip vale unos 1 USD.'),
    ('2026-12-04 10:00-05', 'Drawdown',
     'Tu cuenta llegó a 1.000 USD y luego bajó a 800 USD. ¿Cuál es el drawdown (caída desde el máximo)?',
     '["20 %","8 %","25 %","80 %"]', 0,
     'Bajó 200 USD desde un máximo de 1.000: 200 ÷ 1.000 = 20 %. Medir el drawdown te ayuda a saber si tu gestión de riesgo aguanta las malas rachas.'),
    ('2026-12-05 21:00-05', 'Recuperar una pérdida',
     'Si pierdes el 50 % de tu cuenta, ¿cuánto tienes que ganar sobre lo que te queda para volver al saldo inicial?',
     '["50 %","75 %","100 %","150 %"]', 2,
     'De 1.000 bajas a 500; para volver a 1.000 tienes que ganar 500 sobre 500, o sea el 100 %. Por eso cuidar la cuenta es más importante que ganar rápido.'),
    ('2026-12-06 09:30-05', 'Tipos de orden: comprar más abajo',
     'El precio está en 1.1050 y quieres comprar solo si baja hasta un soporte en 1.1000. ¿Qué orden pendiente usas?',
     '["Buy Stop","Buy Limit","Sell Limit","Sell Stop"]', 1,
     'Buy Limit compra por debajo del precio actual (esperas que baje a la zona y rebote). Buy Stop compra por encima, cuando el precio rompe hacia arriba.'),
    ('2026-12-07 16:00-05', 'Tipos de orden: vender en ruptura',
     'Quieres vender solo si el precio rompe por debajo de un soporte que está más abajo del precio actual. ¿Qué orden pendiente usas?',
     '["Sell Limit","Buy Stop","Sell Stop","Buy Limit"]', 2,
     'Sell Stop vende por debajo del precio actual, cuando el precio rompe hacia abajo. Sell Limit vende por encima (esperas que suba a una zona y caiga).'),
    ('2026-12-08 20:30-05', 'Mercado en rango',
     '¿Qué caracteriza a un mercado en rango (lateral)?',
     '["El precio rebota entre un soporte y una resistencia sin romperlos","Máximos y mínimos cada vez más altos","Solo salen velas rojas","El precio no se mueve nada"]', 0,
     'En rango el precio va y viene entre un piso (soporte) y un techo (resistencia). Hasta que no rompa uno de los dos, no hay tendencia clara.'),
    ('2026-12-09 11:00-05', 'La EMA de 200',
     'El precio está por encima de la EMA de 200 y la EMA va inclinada hacia arriba. ¿Qué sugiere eso?',
     '["Un sesgo bajista de fondo","Un sesgo alcista de fondo","Que el mercado está cerrado","Que hay que vender de inmediato"]', 1,
     'Precio por encima de una EMA larga que sube indica tendencia alcista de fondo. No es una señal de entrada por sí sola: confírmalo con tus zonas y tu plan.'),
    ('2026-12-10 18:30-05', 'Velas: la envolvente',
     'En un soporte sale una vela roja pequeña y luego una verde grande cuyo cuerpo cubre por completo el cuerpo de la roja. ¿Cómo se llama ese patrón?',
     '["Envolvente alcista","Doji","Estrella fugaz","Envolvente bajista"]', 0,
     'Es una envolvente alcista: los compradores absorbieron toda la vela anterior. En una zona de soporte suele indicar rechazo y posible subida.'),
    ('2026-12-11 08:00-05', 'Velas: el doji',
     'Una vela abre y cierra prácticamente en el mismo precio, con mechas arriba y abajo. ¿Qué suele indicar?',
     '["Fuerza total de los compradores","Fuerza total de los vendedores","Indecisión entre compradores y vendedores","Que el gráfico tiene un error"]', 2,
     'Es un doji: nadie ganó la pelea en esa vela. Después de un movimiento fuerte o en una zona clave puede anunciar una pausa o un giro.'),
    ('2026-12-12 15:30-05', 'Interés compuesto',
     'Tu cuenta de 100 USD gana un 10 % cada mes y reinviertes todo. ¿Cuánto tienes al final del segundo mes?',
     '["110 USD","120 USD","121 USD","200 USD"]', 2,
     'Mes 1: 100 + 10 % = 110. Mes 2: 110 + 10 % = 121. Ganar sobre lo ganado es el interés compuesto: poco a poco, pero constante.'),
    ('2026-12-13 10:30-05', 'Tamaño de la posición',
     'Cuenta de 1.000 USD, arriesgas el 2 % y tu stop loss en EUR/USD es de 50 pips (1 lote = 10 USD por pip). ¿Qué lotaje usas?',
     '["0,40 lotes","0,04 lotes","0,20 lotes","0,02 lotes"]', 1,
     'Riesgo: 2 % de 1.000 = 20 USD. Con 1 lote, 50 pips son 500 USD. 20 ÷ 500 = 0,04 lotes. Primero decides cuánto arriesgar y de ahí sale el lote.'),
    ('2026-12-14 19:30-05', 'Acierto vs. riesgo/beneficio',
     'Haces 10 operaciones arriesgando 10 USD en cada una con relación 1:2. Aciertas solo 4. ¿Cómo terminas?',
     '["Pierdes 20 USD","Quedas en 0","Ganas 20 USD","Ganas 80 USD"]', 2,
     '4 ganadoras × 20 USD = 80. 6 perdedoras × 10 USD = 60. Resultado: +20 USD. Con buena relación riesgo/beneficio no necesitas acertar la mayoría.'),
    ('2026-12-15 12:30-05', 'Sintéticos: los Volatility',
     'En los índices Volatility de Deriv, ¿qué diferencia hay entre el Volatility 10 y el Volatility 100?',
     '["El número es cuántas personas lo operan","El Volatility 100 se mueve mucho más que el Volatility 10","El número es el precio inicial","El número dice cada cuántos ticks sale un spike"]', 1,
     'El número es la volatilidad simulada: 10 % frente a 100 %. El V100 hace movimientos mucho más amplios, así que pide stops más grandes o lotes más pequeños.'),
    ('2026-12-16 20:00-05', 'Sintéticos: el Step Index',
     '¿Cómo se mueve el precio en el Step Index de Deriv?',
     '["En pasos del mismo tamaño, hacia arriba o hacia abajo","Con spikes hacia arriba, como el Boom","Sigue el precio del oro","Solo baja"]', 0,
     'El Step Index avanza en pasos fijos (de 0,1) hacia arriba o hacia abajo, con la misma probabilidad. No tiene spikes: se lee por estructura y zonas.'),
    ('2026-12-17 09:00-05', 'El diario de trading',
     '¿Para qué sirve llevar un diario de trading?',
     '["Para presumir las ganancias","Solo para pagar impuestos","No sirve, lo importante es operar","Para encontrar tus errores repetidos y mejorar con datos"]', 3,
     'Anotar entrada, salida, motivo y emoción de cada operación te muestra qué funciona y qué errores repites. Lo que no se mide no se mejora.'),
    ('2026-12-18 17:30-05', 'Noticias de alto impacto',
     'En forex, ¿qué suele pasar justo cuando sale una noticia de alto impacto (por ejemplo, el empleo de EE. UU.)?',
     '["El mercado se queda quieto","El spread baja a cero","Aumenta la volatilidad y el spread se puede ampliar","Solo afecta a los índices sintéticos"]', 2,
     'En noticias fuertes el precio puede moverse muy rápido, el spread se amplía y hay deslizamiento. Por eso muchos traders no operan unos minutos antes y después.'),
    ('2026-12-19 21:00-05', 'Disciplina: no sobreoperar',
     'Ya cumpliste tu meta del día con dos buenas operaciones. Ves otra entrada que no cumple tu plan, pero "se ve bien". ¿Qué haces?',
     '["Entro con el doble de lote, voy ganando","Entro igual porque ando en racha","Respeto el plan y no la opero","Entro sin stop para que tenga espacio"]', 2,
     'Sobreoperar después de ganar es una de las formas más comunes de devolver las ganancias. Si no cumple tu plan, no es tu operación.')
  ) as t(starts, title, question, options, correct, explain)
  loop
    if exists (select 1 from public.challenges c where c.title = r.title and c.starts_at = r.starts) then continue; end if;
    insert into public.challenges (title, kind, question, options, points, max_winners, starts_at, ends_at, status)
    values (r.title, 'opcion', r.question, r.options, 100, 5, r.starts, r.starts + interval '20 hours', 'publicado')
    returning id into cid;
    insert into public.challenge_keys (challenge_id, correct, explain) values (cid, r.correct, r.explain);
  end loop;
end $$;

select title, to_char(starts_at at time zone 'America/Bogota', 'DD Mon HH24:MI') as sale, to_char(ends_at at time zone 'America/Bogota', 'DD Mon HH24:MI') as cierra
from public.challenges where starts_at >= '2026-11-30 00:00-05' and starts_at < '2026-12-21 00:00-05' order by starts_at;
