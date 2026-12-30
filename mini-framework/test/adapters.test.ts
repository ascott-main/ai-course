// Prueba los adaptadores con las librerías reales contra un servidor falso en 127.0.0.1.
import assert from "node:assert/strict";
import http from "node:http";
import { after, before, test } from "node:test";
import { anthropicAdapter } from "../src/adapters/anthropic.js";
import { openaiAdapter } from "../src/adapters/openai.js";
import { type Adapter, type ChatRequest, DestinationError } from "../src/contract.js";

let mode = "ok";
let last: { url: string; body: any } = { url: "", body: null };

const server = http.createServer((req, res) => {
  let data = "";
  req.on("data", (chunk) => (data += chunk));
  req.on("end", () => {
    last = { url: req.url!, body: JSON.parse(data) };
    if (mode === "hang") return;
    const isOpenAI = req.url!.includes("chat/completions");
    const send = (code: number, obj: unknown) => {
      res.writeHead(code, { "content-type": "application/json" });
      res.end(JSON.stringify(obj));
    };
    if (/^\d+$/.test(mode)) {
      return send(
        Number(mode),
        isOpenAI ? { error: { message: "x" } } : { type: "error", error: { type: "x", message: "x" } },
      );
    }
    const cut = mode === "length";
    send(
      200,
      isOpenAI
        ? {
            id: "1",
            object: "chat.completion",
            created: 1,
            model: "oa-real",
            choices: [{ index: 0, finish_reason: cut ? "length" : "stop", message: { role: "assistant", content: "hi" } }],
            usage: { prompt_tokens: 3, completion_tokens: 2, total_tokens: 5 },
          }
        : {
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
          },
    );
  });
});

let base = "";
before(async () => {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
after(() => {
  server.closeAllConnections();
  server.close();
});

const request: ChatRequest = {
  model: "x",
  maxTokens: 9,
  messages: [
    { role: "system", content: "S1" },
    { role: "user", content: "u" },
    { role: "system", content: "S2" },
  ],
};
const target = (baseURL: string, timeoutMs = 2000) => ({ destination: "d", model: "m", baseURL, apiKey: "fake", timeoutMs });
const adapters: [string, Adapter, () => string, string][] = [
  ["openai", openaiAdapter, () => base + "/v1", "oa-real"],
  ["anthropic", anthropicAdapter, () => base, "an-real"],
];

for (const [name, adapter, url, realModel] of adapters) {
  test(`${name}: traduce una respuesta 200 al contrato`, async () => {
    mode = "ok";
    assert.deepEqual(await adapter(target(url()), request), {
      text: "hi",
      stopReason: "end",
      usage: { inputTokens: 3, outputTokens: 2 },
      model: realModel,
      destination: "d",
    });
  });

  test(`${name}: el tope de tokens se traduce a length`, async () => {
    mode = "length";
    assert.equal((await adapter(target(url()), request)).stopReason, "length");
  });

  for (const [code, transient] of [[429, true], [500, true], [503, true], [400, false], [401, false]] as const) {
    test(`${name}: HTTP ${code} -> transient=${transient}`, async () => {
      mode = String(code);
      await assert.rejects(
        adapter(target(url()), request),
        (e: unknown) => e instanceof DestinationError && e.transient === transient,
      );
    });
  }

  test(`${name}: el timeout es pasajero`, async () => {
    mode = "hang";
    await assert.rejects(
      adapter(target(url(), 200), request),
      (e: unknown) => e instanceof DestinationError && e.transient && /timeout/.test(e.message),
    );
  });
}

test("anthropic: el prompt de sistema va aparte", async () => {
  mode = "ok";
  await anthropicAdapter(target(base), request);
  assert.equal(last.url, "/v1/messages");
  assert.equal(last.body.system, "S1\n\nS2");
  assert.deepEqual(last.body.messages, [{ role: "user", content: "u" }]);
  assert.equal(last.body.max_tokens, 9);
});

test("openai: el prompt de sistema va como mensaje", async () => {
  mode = "ok";
  await openaiAdapter(target(base + "/v1"), request);
  assert.equal(last.url, "/v1/chat/completions");
  assert.equal(last.body.messages[0].role, "system");
  assert.equal(last.body.max_tokens, 9);
});
