import { SpanStatusCode } from "@opentelemetry/api";
import { env } from "../env.js";
import { tracer } from "../tracing.js";

interface GenerateOptions {
  system: string;
  prompt: string;
}

interface OllamaResponse {
  response: string;
  prompt_eval_count?: number;
  eval_count?: number;
}

/**
 * Span attributes follow the OpenInference semantic conventions
 * (https://arize-ai.github.io/openinference/spec/semantic_conventions.html)
 * so Phoenix renders this as an LLM span with token-usage counts, rather than
 * a generic HTTP call.
 */
async function generateRaw(options: GenerateOptions): Promise<string> {
  return tracer.startActiveSpan("ollama.generate", async (span) => {
    span.setAttributes({
      "openinference.span.kind": "LLM",
      "llm.provider": "ollama",
      "llm.model_name": env.ollamaModel,
      "input.value": options.prompt.slice(0, 2000),
    });
    try {
      const res = await fetch(`${env.ollamaHost}/api/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: env.ollamaModel,
          system: options.system,
          prompt: options.prompt,
          format: "json",
          stream: false,
        }),
      });
      if (!res.ok) {
        throw new Error(`Ollama request failed: ${res.status} ${await res.text()}`);
      }
      const body = (await res.json()) as OllamaResponse;
      const promptTokens = body.prompt_eval_count ?? 0;
      const completionTokens = body.eval_count ?? 0;
      span.setAttributes({
        "llm.token_count.prompt": promptTokens,
        "llm.token_count.completion": completionTokens,
        "llm.token_count.total": promptTokens + completionTokens,
        "output.value": body.response.slice(0, 2000),
      });
      return body.response;
    } catch (err) {
      span.recordException(err as Error);
      span.setStatus({ code: SpanStatusCode.ERROR, message: (err as Error).message });
      throw err;
    } finally {
      span.end();
    }
  });
}

/**
 * Small local models are noticeably less reliable at strict JSON than hosted
 * frontier models, so every call gets one retry with a sharper reminder
 * before giving up.
 */
export async function generateJson<T>(options: GenerateOptions, isValid: (value: unknown) => value is T): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const raw = await generateRaw(
        attempt === 0
          ? options
          : { ...options, prompt: `${options.prompt}\n\nRespond with ONLY valid JSON matching the required shape. No prose, no markdown fences.` }
      );
      const parsed: unknown = JSON.parse(raw);
      if (isValid(parsed)) return parsed;
      lastError = new Error("Ollama response did not match the expected shape");
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Ollama generation failed");
}
