import "dotenv/config";
import { readFileSync } from "node:fs";
import OpenAI from "openai";

const MAX_ATTEMPTS = 4;
const BASE_DELAY_S = 1;

const SYSTEM_PROMPT =
  "Resume textos. Devuelve exactamente 3 puntos clave, concisos, en español. " +
  "Cada punto en una línea que empiece con '- '. Sin texto extra ni conclusiones.";

const USAGE = `Uso:
  pnpm start "Texto que quieres resumir"
  pnpm start < texto.txt

Variables (en .env o en la línea de comandos):
  MODELO          modelo a usar (por defecto fast; chaos falla al azar con 429)
  TIMEOUT_S       segundos de espera por intento (por defecto 30)
  MAX_TOKENS      tope de tokens de la respuesta (por defecto 300)
  MENSAJES_VACIOS=1  envía la lista de mensajes vacía (prueba de error 400)`;

type Config = {
  model: string;
  secondsTimeout: number;
  maxTokens: number;
  emptyMessages: boolean;
};

type Messages = OpenAI.Chat.ChatCompletionMessageParam[];

// Lee la configuración del entorno, con valores por defecto.
function readConfig(): Config {
  return {
    model: process.env.MODELO || "fast",
    secondsTimeout: Number(process.env.TIMEOUT_S) || 30,
    maxTokens: Number(process.env.MAX_TOKENS) || 300,
    // Solo para la prueba del error permanente: manda la lista de mensajes vacía.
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

// Max retries 0 ya que los reintentos se manejan en withRetries.
function createClient(config: Config): OpenAI {
  return new OpenAI({ maxRetries: 0, timeout: config.secondsTimeout * 1000 });
}

function buildMessages(text: string, config: Config): Messages {
  if (config.emptyMessages) {
    return [];
  }
  return [
    { role: "system", content: SYSTEM_PROMPT },
    { role: "user", content: text },
  ];
}

// Pasajeros: 429, 5xx, timeouts y errores de conexión. El resto falla a la primera.
function isTemporalError(error: unknown): boolean {
  if (error instanceof OpenAI.APIConnectionError) {
    return true; // incluye el timeout
  }
  if (error instanceof OpenAI.APIError && error.status !== undefined) {
    return error.status === 429 || error.status >= 500;
  }
  return false;
}

function errorToText(error: unknown, config: Config): string {
  if (error instanceof OpenAI.APIConnectionTimeoutError) {
    return `timeout (${config.secondsTimeout} s)`;
  }
  if (error instanceof OpenAI.APIConnectionError) {
    return "error de conexión";
  }
  if (error instanceof OpenAI.APIError && error.status !== undefined) {
    return `HTTP ${error.status}: ${error.message.split("\n")[0]}`;
  }
  return error instanceof Error ? error.message : String(error);
}

function sleep(seconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, seconds * 1000));
}

// Espera exponencial aleatoria: tiempo al azar entre 0 y un tope que se duplica (1 s, 2 s, 4 s).
function waitSeconds(attempt: number): { wait: number; max: number } {
  const newMaxSeconds = BASE_DELAY_S * 2 ** (attempt - 1);
  return { wait: Math.random() * newMaxSeconds, max: newMaxSeconds };
}

// Ejecuta callback y la reintenta solo ante errores pasajeros, hasta MAX_ATTEMPTS intentos.
async function withRetries<T>(callback: () => Promise<T>, config: Config): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await callback();
    } catch (error) {
      const reason = errorToText(error, config);
      if (!isTemporalError(error)) {
        throw new Error(`error permanente, no se reintenta: ${reason}`);
      }
      if (attempt === MAX_ATTEMPTS) {
        throw new Error(`se agotaron los ${MAX_ATTEMPTS} intentos; último error: ${reason}`);
      }
      const { wait, max } = waitSeconds(attempt);
      console.error(
        `intento ${attempt}/${MAX_ATTEMPTS} falló (${reason}); reintento en ${wait.toFixed(2)} s (tope ${max} s)`,
      );
      await sleep(wait);
    }
  }
}

async function aiRealModelCall(client: OpenAI, messages: Messages, config: Config) {
  return withRetries(
    () =>
      client.chat.completions.create({
        model: config.model,
        messages,
        max_tokens: config.maxTokens,
      }),
    config,
  );
}

// Antes de mostrar el resumen, avisa si se cortó por el tope de tokens.
function printSummary(response: OpenAI.Chat.ChatCompletion, config: Config): void {
  const choice = response.choices[0];
  if (choice?.finish_reason === "length") {
    console.error(`aviso: la respuesta se cortó por el tope de tokens (MAX_TOKENS=${config.maxTokens}).`);
  }
  console.log(choice?.message.content ?? "");
}

function exitWithError(error: unknown): never {
  console.error(`Error: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}

async function main(): Promise<void> {
  const config = readConfig();
  const text = readText();
  if (!text && !config.emptyMessages) {
    console.log(USAGE);
    process.exit(1);
  }

  const client = createClient(config);
  const messages = buildMessages(text, config);
  try {
    const response = await aiRealModelCall(client, messages, config);
    printSummary(response, config);
  } catch (error) {
    exitWithError(error);
  }
}

main();
