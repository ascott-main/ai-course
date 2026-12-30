// Contrato propio de la aplicación. Ningún tipo de este archivo menciona a un proveedor:
// la aplicación pide un modelo lógico ("rapido", "potente") y recibe siempre la misma forma.

export type Role = "system" | "user" | "assistant";

export interface Message {
  role: Role;
  content: string;
}

export interface ChatRequest {
  /** Modelo lógico definido en config.json, nunca un modelo de un proveedor. */
  model: string;
  messages: Message[];
  maxTokens: number;
}

/** Motivo de parada normalizado. */
export type StopReason = "end" | "length" | "other";

export interface ChatResponse {
  text: string;
  stopReason: StopReason;
  usage: { inputTokens: number; outputTokens: number };
  /** Modelo real que respondió. */
  model: string;
  /** Destino de config.json que respondió. */
  destination: string;
}

/** Lo que un adaptador necesita saber del destino elegido. */
export interface Target {
  destination: string;
  model: string;
  baseURL: string;
  apiKey: string;
  timeoutMs: number;
}

/** Un adaptador traduce entre el contrato y una API concreta. */
export type Adapter = (target: Target, request: ChatRequest) => Promise<ChatResponse>;

/**
 * Error de un destino, ya clasificado por el adaptador.
 * transient = 429, 5xx, timeout o conexión: tiene sentido probar el siguiente destino.
 */
export class DestinationError extends Error {
  constructor(
    readonly destination: string,
    readonly transient: boolean,
    detail: string,
  ) {
    super(`${destination}: ${detail}`);
    this.name = "DestinationError";
  }
}

/** Error que ve la aplicación cuando el cliente no consigue respuesta. */
export class ClientError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ClientError";
  }
}
