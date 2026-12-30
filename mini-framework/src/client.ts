import { readFileSync } from "node:fs";
import { anthropicAdapter } from "./adapters/anthropic.js";
import { openaiAdapter } from "./adapters/openai.js";
import {
  type Adapter,
  type ChatRequest,
  type ChatResponse,
  ClientError,
  DestinationError,
} from "./contract.js";

export interface Config {
  logical_models: Record<string, { destination: string; model: string }[]>;
  destinations: Record<string, { format: string; base_url_env: string; api_key_env: string }>;
}

export interface ClientOptions {
  timeoutMs?: number;
  env?: NodeJS.ProcessEnv;
  /** Adaptadores por formato; los tests inyectan falsos. */
  adapters?: Record<string, Adapter>;
  log?: (line: string) => void;
}

const DEFAULT_ADAPTERS: Record<string, Adapter> = {
  openai: openaiAdapter,
  anthropic: anthropicAdapter,
};

export function loadConfig(path: string): Config {
  return JSON.parse(readFileSync(path, "utf-8")) as Config;
}

export class Client {
  private readonly adapters: Record<string, Adapter>;
  private readonly env: NodeJS.ProcessEnv;
  private readonly timeoutMs: number;
  private readonly log: (line: string) => void;

  constructor(
    private readonly config: Config,
    options: ClientOptions = {},
  ) {
    this.adapters = options.adapters ?? DEFAULT_ADAPTERS;
    this.env = options.env ?? process.env;
    this.timeoutMs = options.timeoutMs ?? 30_000;
    this.log = options.log ?? ((line) => console.error(line));
  }

  /**
   * Recorre el plan del modelo lógico en orden. Un error pasajero (429, 5xx, timeout)
   * pasa al siguiente destino; un error de la petición (400…) corta: fallaría en todos.
   */
  async chat(request: ChatRequest): Promise<ChatResponse> {
    const plan = this.config.logical_models[request.model];
    if (!plan || plan.length === 0) {
      throw new ClientError(`modelo desconocido: "${request.model}"`);
    }
    const failures: string[] = [];
    for (const [index, step] of plan.entries()) {
      const destination = this.config.destinations[step.destination];
      if (!destination) throw new ClientError(`destino no configurado: "${step.destination}"`);
      const adapter = this.adapters[destination.format];
      if (!adapter) throw new ClientError(`formato sin adaptador: "${destination.format}"`);
      const baseURL = this.env[destination.base_url_env];
      const apiKey = this.env[destination.api_key_env];
      if (!baseURL || !apiKey) {
        throw new ClientError(
          `faltan ${destination.base_url_env} o ${destination.api_key_env} para el destino "${step.destination}"`,
        );
      }
      try {
        return await adapter(
          { destination: step.destination, model: step.model, baseURL, apiKey, timeoutMs: this.timeoutMs },
          request,
        );
      } catch (error) {
        if (!(error instanceof DestinationError)) throw error;
        if (!error.transient) {
          throw new ClientError(`error de la petición, no se prueba otro destino: ${error.message}`);
        }
        failures.push(error.message);
        const next = plan[index + 1];
        this.log(
          next
            ? `${step.destination}/${step.model} falló (${error.message}); pruebo ${next.destination}/${next.model}`
            : `${step.destination}/${step.model} falló (${error.message}); no quedan destinos`,
        );
      }
    }
    throw new ClientError(`fallaron todos los destinos de "${request.model}": ${failures.join(" | ")}`);
  }
}
