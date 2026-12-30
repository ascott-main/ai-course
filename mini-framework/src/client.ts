import { readFileSync } from "node:fs";
import { anthropicAdapter } from "./adapters/anthropic.js";
import { openaiAdapter } from "./adapters/openai.js";
import {
  type Adapter,
  type ChatRequest,
  type ChatResponse,
  type Target,
  ClientError,
  DestinationError,
} from "./contract.js";

type PlanStep = { destination: string; model: string };

export interface Config {
  logical_models: Record<string, PlanStep[]>;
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

const DEFAULT_TIMEOUT_MS = 30_000;

export function loadConfig(path: string): Config {
  return JSON.parse(readFileSync(path, "utf-8")) as Config;
}

function logToStderr(line: string): void {
  console.error(line);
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
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.log = options.log ?? logToStderr;
  }

  /**
   * Recorre el plan del modelo lógico en orden. Un error pasajero (429, 5xx, timeout)
   * pasa al siguiente destino; un error de la petición (400…) corta: fallaría en todos.
   */
  async chat(request: ChatRequest): Promise<ChatResponse> {
    const plan = this.planFor(request.model);
    const failures: string[] = [];
    for (const [index, step] of plan.entries()) {
      const { adapter, target } = this.resolve(step);
      try {
        return await adapter(target, request);
      } catch (error) {
        if (!(error instanceof DestinationError)) {
          throw error;
        }
        if (!error.transient) {
          throw new ClientError(`error de la petición, no se prueba otro destino: ${error.message}`);
        }
        failures.push(error.message);
        this.logFallback(step, plan[index + 1], error);
      }
    }
    throw new ClientError(`fallaron todos los destinos de "${request.model}": ${failures.join(" | ")}`);
  }

  private planFor(model: string): PlanStep[] {
    const plan = this.config.logical_models[model];
    if (!plan || plan.length === 0) {
      throw new ClientError(`modelo desconocido: "${model}"`);
    }
    return plan;
  }

  private resolve(step: PlanStep): { adapter: Adapter; target: Target } {
    const destination = this.config.destinations[step.destination];
    if (!destination) {
      throw new ClientError(`destino no configurado: "${step.destination}"`);
    }
    const adapter = this.adapters[destination.format];
    if (!adapter) {
      throw new ClientError(`formato sin adaptador: "${destination.format}"`);
    }
    const baseURL = this.env[destination.base_url_env];
    const apiKey = this.env[destination.api_key_env];
    if (!baseURL || !apiKey) {
      throw new ClientError(
        `faltan ${destination.base_url_env} o ${destination.api_key_env} para el destino "${step.destination}"`,
      );
    }
    return {
      adapter,
      target: { destination: step.destination, model: step.model, baseURL, apiKey, timeoutMs: this.timeoutMs },
    };
  }

  private logFallback(step: PlanStep, next: PlanStep | undefined, error: DestinationError): void {
    const failed = `${step.destination}/${step.model} falló (${error.message})`;
    if (next) {
      this.log(`${failed}; pruebo ${next.destination}/${next.model}`);
    } else {
      this.log(`${failed}; no quedan destinos`);
    }
  }
}
