# mini-framework: cliente de LLM con adaptadores y fallbacks

La aplicación (`resumidor.ts`) pide un **modelo lógico** (`rapido`, `potente`) y recibe siempre la misma respuesta, venga del proveedor que venga. Qué modelo real hay detrás de cada modelo lógico, y en qué orden se prueban, lo decide `config.json`.

```
resumidor.ts ──▶ Client (src/client.ts) ──▶ adaptador openai    ──▶ API formato OpenAI
                      │  lee config.json  └─▶ adaptador anthropic ──▶ API formato Anthropic
                      └─ plan de fallbacks
```

## Uso

Crear un `.env` con la clave del curso (la misma en las dos parejas):

```
OPENAI_API_KEY=<tu clave del curso>
OPENAI_BASE_URL=https://ai.commitacademy.io/v1
ANTHROPIC_API_KEY=<tu clave del curso>
ANTHROPIC_BASE_URL=https://ai.commitacademy.io
```

```bash
pnpm install
pnpm start "Texto a resumir"                 # modelo rapido
MODELO=potente pnpm start "Texto a resumir"  # chaos, con plan B en Anthropic
pnpm test                                    # tests sin red
```

Variables: `MODELO` (por defecto `rapido`), `TIMEOUT_S` (30), `MAX_TOKENS` (300), `MENSAJES_VACIOS=1` (provoca un 400).

## El contrato (`src/contract.ts`)

Ningún tipo menciona a un proveedor.

```ts
interface ChatRequest {
  model: string;          // modelo lógico de config.json, nunca uno de un proveedor
  messages: Message[];    // { role: "system" | "user" | "assistant", content: string }
  maxTokens: number;
}

interface ChatResponse {
  text: string;
  stopReason: "end" | "length" | "other";
  usage: { inputTokens: number; outputTokens: number };
  model: string;          // modelo real que respondió
  destination: string;    // destino de config.json que respondió
}
```

Errores que ve la aplicación: `ClientError` (modelo desconocido, error de la petición o todos los destinos fallaron).

Un adaptador es una función `(target, request) => Promise<ChatResponse>`. Traduce el contrato a su API y, si falla, lanza un `DestinationError` que dice si el error es **pasajero** (429, 5xx, timeout, conexión) o **de la petición** (400, 401…).

## Plan de fallbacks (`src/client.ts`)

El cliente recorre los destinos del modelo lógico en orden:

- **Error pasajero:** avisa por stderr y prueba el siguiente destino.
- **Error de la petición:** corta enseguida, sin probar otros destinos.
- **Todos fallan:** `ClientError` con el motivo de cada destino.

## Cómo añadir un destino nuevo

**Si usa un formato que ya existe** (OpenAI o Anthropic), basta con la configuración y no se toca código:

1. Agregar el destino en `destinations` de `config.json`, con su formato y los nombres de sus variables de entorno:
   ```json
   "otro_proveedor": { "format": "openai", "base_url_env": "OTRO_BASE_URL", "api_key_env": "OTRO_API_KEY" }
   ```
2. Poner esas variables en `.env`.
3. Usarlo en el plan de algún modelo lógico, en la posición que corresponda:
   ```json
   "potente": [{ "destination": "curso", "model": "chaos" }, { "destination": "otro_proveedor", "model": "su-modelo" }]
   ```

**Si usa un formato nuevo:**

1. Crear `src/adapters/<formato>.ts`. Tiene que exportar una función con la forma de `Adapter`, que:
   - traduzca `ChatRequest` a la petición de esa API;
   - traduzca la respuesta a `ChatResponse`, normalizando `stopReason` y `usage`;
   - convierta cada error en `DestinationError` marcando si es pasajero (puede usar `httpErrorDetail` de `http-error.ts`).
2. Registrarla con el nombre del formato en `DEFAULT_ADAPTERS` de `src/client.ts`.
3. Seguir los pasos de la configuración de arriba con `"format": "<formato>"`.
4. Agregar sus casos en `test/adapters.test.ts`, que corre contra un servidor falso local.

## Archivos

| Archivo | Qué hace |
|---|---|
| `src/contract.ts` | Tipos del contrato y errores |
| `src/client.ts` | Lee `config.json`, resuelve destinos y aplica el plan de fallbacks |
| `src/adapters/openai.ts` | Adaptador del formato OpenAI |
| `src/adapters/anthropic.ts` | Adaptador del formato Anthropic |
| `src/adapters/http-error.ts` | Formato común del detalle de un error HTTP |
| `resumidor.ts` | La aplicación: solo usa el cliente |
| `config.json` | Modelos lógicos y destinos |
| `test/` | Tests del plan de fallbacks y de los adaptadores |
| `capturas/` | Una captura por comprobación |
