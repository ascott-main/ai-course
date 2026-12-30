# Análisis

## Las 10 ejecuciones con chaos

Hice dos tandas de 10 ejecuciones con `MODELO=chaos`. La salida completa está en `salidas/`.

| Tanda | Sin reintentos | Necesitaron reintentos | Se recuperaron | Se rindieron |
|---|---|---|---|---|
| Primera (`chaos_10_primera_tanda.txt`) | 5 | 5 | 4 | 1 |
| Segunda (`chaos_10.txt`) | 7 | 3 | 3 | 0 |

- En la **primera tanda**, 5 ejecuciones recibieron un 429. Cuatro se recuperaron con un solo
  reintento. La ejecución 6 falló los 4 intentos y se rindió con
  `Error: se agotaron los 4 intentos; último error: HTTP 429 ...`.
- En la **segunda tanda**, 3 ejecuciones necesitaron un reintento y todas acabaron respondiendo.

En total, 19 de 20 ejecuciones respondieron. Sin reintentos habrían fallado 8 de 20. Que una se
rinda es posible: si chaos devuelve 429 cuatro veces seguidas, no queda ningún intento. Ese límite
es intencional, porque un programa que reintenta sin fin nunca devuelve el control a quien lo usa.

## Por qué las esperas tienen que ser aleatorias

Un 429 suele afectar a muchos clientes a la vez: el servicio se satura y rechaza a todos. Si todos
esperan lo mismo (exactamente 1 s, luego 2 s, luego 4 s), vuelven a llamar todos en el mismo
instante. El servicio recibe otra vez el mismo pico y vuelve a rechazarlos. Esto se llama
*thundering herd* (estampida).

La espera exponencial reduce la cantidad de intentos por segundo. El azar los reparte en el tiempo:
cada cliente espera un valor distinto entre 0 y el tope (`Math.random() * tope`, con topes de
1 s, 2 s y 4 s). Así la carga llega de forma pareja y no en ráfagas. En las capturas se ve que
cada espera es distinta (0,56 s; 1,31 s; 3,93 s…) y siempre menor que su tope.

## Por qué desactivé los reintentos de la librería

La librería de OpenAI reintenta por su cuenta (2 veces por defecto). Si la dejo activa, sus
reintentos quedan dentro de los míos:

- **Se multiplican.** Cada uno de mis 4 intentos podría hacer hasta 3 llamadas, así que un error
  pasajero se convertiría en hasta 12 llamadas. Eso agrava justamente la saturación que provocó
  el 429.
- **Pierdo el control.** La librería usa su propia política de esperas y su propio criterio de qué
  reintentar, y no lo veo en mis registros. Mi límite de 4 intentos y mi espera exponencial
  aleatoria dejarían de ser lo que de verdad ocurre.
- **El timeout se alarga.** Cada intento de la librería tiene su propio timeout. Un servicio
  colgado tardaría hasta 3 veces más en cortarse.

Con `maxRetries: 0` cada intento mío es una sola llamada HTTP. Lo que dicen los registros
(`intento 2/4 falló ...`) es exactamente lo que pasó.
