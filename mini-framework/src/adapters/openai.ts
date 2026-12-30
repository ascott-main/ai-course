import OpenAI from "openai";
import { type Adapter, type StopReason, DestinationError } from "../contract.js";

function stopReason(reason: string | null | undefined): StopReason {
  if (reason === "stop") return "end";
  if (reason === "length") return "length";
  return "other";
}

function toDestinationError(destination: string, error: unknown): DestinationError {
  if (error instanceof OpenAI.APIConnectionTimeoutError) {
    return new DestinationError(destination, true, "timeout");
  }
  if (error instanceof OpenAI.APIConnectionError) {
    return new DestinationError(destination, true, "error de conexión");
  }
  if (error instanceof OpenAI.APIError && error.status !== undefined) {
    const transient = error.status === 429 || error.status >= 500;
    return new DestinationError(destination, transient, `HTTP ${error.status}: ${error.message.split("\n")[0]}`);
  }
  return new DestinationError(destination, false, error instanceof Error ? error.message : String(error));
}

export const openaiAdapter: Adapter = async (target, request) => {
  // maxRetries: 0 → el plan de fallbacks lo decide el cliente, no la librería.
  const client = new OpenAI({
    apiKey: target.apiKey,
    baseURL: target.baseURL,
    timeout: target.timeoutMs,
    maxRetries: 0,
  });
  try {
    const response = await client.chat.completions.create({
      model: target.model,
      messages: request.messages,
      max_tokens: request.maxTokens,
    });
    const choice = response.choices[0];
    return {
      text: choice?.message.content ?? "",
      stopReason: stopReason(choice?.finish_reason),
      usage: {
        inputTokens: response.usage?.prompt_tokens ?? 0,
        outputTokens: response.usage?.completion_tokens ?? 0,
      },
      model: response.model || target.model,
      destination: target.destination,
    };
  } catch (error) {
    throw toDestinationError(target.destination, error);
  }
};
