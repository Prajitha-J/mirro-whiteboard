import "dotenv/config";

function required(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (value === undefined) {
    throw new Error(`Missing required env var: ${name}`);
  }
  return value;
}

export const env = {
  port: Number(process.env.PORT ?? 4000),
  databaseUrl: required("DATABASE_URL"),
  jwtSecret: required("JWT_SECRET"),
  enableEvalHooks: process.env.ENABLE_EVAL_HOOKS === "true",
  ollamaHost: process.env.OLLAMA_HOST ?? "http://127.0.0.1:11434",
  ollamaModel: process.env.OLLAMA_MODEL ?? "gemma2:2b",
  minioEndpoint: process.env.MINIO_ENDPOINT ?? "localhost",
  minioPort: Number(process.env.MINIO_PORT ?? 9000),
  minioUseSSL: process.env.MINIO_USE_SSL === "true",
  minioAccessKey: process.env.MINIO_ACCESS_KEY ?? "minioadmin",
  minioSecretKey: process.env.MINIO_SECRET_KEY ?? "minioadmin",
  minioBucket: process.env.MINIO_BUCKET ?? "mirro-exports",
  snapshotIntervalMs: Number(process.env.SNAPSHOT_INTERVAL_MS ?? 30000),
  clientOrigin: process.env.CLIENT_ORIGIN ?? "http://localhost:5173",
  phoenixCollectorEndpoint: process.env.PHOENIX_COLLECTOR_ENDPOINT,
};
