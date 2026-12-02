import "dotenv/config";
import { readFileSync } from "node:fs";
import OpenAI from "openai";

const MODEL = process.env.MODELO || "fast";
const MAX_TOKENS = Number(process.env.MAX_TOKENS) || 300;

const SYSTEM_PROMPT =
  "Resume textos. Devuelve exactamente 3 puntos clave, concisos, en español. " +
  "Cada punto en una línea que empiece con '- '. Sin texto extras o conclusiones.";

const USAGE = `Uso:
  pnpm start "Texto que quieres resumir"
  pnpm start < texto.txt

Devuelve 3 puntos clave del texto. El modelo se elige con MODELO en el .env
y el límite de salida con MAX_TOKENS (por defecto 300).`;

// Primero el argumento; si no hay, lo que llegue por la entrada estándar.
// Si nadie redirigió un archivo (stdin es la terminal) no hay texto.
function readText(): string {
  if (process.argv.length > 2) {
    return process.argv.slice(2).join(" ").trim();
  }
  if (process.stdin.isTTY) {
    return "";
  }
  return readFileSync(0, "utf-8").trim();
}

const text = readText();
if (!text) {
  console.log(USAGE);
  process.exit(1);
}

const client = new OpenAI();
let response;
try {
  response = await client.chat.completions.create({
    model: MODEL,
    max_completion_tokens: MAX_TOKENS,
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: text },
    ],
  });
} catch (error) {
  console.error(`Error al llamar al modelo "${MODEL}":`);
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}

const choice = response.choices[0];
console.log(choice.message?.content || "(respuesta vacía)");

console.log(`\n[modelo] ${MODEL}`);
console.log(`[fin] ${choice.finish_reason}`);
console.log(
  `[tokens] entrada=${response.usage?.prompt_tokens} salida=${response.usage?.completion_tokens} total=${response.usage?.total_tokens}`
);

if (choice.finish_reason === "length") {
  console.log(`\n⚠️  La respuesta se cortó: llegó al límite de ${MAX_TOKENS} tokens de salida.`);
  console.log("   Sube MAX_TOKENS en el .env si necesitas la respuesta completa.");
}
