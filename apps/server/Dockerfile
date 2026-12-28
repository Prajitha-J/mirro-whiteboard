FROM node:20-bookworm-slim AS web-build
WORKDIR /repo
COPY apps/web/package.json apps/web/package.json
COPY package.json package.json
RUN cd apps/web && npm install
COPY apps/web apps/web
RUN cd apps/web && npm run build

FROM node:20-bookworm-slim AS server-build
WORKDIR /repo
COPY apps/server/package.json apps/server/package.json
COPY package.json package.json
RUN cd apps/server && npm install
COPY apps/server apps/server
RUN cd apps/server && npm run build

FROM node:20-bookworm-slim AS runtime
# install.sh's current release artifact is .tar.zst, not .tgz, so zstd must
# be present before running it (its own error message says as much if it's
# missing: "This version requires zstd for extraction").
RUN apt-get update \
    && apt-get install -y --no-install-recommends curl ca-certificates zstd \
    && curl -fsSL https://ollama.com/install.sh | sh \
    && rm -rf /var/lib/apt/lists/*
# curl is kept (not purged) deliberately: entrypoint.sh uses it to poll
# Ollama's readiness before starting Node. Purging it made that check fail
# silently forever ("curl: command not found"), so Node never started.

# Bake the default model into the image at build time rather than pulling it
# on every container start. On a slow/shared free-tier instance, a ~1.6GB
# pull at runtime routinely exceeded Render's deploy health-check timeout,
# so the Node server never even got a chance to start listening (only
# Ollama's own port was ever up) — this made every deploy (and every
# free-tier spin-down/wake cycle) fail or hang.
RUN ollama serve & SERVER_PID=$! && \
    for i in $(seq 1 60); do ollama list >/dev/null 2>&1 && break; sleep 1; done && \
    ollama pull gemma2:2b && \
    kill $SERVER_PID

WORKDIR /app
COPY --from=server-build /repo/apps/server/package.json ./package.json
# npm workspaces hoist most deps to the repo-root node_modules, not
# apps/server/node_modules (which ends up near-empty) — copy both, root
# first so the workspace-local one (if anything landed there) takes
# precedence, matching Node's own resolution order.
COPY --from=server-build /repo/node_modules ./node_modules
COPY --from=server-build /repo/apps/server/node_modules ./node_modules
COPY --from=server-build /repo/apps/server/dist ./dist
COPY --from=server-build /repo/apps/server/src/db/schema.sql ./dist/db/schema.sql
COPY --from=web-build /repo/apps/web/dist ./public
COPY apps/server/entrypoint.sh ./entrypoint.sh
RUN chmod +x ./entrypoint.sh

ENV OLLAMA_HOST=http://127.0.0.1:11434
ENV OLLAMA_MODEL=gemma2:2b
ENV PORT=4000
EXPOSE 4000

CMD ["./entrypoint.sh"]
