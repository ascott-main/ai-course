import OpenAI from "openai";
import { type ChatRequest, type ChatResponse, type StopReason, type Target, DestinationError } from "../contract.js";
import { httpErrorDetail } from "./http-error.js";

function stopReason(reason: string | null | undefined): StopReason {
  if (reason === "stop") {
    return "end";
  }
  if (reason === "length") {
    return "length";
  }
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
    return new DestinationError(destination, transient, httpErrorDetail(error.status, error.message));
  }
  return new DestinationError(destination, false, error instanceof Error ? error.message : String(error));
}

// maxRetries: 0 → el plan de fallbacks lo decide el cliente, no la librería.
function createClient(target: Target): OpenAI {
  return new OpenAI({
    apiKey: target.apiKey,
    baseURL: target.baseURL,
    timeout: target.timeoutMs,
    maxRetries: 0,
  });
}

function toChatResponse(response: OpenAI.Chat.ChatCompletion, target: Target): ChatResponse {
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
}

export async function openaiAdapter(target: Target, request: ChatRequest): Promise<ChatResponse> {
  const client = createClient(target);
  try {
    const response = await client.chat.completions.create({
      model: target.model,
      messages: request.messages,
      max_tokens: request.maxTokens,
    });
    return toChatResponse(response, target);
  } catch (error) {
    throw toDestinationError(target.destination, error);
  }
}
