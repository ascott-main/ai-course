import Anthropic from "@anthropic-ai/sdk";
import { type ChatRequest, type ChatResponse, type StopReason, type Target, DestinationError } from "../contract.js";
import { httpErrorDetail } from "./http-error.js";

type AnthropicMessage = { role: "user" | "assistant"; content: string };

function stopReason(reason: string | null | undefined): StopReason {
  if (reason === "end_turn" || reason === "stop_sequence") {
    return "end";
  }
  if (reason === "max_tokens") {
    return "length";
  }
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
    return new DestinationError(destination, transient, httpErrorDetail(error.status, error.message));
  }
  return new DestinationError(destination, false, error instanceof Error ? error.message : String(error));
}

// maxRetries: 0 → el plan de fallbacks lo decide el cliente, no la librería.
function createClient(target: Target): Anthropic {
  return new Anthropic({
    apiKey: target.apiKey,
    baseURL: target.baseURL,
    timeout: target.timeoutMs,
    maxRetries: 0,
  });
}

// Diferencia de formato: en Anthropic el prompt de sistema va aparte, no como mensaje.
function systemPrompt(request: ChatRequest): string {
  return request.messages
    .filter((message) => message.role === "system")
    .map((message) => message.content)
    .join("\n\n");
}

function conversation(request: ChatRequest): AnthropicMessage[] {
  return request.messages
    .filter((message) => message.role !== "system")
    .map((message) => ({ role: message.role as AnthropicMessage["role"], content: message.content }));
}

function toChatResponse(response: Anthropic.Message, target: Target): ChatResponse {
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
}

export async function anthropicAdapter(target: Target, request: ChatRequest): Promise<ChatResponse> {
  const client = createClient(target);
  const system = systemPrompt(request);
  try {
    const response = await client.messages.create({
      model: target.model,
      max_tokens: request.maxTokens,
      ...(system ? { system } : {}),
      messages: conversation(request),
    });
    return toChatResponse(response, target);
  } catch (error) {
    throw toDestinationError(target.destination, error);
  }
}
