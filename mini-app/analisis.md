# Análisis

Tarea elegida: **resumidor** (3 puntos clave). Modelo por defecto: `fast`, `MAX_TOKENS=300`.

## Pruebas con datos reales

| Texto | Palabras | Tokens entrada | Tokens salida | Fin | ¿Correcto? |
|-------|----------|----------------|---------------|-----|------------|
| corto.txt (ciclo del agua) | 54 | 142 | 83 | stop | Sí: 3 puntos, todos sacados del texto |
| medio.txt (café) | 561 | 983 | 198 | stop | Sí: 3 puntos, datos correctos (87 millones de toneladas, 173 400 millones de dólares) |
| largo.txt (Revolución Industrial) | 2180 | 3840 | 193 | stop | Sí: 3 puntos, fechas y datos del texto (1760-1840, Watt, carbón) |

### Texto medio, tres ejecuciones

| Ejecución | Tokens entrada | Tokens salida | ¿Cambia el resultado? |
|-----------|----------------|---------------|-----------------------|
| 1 | 983 | 198 | Puntos: qué es el café / cafeína y consumo social / origen, productores y cifras |
| 2 | 983 | 183 | Cambia: el punto 2 pasa a ser los momentos de consumo; el 3 incluye "Brasil más de un tercio" |
| 3 | 983 | 176 | Cambia: el punto 1 incluye "2.250 millones de tazas"; el 2 es solo la cafeína |

Lo que se mantiene en las tres: siempre 3 puntos con "- ", en español, sin introducción. Lo que cambia: qué datos elige para cada punto, la redacción y la longitud de la salida (176 a 198 tokens). El modelo además deja una línea en blanco entre puntos, aunque la instrucción no lo pide.

## Preguntas

### Tokens

Datos:
- La entrada crece casi en proporción al texto: 54 → 142, 561 → 983, 2180 → 3840 tokens (unos 1,7 tokens por palabra).
- Parte de la entrada es fija: el system prompt va en todas las llamadas. Con un texto de 37 palabras la entrada ya fue de 120 tokens.
- La salida casi no depende del texto: 83, 198 y 193 tokens, porque siempre se piden 3 puntos.
- Con `MAX_TOKENS=20` la salida se quedó en 20 tokens y el fin fue `length`; la entrada siguió siendo 983.

Respuesta: Cuando el texto es mas largo, los tokens de entrada crecen. Los de salida, en cambio son similares, porque siempre le pido 3 puntos clave, con a lo sumo 300 tokens en total. Con el limite de longitud controlo solo los tokens de salida, los de entrada los pago enteros siempre, porque son los textos de entrada mas el system prompt.

### Variabilidad

Datos: ver la tabla de las tres ejecuciones del texto medio.

Respuesta: Si, el resultado cambio entre ejecuciones: lo que se mantuvo fue que las respuestas contienen 3 puntos con - y lo que cambio es la informacion que incluye en la respuesta. Para hacerlo mas estable cambiaria las instrucciones para ser mas precisas sobre que temas responder.

### Trade-offs

Datos:
- `fast` resolvió bien los tres textos, incluido el largo, en unos 3 segundos por ejecución.
- Con 10.000 textos como el medio serían unos 11,8 millones de tokens al día (unos 1.180 por llamada).
- El proveedor puede fallar: `smart` devolvió errores 404 en varias llamadas (ver el reto).

Respuesta: Para 10.000 textos por día elegiría `fast`: resolvió todos los textos en unos 3 s y gasta ~11,8M tokens por día. `smart` es más lento y falló en algunas pruebas. Para ahorrar, acortaría el texto de entrada, porque `MAX_TOKENS` solo limita la salida. También agregaría reintentos por si el proveedor falla.

## Reto opcional: fast vs smart

Mismo texto (medio.txt), cambiando `MODELO`. El tiempo es el total de la orden (incluye arrancar pnpm y tsx, alrededor de 1 segundo).

| Modelo | Ejecución | Tokens entrada | Tokens salida | Tiempo |
|--------|-----------|----------------|---------------|--------|
| fast | 1 | 983 | 198 | 3,23 s |
| fast | 2 | 983 | 183 | 3,33 s |
| fast | 3 | 983 | 176 | 3,01 s |
| smart | 1 | 983 | 140 | 3,90 s |
| smart | 2 | 983 | 131 | 4,01 s |

Observaciones:
- `smart` da puntos más cortos (unos 135 tokens frente a unos 185) y más limpios, pero dice "87 millones de toneladas producidas anualmente" cuando el texto habla solo del periodo 2012-2013.
- `smart` tarda unos 0,8 s más por llamada.
- Con corto.txt y largo.txt `smart` falló siempre con `404 ... This Model is marked by provider as Legacy` (error del proxy del curso, no del código).

Conclusión: `smart` escribe resúmenes más cortos y prolijos, pero tarda más, falló con dos de los tres textos y cometió un error de dato. `fast` fue más rápido y confiable, así que para este caso alcanza y conviene más.
