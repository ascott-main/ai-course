import Anthropic from "@anthropic-ai/sdk";
import { type Adapter, type StopReason, DestinationError } from "../contract.js";

function stopReason(reason: string | null | undefined): StopReason {
  if (reason === "end_turn" || reason === "stop_sequence") return "end";
  if (reason === "max_tokens") return "length";
  return "other";
}

function toDestinationError(destination: string, error: unknown): DestinationError {
  if (error instanceof Anthropic.APIConnectionTimeoutError) {
    return new DestinationError(destination, true, "timeout");
  }
  if (error instanceof Anthropic.APIConnectionError) {
    return new DestinationError(destination, true, "error de conexión");
  }
  if (error instanceof Anthropic.APIError && error.status !== undefined) {
    // 529 (overloaded) también es >= 500.
    const transient = error.status === 429 || error.status >= 500;
    return new DestinationError(destination, transient, `HTTP ${error.status}: ${error.message.split("\n")[0]}`);
  }
  return new DestinationError(destination, false, error instanceof Error ? error.message : String(error));
}

export const anthropicAdapter: Adapter = async (target, request) => {
  const client = new Anthropic({
    apiKey: target.apiKey,
    baseURL: target.baseURL,
    timeout: target.timeoutMs,
    maxRetries: 0,
  });
  // Diferencia de formato: en Anthropic el prompt de sistema va aparte, no como mensaje.
  const system = request.messages
    .filter((m) => m.role === "system")
    .map((m) => m.content)
    .join("\n\n");
  const messages = request.messages
    .filter((m) => m.role !== "system")
    .map((m) => ({ role: m.role as "user" | "assistant", content: m.content }));
  try {
    const response = await client.messages.create({
      model: target.model,
      max_tokens: request.maxTokens,
      ...(system ? { system } : {}),
      messages,
    });
    const text = response.content
      .map((block) => (block.type === "text" ? block.text : ""))
      .join("");
    return {
      text,
      stopReason: stopReason(response.stop_reason),
      usage: {
        inputTokens: response.usage.input_tokens,
        outputTokens: response.usage.output_tokens,
      },
      model: response.model || target.model,
      destination: target.destination,
    };
  } catch (error) {
    throw toDestinationError(target.destination, error);
  }
};
