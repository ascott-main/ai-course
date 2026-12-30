// El resumidor solo conoce el cliente y su contrato: nunca importa openai ni @anthropic-ai/sdk.
import "dotenv/config";
import { readFileSync } from "node:fs";
import { Client, loadConfig } from "./src/client.js";

const MODEL = process.env.MODELO || "rapido";
const TIMEOUT_S = Number(process.env.TIMEOUT_S) || 30;
const MAX_TOKENS = Number(process.env.MAX_TOKENS) || 300;
// Solo para la prueba del error permanente: manda la lista de mensajes vacía (400).
const EMPTY_MESSAGES = process.env.MENSAJES_VACIOS === "1";

const SYSTEM_PROMPT =
  "Resume textos. Devuelve exactamente 3 puntos clave, concisos, en español. " +
  "Cada punto en una línea que empiece con '- '. Sin texto extra ni conclusiones.";

const USAGE = `Uso:
  pnpm start "Texto que quieres resumir"
  pnpm start < texto.txt

Variables (en .env o en la línea de comandos):
  MODELO          modelo lógico de config.json (por defecto rapido; potente usa chaos con plan B)
  TIMEOUT_S       segundos de espera por destino (por defecto 30)
  MAX_TOKENS      tope de tokens de la respuesta (por defecto 300)
  MENSAJES_VACIOS=1  envía la lista de mensajes vacía (prueba de error 400)`;

function readText(): string {
  if (process.argv.length > 2) return process.argv.slice(2).join(" ").trim();
  if (process.stdin.isTTY) return "";
  return readFileSync(0, "utf-8").trim();
}

const text = readText();
if (!text && !EMPTY_MESSAGES) {
  console.log(USAGE);
  process.exit(1);
}

const client = new Client(loadConfig(new URL("./config.json", import.meta.url).pathname), {
  timeoutMs: TIMEOUT_S * 1000,
});

try {
  const response = await client.chat({
    model: MODEL,
    maxTokens: MAX_TOKENS,
    messages: EMPTY_MESSAGES
      ? []
      : [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: text },
        ],
  });
  console.log(response.text);
  console.log(`\n[destino] ${response.destination}  [modelo] ${response.model}  [fin] ${response.stopReason}`);
  console.log(`[tokens] entrada=${response.usage.inputTokens} salida=${response.usage.outputTokens}`);
  if (response.stopReason === "length") {
    console.error(`aviso: la respuesta se cortó por el tope de tokens (MAX_TOKENS=${MAX_TOKENS}).`);
  }
} catch (error) {
  console.error(`Error: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
