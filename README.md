# Mirro — Realtime Collaborative Whiteboard with AI Facilitator

An infinite-canvas whiteboard where multiple people edit at once without conflicts, offline edits merge cleanly on reconnect, and an AI facilitator clusters sticky notes, turns text into diagrams, and summarizes the board — built for the "Scale" Full Stack Developer assessment.

## Architecture

Deliberately a **monolith** (one Node/TypeScript service) rather than the brief's suggested multi-service split, to maximize correctness and test coverage within a 1-2 day build. It still cleanly separates each concern internally:

```
apps/web      React + Vite + TypeScript, Konva for the canvas, Yjs client
apps/server   Node + Express + TypeScript
  ├─ auth/        JWT auth, role middleware
  ├─ routes/      REST: auth, workspaces, boards, objects, ai, exports, eval
  ├─ yjs/         Y.Doc manager (one doc per board) + custom WebSocket sync server
  ├─ ai/          Ollama client + the 3 AI facilitator jobs
  ├─ db/          Postgres schema + migration
  └─ lib/         MinIO client, async-handler
```

One Postgres instance holds everything relational (users, workspaces, boards, roles, share links, Yjs snapshots, AI job records). One local Ollama process provides the AI model, no external API calls. MinIO (or any S3-compatible store) holds only temporary export files.

## How the CRDT resolves a conflict

Each board is one [Yjs](https://yjs.dev) `Y.Doc`, held in memory on the server (`src/yjs/docManager.ts`) and mirrored in every connected browser. Board objects live in a `Y.Map` keyed by object id, each value itself a `Y.Map` of fields (`x`, `y`, `text`, ...).

Yjs resolves concurrent edits with **per-field, per-key last-writer-wins** based on each client's Lamport-style clock, not whole-document locking:
- If two users drag the **same** sticky note at once, both position updates are `Y.Map.set("x", ...)` calls; Yjs deterministically picks the causally-later write on each field, so every client converges to the same final position without a merge conflict ever surfacing to a user.
- If two users edit **different** objects (or different fields of the same object) at once, both edits simply coexist — there is nothing to resolve.
- New objects (new map keys) from different clients never collide, since ids are client-generated UUIDs.

Both the REST API and the live WebSocket connections mutate the exact same in-memory `Y.Doc` for a board (`getBoardDoc(boardId)` in `docManager.ts`), so a `POST /api/boards/{id}/objects` call and a live drag in the browser go through the identical CRDT and broadcast path — there is no separate "API data" that could drift from "canvas data."

A real race condition was found and fixed here during development: concurrent WebSocket connections to the same board could each create their own `Y.Doc` before the board's entry was cached, silently splitting clients across different document instances. The fix caches the *in-flight promise* of the doc's creation, not just its resolved value, so every concurrent caller awaits the same creation. This is verified by `apps/server/src/scripts/testMultiClientSync.ts`, which opens 3 independent WebSocket clients and asserts they converge after concurrent edits (`npm run test:sync`).

## How snapshots and updates are stored

- The live doc accumulates Yjs updates in memory. A per-board timer (`SNAPSHOT_INTERVAL_MS`, default 30s) checks whether any updates happened since the last snapshot; if so, it calls `Y.encodeStateAsUpdate(doc)` to get the doc's full compacted binary state and inserts it as a new row in `board_snapshots (board_id, version, blob, created_at)`.
- Loading a board fetches only the **latest** snapshot and applies it — the client never replays a long history of individual operations, which is how a 2,000-object board loads in well under 2 seconds (measured ~90ms server-side for the objects payload in this build; see `npm run seed:perf`).
- **Version history / restore** is implemented as a *new forward edit*, not a raw state overwrite: `restoreSnapshot()` decodes the chosen old snapshot into a throwaway doc, diffs it against the live doc's current objects (delete what's not in the snapshot, set every field back to the snapshot's value for what is), and applies that diff inside one `doc.transact(...)`. Because it's an ordinary transaction, the restore itself syncs live to every connected client and is undoable, rather than being a destructive, unrecoverable jump.
- **Offline/reconnect** needs no extra application code: the client persists local edits to `y-indexeddb` while offline, and `y-protocols/sync`'s state-vector exchange on reconnect (implemented by hand in `BoardProvider.ts` / `wsServer.ts`, mirroring `y-websocket`'s protocol) brings the client back in sync with whatever changed on the server while it was gone — merged, not overwritten.

## How an AI edit stays undoable for everyone

Yjs's `Y.UndoManager` only tracks **local, origin-less transactions** by default — a transaction that arrives from the network (origin = the sending connection) is invisible to a *different* client's local undo stack. That's exactly right for ordinary per-user undo (pressing Ctrl+Z only undoes edits *you* made), but it means a transaction the AI worker made on the server wouldn't be undoable by Ctrl+Z on a browser that didn't trigger the job.

So the three AI jobs (`src/ai/jobs.ts`) take a different, explicit approach instead of relying on the undo stack:

1. Each job records exactly what it created and changed in `ai_jobs.result` — the ids of every object it created, and (for clustering, which mutates existing stickies' `frameId`) the previous value of anything it overwrote.
2. `POST /api/boards/{id}/ai/jobs/{jobId}/undo` reverts that recorded diff as a **new, ordinary CRDT transaction**: delete the created objects, restore any overwritten fields.
3. Because that revert is a normal transaction broadcast like any other edit, it's visible to every connected client immediately, and it's available to **any** user with edit rights (owner/editor) — not only whoever happened to trigger the original job or whoever's local undo stack still has it. The undo itself is then still further undoable on the acting user's own machine, since from their browser's perspective it's just another local edit.

This was tested live end-to-end (`diagram` → object list shows the shapes → `undo` → object list is empty again) during development, not just written.

## Setup

Prerequisites: Node 20+, Docker (for Postgres, and MinIO if you self-host it), [Ollama](https://ollama.com) installed locally.

```bash
npm install                      # installs both apps/web and apps/server
docker compose up -d postgres    # Postgres on :5432 (docker-compose.yml also has a minio service —
                                  # see the MinIO note below before relying on it)
ollama pull gemma2:2b

cp apps/server/.env.example apps/server/.env
npm run migrate -w apps/server

npm run dev:server               # API + WS on :4000
npm run dev:web                  # Vite dev server on :5173 (proxies /api and /ws to :4000)
```

Set `ENABLE_EVAL_HOOKS=true` in `apps/server/.env` to expose `POST /api/eval/session` (off by default in a real deployment).

### A note on MinIO

MinIO's official Docker images/binaries now require an account/subscription to pull (a 2025 licensing change, confirmed while building this — `docker pull minio/minio` returns "pull access denied", and the direct binary download returns `410 Gone`). The export code (`src/lib/minio.ts`, `src/routes/exports.ts`) talks to any S3-compatible endpoint through the standard `minio` JS client, so it works unchanged against:
- a MinIO instance you have access to (self-built from source, or your own account), or
- real AWS S3 (just point `MINIO_ENDPOINT`/`MINIO_ACCESS_KEY`/`MINIO_SECRET_KEY` at it), or
- for local development only, a lightweight S3-compatible mock like [`s3rver`](https://www.npmjs.com/package/s3rver) — this is exactly how the export feature was verified end-to-end during development (real HTTP upload, real presigned URL, fetched the resulting SVG back and confirmed its content).

## Testing

```bash
npm run test:server -w apps/server   # automated suite (node:test) — requires the dev server running with
                                      # ENABLE_EVAL_HOOKS=true; hits it exactly like the grading harness does
npm run test:sync -w apps/server     # standalone script: 3 independent Yjs clients, concurrent edits
npm run seed:perf -w apps/server     # seeds a 2,000-object board, reports encode + load timing
```

`npm run test:server` (`src/tests/*.test.ts`) is a real integration suite against a running server, covering:
- the exact eval-hook contract (`POST /api/eval/session` shape; `GET/POST/PATCH /api/boards/{id}/objects` role enforcement — 403 for commenter/viewer writes, 401 with no token, a PATCH's effect visible on the next GET),
- concurrent-edit convergence across 3 independent WebSocket clients (owner, editor, viewer),
- a regression test for a real bug found and fixed during development: a client connecting *after* objects already exist via REST must still receive the board's full history over the socket (the original cause of every "board loads empty" symptom — the browser client wasn't sending its own initial `syncStep1`; fixed in `apps/web/src/yjs/BoardProvider.ts`),
- offline/reconnect: edits made on a client that's disconnected merge cleanly, in both directions, with edits made on the server while it was away — no data lost on either side.

Canvas UI and live multi-browser collaboration have also been manually verified (Playwright-driven: select/delete/undo/redo, text-edit mode, a full board reload showing previously-created objects) during development, on top of the automated suite above.

## Deployment

`apps/server/Dockerfile` builds the web app, builds the server, and produces one runtime image with Ollama installed (model pulled either at image build time or on first container start — see `entrypoint.sh`). The server serves the built frontend as static files when `apps/server/public` exists (copied from the web build in the Docker image), so the whole app is one deployable unit.

On Render/Railway: one Web Service from this Dockerfile (needs a plan with enough RAM to hold the Ollama model comfortably — the free tier is tight even for `gemma2:2b`), one managed Postgres instance, and env vars matching `.env.example`. The service needs a persistent process (not serverless functions), since it holds WebSocket connections and the in-memory `Y.Doc` cache.

## Scope notes

Built: M1 (auth/roles/share links), M2 (canvas: 5 object types, pan/zoom, select/move/resize, per-user undo/redo), M3 (CRDT sync, live cursors, verified multi-client convergence), M4 (snapshot compaction, version history + restore, perf-verified 2,000-object load), M5 (comments, @mentions, in-app notification badge), M6 (all 3 AI features, async with progress polling, undoable for everyone). G1 (PNG + SVG export via temporary MinIO storage, 3-hour cleanup sweep — PDF export and board templates were not built, in favor of spending the remaining time on correctness of the mandatory items). Not attempted: voice-to-sticky, AI design critique, multi-instance Redis scaling.
