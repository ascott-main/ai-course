import assert from "node:assert/strict";
import { test } from "node:test";
import { Client, type Config } from "../src/client.js";
import { type Adapter, type ChatRequest, ClientError, DestinationError } from "../src/contract.js";

const config: Config = {
  logical_models: {
    potente: [
      { destination: "a", model: "m1" },
      { destination: "b", model: "m2" },
    ],
  },
  destinations: {
    a: { format: "fmtA", base_url_env: "A_URL", api_key_env: "A_KEY" },
    b: { format: "fmtB", base_url_env: "B_URL", api_key_env: "B_KEY" },
  },
};
const env = { A_URL: "http://a", A_KEY: "ka", B_URL: "http://b", B_KEY: "kb" };
const request: ChatRequest = { model: "potente", maxTokens: 10, messages: [{ role: "user", content: "hola" }] };

const ok: Adapter = async (target) => ({
  text: "ok",
  stopReason: "end",
  usage: { inputTokens: 1, outputTokens: 1 },
  model: target.model,
  destination: target.destination,
});
const failing = (transient: boolean, calls: string[]): Adapter => async (target) => {
  calls.push(target.destination);
  throw new DestinationError(target.destination, transient, transient ? "HTTP 429" : "HTTP 400");
};

function client(adapters: Record<string, Adapter>) {
  return new Client(config, { env, adapters, log: () => {} });
}

test("un error pasajero pasa al siguiente destino", async () => {
  const calls: string[] = [];
  const response = await client({ fmtA: failing(true, calls), fmtB: ok }).chat(request);
  assert.deepEqual(calls, ["a"]);
  assert.equal(response.destination, "b");
  assert.equal(response.model, "m2");
});

test("un error de la petición no prueba otro destino", async () => {
  const calls: string[] = [];
  const bCalls: string[] = [];
  await assert.rejects(
    client({ fmtA: failing(false, calls), fmtB: failing(true, bCalls) }).chat(request),
    (e: unknown) => e instanceof ClientError && /no se prueba otro destino/.test(e.message),
  );
  assert.deepEqual(calls, ["a"]);
  assert.deepEqual(bCalls, []);
});

test("si todos fallan con errores pasajeros, informa todos", async () => {
  const calls: string[] = [];
  await assert.rejects(
    client({ fmtA: failing(true, calls), fmtB: failing(true, calls) }).chat(request),
    (e: unknown) => e instanceof ClientError && /fallaron todos/.test(e.message),
  );
  assert.deepEqual(calls, ["a", "b"]);
});

test("un modelo lógico desconocido falla sin llamar a nadie", async () => {
  await assert.rejects(client({}).chat({ ...request, model: "gpt-4" }), /modelo desconocido/);
});
