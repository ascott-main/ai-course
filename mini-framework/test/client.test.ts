import assert from "node:assert/strict";
import { test } from "node:test";
import { Client, type Config } from "../src/client.js";
import { type Adapter, type ChatRequest, type ChatResponse, type Target, ClientError, DestinationError } from "../src/contract.js";

const CONFIG: Config = {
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
const ENV = { A_URL: "http://a", A_KEY: "ka", B_URL: "http://b", B_KEY: "kb" };
const REQUEST: ChatRequest = { model: "potente", maxTokens: 10, messages: [{ role: "user", content: "hola" }] };

async function okAdapter(target: Target): Promise<ChatResponse> {
  return {
    text: "ok",
    stopReason: "end",
    usage: { inputTokens: 1, outputTokens: 1 },
    model: target.model,
    destination: target.destination,
  };
}

// Adaptador que siempre falla y anota qué destinos se probaron.
function failingAdapter(transient: boolean, calls: string[]): Adapter {
  return async function (target: Target): Promise<ChatResponse> {
    calls.push(target.destination);
    throw new DestinationError(target.destination, transient, transient ? "HTTP 429" : "HTTP 400");
  };
}

function silentLog(): void {}

function createClient(adapters: Record<string, Adapter>): Client {
  return new Client(CONFIG, { env: ENV, adapters, log: silentLog });
}

function isClientError(pattern: RegExp) {
  return function (error: unknown): boolean {
    return error instanceof ClientError && pattern.test(error.message);
  };
}

function main(): void {
  test("un error pasajero pasa al siguiente destino", async () => {
    const calls: string[] = [];
    const response = await createClient({ fmtA: failingAdapter(true, calls), fmtB: okAdapter }).chat(REQUEST);
    assert.deepEqual(calls, ["a"]);
    assert.equal(response.destination, "b");
    assert.equal(response.model, "m2");
  });

  test("un error de la petición no prueba otro destino", async () => {
    const calls: string[] = [];
    const otherCalls: string[] = [];
    const client = createClient({ fmtA: failingAdapter(false, calls), fmtB: failingAdapter(true, otherCalls) });
    await assert.rejects(client.chat(REQUEST), isClientError(/no se prueba otro destino/));
    assert.deepEqual(calls, ["a"]);
    assert.deepEqual(otherCalls, []);
  });

  test("si todos fallan con errores pasajeros, informa todos", async () => {
    const calls: string[] = [];
    const client = createClient({ fmtA: failingAdapter(true, calls), fmtB: failingAdapter(true, calls) });
    await assert.rejects(client.chat(REQUEST), isClientError(/fallaron todos/));
    assert.deepEqual(calls, ["a", "b"]);
  });

  test("un modelo lógico desconocido falla sin llamar a nadie", async () => {
    await assert.rejects(createClient({}).chat({ ...REQUEST, model: "gpt-4" }), /modelo desconocido/);
  });
}

main();
