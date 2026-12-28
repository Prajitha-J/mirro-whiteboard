# Architecture

## System diagram

```
┌─────────────┐      HTTPS (REST)       ┌──────────────────────────────┐
│             │ ───────────────────────▶│                              │
│   Browser   │                         │   Node / Express / TS        │
│ React+Konva │◀─── WebSocket (CRDT) ───│                              │
│   + Yjs     │                         │  ┌────────────────────────┐  │
└─────────────┘                         │  │ yjs/docManager.ts      │  │
                                         │  │  Map<boardId, Y.Doc>   │  │
                                         │  │  (single source of     │  │
                                         │  │   truth for a board)   │  │
                                         │  └──────────┬─────────────┘  │
                                         │             │ same doc       │
                                         │  ┌──────────▼─────────────┐  │
                                         │  │ routes/objects.ts      │  │
                                         │  │  REST reads/writes     │  │
                                         │  │  the doc directly      │  │
                                         │  └─────────────────────────┘  │
                                         │  ┌─────────────────────────┐  │
                                         │  │ ai/jobs.ts              │ │
                                         │  │  background job runner  │ │
                                         │  └──────────┬───────────────┘ │
                                         └─────────────┼─────────────────┘
                                                        │ HTTP (local only)
                                                 ┌──────▼──────┐
                                                 │   Ollama     │
                                                 │ (local model)│
                                                 └──────────────┘
         ┌──────────────┐                       ┌──────────────┐
         │  PostgreSQL  │◀── auth, roles,        │    MinIO     │◀── export
         │              │    snapshots,          │ (S3-compat)  │    files
         │              │    ai_jobs rows         │  3h TTL      │    only
         └──────────────┘                       └──────────────┘
```

Everything is **one Node process** (API + WebSocket sync server + AI job runner), serving the built React app as static files. This is a deliberate scope decision — see Trade-offs below.

## Data model

**In memory, per board** (`Y.Doc`, held in `docManager.ts`):
- `Y.Map "objects"` — objectId → `Y.Map` of fields (`type`, `x`, `y`, `w`, `h`, `text`, `rotation`, `color`, `frameId`, `connectorFrom`, `connectorTo`, `zIndex`)
- `Y.Array "comments"` — `{id, objectId, authorId, text, mentions[], createdAt, resolved}`
- Awareness state — cursor position, user color/name, current selection (not persisted; ephemeral per connection)

**Postgres** (durable, relational):
- `users`, `workspaces`, `workspace_members(role)`, `boards`, `board_members(role)`, `share_links(token, role, board_id)`
- `board_snapshots(board_id, version, blob, created_by, created_at)` — compacted Yjs binary state, see README's "How snapshots are stored"
- `ai_jobs(id, board_id, type, status, progress, result, error, created_at, updated_at)`
- `exports(id, board_id, format, minio_key, created_by, created_at)` — optional audit row; the file itself lives only in MinIO and expires in 3h regardless

The **in-memory `Y.Doc` is the single source of truth for a board's live content** — Postgres only ever stores compacted *snapshots* of it, never a separately-maintained copy that could drift. Every REST write and every WebSocket edit goes through the same `getBoardDoc(boardId)` call.

## Request flow: a REST object write

```
PATCH /api/boards/:id/objects/:objId
  → auth middleware decodes JWT → {userId, boardId, role}
  → role middleware: 403 if role is viewer/commenter
  → getBoardDoc(boardId)            (same doc the WS server broadcasts from)
  → doc.transact(() => map.set(field, value), origin=userId)
  → Yjs's own observer fires → WS server broadcasts the update to
    every other connected client on that board
  → 200 {ok: true}
```

No separate "apply to DB, then separately notify clients" step exists — the transact call *is* both the write and the trigger for the broadcast.

## Trade-offs (and why)

| Decision | Alternative considered | Why this way |
|---|---|---|
| **Monolith** (one Node service: API + WS + AI worker) | Brief suggests separate services | 1–2 day solo timeline. A monolith has zero cross-service serialization bugs to debug and one Dockerfile to deploy. Internal module boundaries (`routes/`, `yjs/`, `ai/`, `db/`) keep the split possible later without a rewrite. |
| **In-memory job map + `ai_jobs` table**, not Redis/BullMQ | A real job queue | At this scale (one process, no horizontal scaling) a queue adds an operational dependency for no behavioral benefit — the DB row already gives durability (a job survives a process restart in `queued`/`running` state, though it isn't auto-resumed; next version would add that). |
| **Hand-rolled WS sync protocol** (`lib0`/`y-protocols` primitives directly) over `y-websocket` | Pull in `y-websocket` as-is | `y-websocket`'s server assumes one process owns all rooms with no REST bridge into the same doc. Writing the sync/awareness handshake directly made it straightforward to share one doc between the REST handlers and the socket server — the hard requirement from the brief. |
| **`gemma2:2b` as the shipped model**, not a larger one | `qwen2.5:7b-instruct` (noticeably more accurate — see README's hardening section) | The live deployment must run on a modest box and stay up continuously until Jan 31. `gemma2:2b` is the model that plausibly fits in a $25/mo Render instance's RAM with acceptable latency; `qwen2.5:7b-instruct` is a drop-in swap (`OLLAMA_MODEL` env var) for anyone running this locally with more RAM to spare. |
| **Snapshot-on-interval**, not append-only full op-log replay | Replay every Yjs update since board creation on load | A 2,000-object board must load in <2s. Loading only the latest compacted snapshot (`Y.encodeStateAsUpdate`) is O(current state), not O(history length). |
| **MinIO only for exports, never for board state** | Store Yjs snapshots in object storage too | Export files are disposable (3h TTL) and large/binary — a natural fit for object storage. Board state needs transactional, relational guarantees (roles, membership, versioning) that Postgres gives directly. |

## Required endpoints (exact contracts)

- `POST /api/eval/session` → `201 {board_id, owner_token, editor_token, commenter_token, viewer_token}`, gated by `ENABLE_EVAL_HOOKS=true`. Creates one workspace, one board, and four JWTs scoped to that board at each role.
- `GET /api/boards/:id/objects` → `200 {objects: [...]}` for any of the four roles; `401` with no/invalid token.
- `POST /api/boards/:id/objects` → `201 {id}` for owner/editor; `403` for commenter/viewer.
- `PATCH /api/boards/:id/objects/:objId` → `200 {ok: true}` for owner/editor; `403` for commenter/viewer. The change is visible on the very next `GET` to any role (same in-memory doc, no caching layer to go stale).

All four are covered by `apps/server/src/tests/evalSession.test.ts`.
