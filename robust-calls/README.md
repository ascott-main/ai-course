# Laboratorio 3: resumidor con reintentos

Recibe un texto y lo resume en 3 puntos con el modelo de la variable `MODELO`. Cada llamada tiene
timeout, los errores pasajeros (429, 5xx, timeout, conexión) se reintentan con espera exponencial
aleatoria hasta 4 intentos, y los permanentes (400, 401, 403, 404) fallan a la primera. Si la
respuesta se corta por el tope de tokens, lo avisa.

## Configurar el .env

Crear `.env` en esta carpeta (no se sube al repositorio):

```
OPENAI_API_KEY=<tu clave del curso>
OPENAI_BASE_URL=https://ai.commitacademy.io/v1
MODELO=fast
```

Variables opcionales, en el `.env` o delante del comando:

| Variable | Por defecto | Para qué |
|---|---|---|
| `MODELO` | `fast` | Modelo; `chaos` falla al azar con 429 |
| `TIMEOUT_S` | `30` | Segundos de espera por intento |
| `MAX_TOKENS` | `300` | Tope de tokens de la respuesta |
| `MENSAJES_VACIOS=1` | — | Envía la lista de mensajes vacía (prueba del 400) |

## Ejecutar

```bash
pnpm install
pnpm start "Texto que quieres resumir"   # texto como argumento
pnpm start < texto.txt                   # texto desde un archivo
```

## Comprobaciones

```bash
for i in $(seq 10); do MODELO=chaos pnpm -s start < texto.txt; done   # error pasajero
MENSAJES_VACIOS=1 pnpm -s start                                      # 400 sin reintentar
TIMEOUT_S=0.001 pnpm -s start < texto.txt                            # se agotan los intentos
MAX_TOKENS=10 pnpm -s start < texto.txt                              # aviso de respuesta cortada
```

Los reintentos y errores salen por la salida de error, y el resumen por la salida estándar. Si se
agotan los intentos o el error es permanente, termina con código 1 y una línea `Error: ...`.

## Contenido

- `resumidor.ts`: el programa.
- `texto.txt`: texto de ejemplo.
- `capturas/`: una captura por comprobación.
- `salidas/`: salida en texto de cada comprobación y de las dos tandas de 10 ejecuciones con chaos.
- `analisis.md`: análisis de los resultados.
