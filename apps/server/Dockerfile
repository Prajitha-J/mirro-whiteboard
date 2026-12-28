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
    && apt-get purge -y curl \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY --from=server-build /repo/apps/server/package.json ./package.json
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
