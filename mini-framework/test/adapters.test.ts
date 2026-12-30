// Prueba los adaptadores con las librerías reales contra un servidor falso en 127.0.0.1.
import assert from "node:assert/strict";
import http from "node:http";
import { after, before, test } from "node:test";
import { anthropicAdapter } from "../src/adapters/anthropic.js";
import { openaiAdapter } from "../src/adapters/openai.js";
import { type Adapter, type ChatRequest, type Target, DestinationError } from "../src/contract.js";

// Mensaje real del servicio del curso ante un 429 de chaos: pega dos frases sin espacio.
const GLUED_MESSAGE =
  "litellm.RateLimitError: this is a mock rate limit errorNo fallback model group found for original model_group=chaos.";

const REQUEST: ChatRequest = {
  model: "x",
  maxTokens: 9,
  messages: [
    { role: "system", content: "S1" },
    { role: "user", content: "u" },
    { role: "system", content: "S2" },
  ],
};

type MockState = { mode: string; errorMessage: string; last: { url: string; body: any }; base: string };

function openaiBody(cut: boolean) {
  return {
    id: "1",
    object: "chat.completion",
    created: 1,
    model: "oa-real",
    choices: [{ index: 0, finish_reason: cut ? "length" : "stop", message: { role: "assistant", content: "hi" } }],
    usage: { prompt_tokens: 3, completion_tokens: 2, total_tokens: 5 },
  };
}

function anthropicBody(cut: boolean) {
  return {
    id: "1",
    type: "message",
    role: "assistant",
    model: "an-real",
    content: [
      { type: "text", text: "h" },
      { type: "text", text: "i" },
    ],
    stop_reason: cut ? "max_tokens" : "end_turn",
    stop_sequence: null,
    usage: { input_tokens: 3, output_tokens: 2 },
  };
}

function errorBody(isOpenAI: boolean, message: string) {
  if (isOpenAI) {
    return { error: { message } };
  }
  return { type: "error", error: { type: "x", message } };
}

// Responde según state.mode: "ok", "length", "hang" (nunca responde) o un código HTTP.
function createMockServer(state: MockState): http.Server {
  return http.createServer((req, res) => {
    let data = "";
    req.on("data", (chunk) => {
      data += chunk;
    });
    req.on("end", () => {
      state.last = { url: req.url!, body: JSON.parse(data) };
      if (state.mode === "hang") {
        return;
      }
      const isOpenAI = req.url!.includes("chat/completions");
      res.writeHead(/^\d+$/.test(state.mode) ? Number(state.mode) : 200, { "content-type": "application/json" });
      if (/^\d+$/.test(state.mode)) {
        res.end(JSON.stringify(errorBody(isOpenAI, state.errorMessage)));
        return;
      }
      const cut = state.mode === "length";
      res.end(JSON.stringify(isOpenAI ? openaiBody(cut) : anthropicBody(cut)));
    });
  });
}

function target(baseURL: string, timeoutMs = 2000): Target {
  return { destination: "d", model: "m", baseURL, apiKey: "fake", timeoutMs };
}

function isDestinationError(check: (error: DestinationError) => boolean) {
  return function (error: unknown): boolean {
    return error instanceof DestinationError && check(error);
  };
}

function registerAdapterTests(state: MockState, name: string, adapter: Adapter, url: () => string, realModel: string): void {
  test(`${name}: traduce una respuesta 200 al contrato`, async () => {
    state.mode = "ok";
    assert.deepEqual(await adapter(target(url()), REQUEST), {
      text: "hi",
      stopReason: "end",
      usage: { inputTokens: 3, outputTokens: 2 },
      model: realModel,
      destination: "d",
    });
  });

  test(`${name}: el tope de tokens se traduce a length`, async () => {
    state.mode = "length";
    assert.equal((await adapter(target(url()), REQUEST)).stopReason, "length");
  });

  for (const [code, transient] of [[429, true], [500, true], [503, true], [400, false], [401, false]] as const) {
    test(`${name}: HTTP ${code} -> transient=${transient}`, async () => {
      state.mode = String(code);
      state.errorMessage = "x";
      await assert.rejects(adapter(target(url()), REQUEST), isDestinationError((e) => e.transient === transient));
    });
  }

  test(`${name}: el timeout es pasajero`, async () => {
    state.mode = "hang";
    await assert.rejects(
      adapter(target(url(), 200), REQUEST),
      isDestinationError((e) => e.transient && /timeout/.test(e.message)),
    );
  });

  test(`${name}: separa las frases que el servicio pega sin espacio`, async () => {
    state.mode = "429";
    state.errorMessage = GLUED_MESSAGE;
    await assert.rejects(
      adapter(target(url()), REQUEST),
      isDestinationError((e) =>
        e.message.includes("RateLimitError: this is a mock rate limit error No fallback model group"),
      ),
    );
  });
}

function registerRequestShapeTests(state: MockState): void {
  test("anthropic: el prompt de sistema va aparte", async () => {
    state.mode = "ok";
    await anthropicAdapter(target(state.base), REQUEST);
    assert.equal(state.last.url, "/v1/messages");
    assert.equal(state.last.body.system, "S1\n\nS2");
    assert.deepEqual(state.last.body.messages, [{ role: "user", content: "u" }]);
    assert.equal(state.last.body.max_tokens, 9);
  });

  test("openai: el prompt de sistema va como mensaje", async () => {
    state.mode = "ok";
    await openaiAdapter(target(state.base + "/v1"), REQUEST);
    assert.equal(state.last.url, "/v1/chat/completions");
    assert.equal(state.last.body.messages[0].role, "system");
    assert.equal(state.last.body.max_tokens, 9);
  });
}

function main(): void {
  const state: MockState = { mode: "ok", errorMessage: "x", last: { url: "", body: null }, base: "" };
  const server = createMockServer(state);

  before(async () => {
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", resolve);
    });
    state.base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  });
  after(() => {
    server.closeAllConnections();
    server.close();
  });

  registerAdapterTests(state, "openai", openaiAdapter, () => state.base + "/v1", "oa-real");
  registerAdapterTests(state, "anthropic", anthropicAdapter, () => state.base, "an-real");
  registerRequestShapeTests(state);
}

main();
