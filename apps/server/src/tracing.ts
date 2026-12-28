import { trace } from "@opentelemetry/api";
import { env } from "./env.js";

/**
 * Minimal, dependency-light tracing setup: one tracer, exporting to Phoenix's
 * OTLP/HTTP collector. No auto-instrumentation (no HTTP/Express spans) — the
 * only thing worth tracing here is the Ollama calls in src/ai/ollama.ts,
 * which emit their own spans with OpenInference-style LLM attributes.
 *
 * The OTel SDK/exporter packages are imported dynamically, only when a
 * collector endpoint is actually configured. In a hoisted npm-workspaces
 * install, a nested copy of @opentelemetry/api with a different version
 * than the one these packages expect can make Node's ESM loader reject a
 * named import inside them at module-evaluation time, which previously
 * crashed the whole server on startup even when tracing was never enabled.
 */
if (env.phoenixCollectorEndpoint) {
  const { NodeTracerProvider, BatchSpanProcessor } = await import("@opentelemetry/sdk-trace-node");
  // Phoenix's OTLP/HTTP collector only accepts protobuf payloads (it 415s
  // the JSON encoding the plain -otlp-http exporter sends by default), so
  // use the -otlp-proto exporter instead, pointed at the same /v1/traces URL.
  const { OTLPTraceExporter } = await import("@opentelemetry/exporter-trace-otlp-proto");
  const { resourceFromAttributes } = await import("@opentelemetry/resources");
  const { ATTR_SERVICE_NAME } = await import("@opentelemetry/semantic-conventions");

  const provider = new NodeTracerProvider({
    resource: resourceFromAttributes({ [ATTR_SERVICE_NAME]: "mirro-server" }),
    spanProcessors: [new BatchSpanProcessor(new OTLPTraceExporter({ url: env.phoenixCollectorEndpoint }))],
  });
  provider.register();
  console.log(`[tracing] exporting to ${env.phoenixCollectorEndpoint}`);
}

export const tracer = trace.getTracer("mirro-server");
