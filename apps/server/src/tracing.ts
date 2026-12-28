import { NodeTracerProvider, BatchSpanProcessor } from "@opentelemetry/sdk-trace-node";
// Phoenix's OTLP/HTTP collector only accepts protobuf payloads (it 415s the
// JSON encoding the plain -otlp-http exporter sends by default), so use the
// -otlp-proto exporter instead, pointed at the same /v1/traces URL.
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-proto";
import { resourceFromAttributes } from "@opentelemetry/resources";
import { ATTR_SERVICE_NAME } from "@opentelemetry/semantic-conventions";
import { trace } from "@opentelemetry/api";
import { env } from "./env.js";

/**
 * Minimal, dependency-light tracing setup: one tracer, exporting to Phoenix's
 * OTLP/HTTP collector. No auto-instrumentation (no HTTP/Express spans) — the
 * only thing worth tracing here is the Ollama calls in src/ai/ollama.ts,
 * which emit their own spans with OpenInference-style LLM attributes.
 */
if (env.phoenixCollectorEndpoint) {
  const provider = new NodeTracerProvider({
    resource: resourceFromAttributes({ [ATTR_SERVICE_NAME]: "mirro-server" }),
    spanProcessors: [new BatchSpanProcessor(new OTLPTraceExporter({ url: env.phoenixCollectorEndpoint }))],
  });
  provider.register();
  console.log(`[tracing] exporting to ${env.phoenixCollectorEndpoint}`);
}

export const tracer = trace.getTracer("mirro-server");
