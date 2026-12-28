import "./tracing.js";
import { createServer } from "node:http";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import express, { type NextFunction, type Request, type Response } from "express";
import cors from "cors";
import { env } from "./env.js";
import { authRouter } from "./routes/auth.js";
import { workspacesRouter } from "./routes/workspaces.js";
import { boardsRouter } from "./routes/boards.js";
import { objectsRouter } from "./routes/objects.js";
import { aiRouter } from "./routes/ai.js";
import { exportsRouter } from "./routes/exports.js";
import { evalRouter } from "./routes/eval.js";
import { createWsServer } from "./yjs/wsServer.js";
import { startExportCleanupSweep } from "./lib/minio.js";

const app = express();
app.use(cors({ origin: env.clientOrigin }));
app.use(express.json());

app.get("/health", (_req, res) => res.json({ ok: true }));

app.use("/api/auth", authRouter);
app.use("/api/eval", evalRouter);
app.use("/api/workspaces", workspacesRouter);
app.use("/api", boardsRouter);
app.use("/api", objectsRouter);
app.use("/api", aiRouter);
app.use("/api", exportsRouter);

const publicDir = join(dirname(fileURLToPath(import.meta.url)), "..", "public");
if (existsSync(publicDir)) {
  app.use(express.static(publicDir));
  app.get(/^(?!\/api|\/ws).*/, (_req, res) => res.sendFile(join(publicDir, "index.html")));
}

app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error(err);
  res.status(500).json({ error: "Internal server error" });
});

const server = createServer(app);
createWsServer(server);

server.listen(env.port, "0.0.0.0", () => {
  console.log(`Mirro server listening on :${env.port} (eval hooks: ${env.enableEvalHooks ? "on" : "off"})`);
  startExportCleanupSweep();
});
