// El resumidor solo conoce el cliente y su contrato: nunca importa openai ni @anthropic-ai/sdk.
import "dotenv/config";
import { readFileSync } from "node:fs";
import { Client, loadConfig } from "./src/client.js";
import type { ChatResponse, Message } from "./src/contract.js";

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

type Settings = {
  model: string;
  timeoutSeconds: number;
  maxTokens: number;
  emptyMessages: boolean;
};

// Lee la configuración del entorno, con valores por defecto.
function readSettings(): Settings {
  return {
    model: process.env.MODELO || "rapido",
    timeoutSeconds: Number(process.env.TIMEOUT_S) || 30,
    maxTokens: Number(process.env.MAX_TOKENS) || 300,
    // Solo para la prueba del error permanente: manda la lista de mensajes vacía (400).
    emptyMessages: process.env.MENSAJES_VACIOS === "1",
  };
}

// Primero el argumento; si no hay, lo que llegue por la entrada estándar.
function readText(): string {
  if (process.argv.length > 2) {
    return process.argv.slice(2).join(" ").trim();
  }
  if (process.stdin.isTTY) {
    return "";
  }
  return readFileSync(0, "utf-8").trim();
}

function createClient(settings: Settings): Client {
  const configPath = new URL("./config.json", import.meta.url).pathname;
  return new Client(loadConfig(configPath), { timeoutMs: settings.timeoutSeconds * 1000 });
}

function buildMessages(text: string, settings: Settings): Message[] {
  if (settings.emptyMessages) {
    return [];
  }
  return [
    { role: "system", content: SYSTEM_PROMPT },
    { role: "user", content: text },
  ];
}

function printSummary(response: ChatResponse, settings: Settings): void {
  console.log(response.text);
  console.log(`\n[destino] ${response.destination}  [modelo] ${response.model}  [fin] ${response.stopReason}`);
  console.log(`[tokens] entrada=${response.usage.inputTokens} salida=${response.usage.outputTokens}`);
  if (response.stopReason === "length") {
    console.error(`aviso: la respuesta se cortó por el tope de tokens (MAX_TOKENS=${settings.maxTokens}).`);
  }
}

function exitWithError(error: unknown): never {
  console.error(`Error: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}

async function main(): Promise<void> {
  const settings = readSettings();
  const text = readText();
  if (!text && !settings.emptyMessages) {
    console.log(USAGE);
    process.exit(1);
  }

  const client = createClient(settings);
  try {
    const response = await client.chat({
      model: settings.model,
      maxTokens: settings.maxTokens,
      messages: buildMessages(text, settings),
    });
    printSummary(response, settings);
  } catch (error) {
    exitWithError(error);
  }
}

main();
