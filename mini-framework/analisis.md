# Análisis

## 1. Qué hubo que cambiar en el resto del cliente al añadir el adaptador de Anthropic

Además del adaptador (`src/adapters/anthropic.ts`) y de la configuración (`curso_anthropic` en `config.json`), el resto del cliente cambió **una sola cosa**: registrar el adaptador en `src/client.ts`.

```ts
import { anthropicAdapter } from "./adapters/anthropic.js";

const DEFAULT_ADAPTERS: Record<string, Adapter> = {
  openai: openaiAdapter,
  anthropic: anthropicAdapter,   // ← la línea nueva
};
```

Ni el contrato, ni el plan de fallbacks, ni el resumidor cambiaron. Todas las diferencias entre los dos formatos quedaron dentro del adaptador:

| Diferencia | OpenAI | Anthropic | Dónde se resuelve |
|---|---|---|---|
| Prompt de sistema | Un mensaje más con `role: "system"` | Campo `system` aparte | El adaptador lo saca de `messages` |
| Tope de tokens | Opcional | `max_tokens` obligatorio | El contrato ya lo pide siempre (`maxTokens`) |
| Texto de la respuesta | `choices[0].message.content` | Lista de bloques en `content` | El adaptador une los bloques de texto |
| Motivo de parada | `stop`, `length` | `end_turn`, `max_tokens` | Se normaliza a `end`, `length`, `other` |
| Tokens | `prompt_tokens`, `completion_tokens` | `input_tokens`, `output_tokens` | Se normaliza a `inputTokens`, `outputTokens` |
| Errores | Clases de error de `openai` | Clases de error de `@anthropic-ai/sdk` | Cada adaptador los convierte en `DestinationError` con `transient` |

Esto funcionó porque dos decisiones del contrato ya estaban tomadas antes de escribir el segundo adaptador:

- **El adaptador clasifica sus propios errores.** El cliente no mira las clases de error de ninguna librería, solo `DestinationError.transient`. Si el cliente hubiera decidido qué es pasajero mirando `OpenAI.APIError`, como en el laboratorio anterior, Anthropic habría obligado a tocar el plan de fallbacks.
- **`maxTokens` es obligatorio en el contrato.** Anthropic lo exige. Si el contrato lo hubiera dejado opcional, el adaptador tendría que inventar un valor por su cuenta.

### Qué mejoraría del contrato

Cambió algo más que el adaptador y la configuración: la línea del registro en `client.ts`. Es poco, pero significa que el cliente sigue conociendo a los adaptadores concretos. Mejoras posibles:

1. **Sacar el registro del cliente.** El cliente recibiría el mapa `formato → adaptador` desde afuera, como ya hacen los tests con la opción `adapters`. También podría haber un archivo `src/adapters/index.ts` que sea el único que los conoce. Así, añadir un formato nuevo sería solo agregar un archivo de adaptador más configuración.
2. **Separar el prompt de sistema en el contrato.** Hoy el contrato copia la forma de OpenAI: el sistema es un mensaje más y puede aparecer en cualquier posición. Anthropic solo admite un `system` aparte, así que el adaptador tiene que juntar todos los mensajes de sistema y pierde su posición. Un campo `system?: string` en `ChatRequest`, con `messages` solo de `user` y `assistant`, se traduce sin pérdidas a los dos formatos.
3. **Tipar el error en el contrato.** Hoy el adaptador devuelve el detalle como texto. Un campo `kind: "rate_limit" | "server" | "timeout" | "bad_request" | "auth"` permitiría que el cliente tome decisiones más finas sin parsear mensajes. Por ejemplo, esperar un poco ante un 429 o no seguir probando si la clave es inválida en todos los destinos.

## 2. Por qué un 400 no debe activar el fallback

Un 400 dice que **la petición está mal**, no que el destino tenga un problema. El fallback sirve para problemas del destino:

- **Un 429** es que ese destino está saturado o te limitó.
- **Un 5xx** es que ese destino falló por dentro.
- **Un timeout** es que ese destino no respondió a tiempo.

Mandar la misma petición a otro destino tiene sentido porque ese otro puede estar bien.

Con un 400 la petición que se manda al siguiente destino es la misma, con el mismo defecto. Por ejemplo, mensajes vacíos, un parámetro inválido o un texto que no entra en el contexto. Va a fallar igual en todos. Probarlo igual tiene costo:

- **Tiempo:** cada destino extra suma una llamada de red completa antes de dar el error.
- **Presupuesto:** algunos proveedores cobran o descuentan de la cuota también las peticiones fallidas.
- **Ruido:** el error que llega al final es el del último destino, no el primero, que era el más claro.
- **Errores ocultos:** si algún destino fuera más permisivo y la aceptara, el bug quedaría escondido y sería distinto según el destino.

Las capturas lo muestran con el servicio del curso:

- **Con `rapido`** (`capturas/04-error-400-sin-fallback.png`), el 400 corta en `curso` y no se prueba ningún otro destino.
- **Con `potente`**, a veces `chaos` devuelve primero un 429 antes de validar la petición. Eso es pasajero, así que se pasa a Anthropic. Anthropic devuelve el 400 y ahí corta.
