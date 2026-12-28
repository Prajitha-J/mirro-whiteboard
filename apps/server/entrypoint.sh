#!/bin/sh
set -e

ollama serve &
OLLAMA_PID=$!

echo "Waiting for Ollama..."
until curl -s http://127.0.0.1:11434/api/version >/dev/null 2>&1; do
  sleep 1
done
echo "Ollama is up."

if ! ollama list | grep -q "${OLLAMA_MODEL:-gemma2:2b}"; then
  echo "Pulling model ${OLLAMA_MODEL:-gemma2:2b}..."
  ollama pull "${OLLAMA_MODEL:-gemma2:2b}"
fi

echo "Running database migrations..."
node dist/db/migrate.js

node dist/index.js &
NODE_PID=$!

trap 'kill $OLLAMA_PID $NODE_PID 2>/dev/null' TERM INT
wait $NODE_PID
