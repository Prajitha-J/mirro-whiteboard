import * as Y from "yjs";
import { pool } from "../db/pool.js";
import { env } from "../env.js";

interface BoardDocEntry {
  doc: Y.Doc;
  version: number;
  updatesSinceSnapshot: number;
  snapshotTimer: NodeJS.Timeout;
}

// Keyed by the in-flight *promise*, not the resolved entry: getBoardDoc has an
// await inside it (loadLatestSnapshot), so if several callers (e.g. concurrent
// WebSocket connections to the same board) call it back-to-back before the
// first one resolves, caching only the resolved value would let each of them
// race past the `docs.get(boardId)` check and create its own separate Y.Doc.
// Storing the promise itself closes that gap: every caller after the first
// awaits the one in-flight creation instead of starting a duplicate.
const docs = new Map<string, Promise<BoardDocEntry>>();

async function loadLatestSnapshot(boardId: string): Promise<{ blob: Buffer | null; version: number }> {
  const { rows } = await pool.query<{ version: number; blob: Buffer }>(
    "select version, blob from board_snapshots where board_id = $1 order by version desc limit 1",
    [boardId]
  );
  if (rows.length === 0) return { blob: null, version: 0 };
  return { blob: rows[0].blob, version: rows[0].version };
}

async function persistSnapshot(boardId: string, doc: Y.Doc, version: number): Promise<void> {
  const blob = Buffer.from(Y.encodeStateAsUpdate(doc));
  await pool.query(
    "insert into board_snapshots (board_id, version, blob) values ($1, $2, $3)",
    [boardId, version, blob]
  );
}

async function createBoardDocEntry(boardId: string): Promise<BoardDocEntry> {
  const doc = new Y.Doc();
  const { blob, version } = await loadLatestSnapshot(boardId);
  if (blob) {
    Y.applyUpdate(doc, new Uint8Array(blob));
  }

  const entry: BoardDocEntry = {
    doc,
    version,
    updatesSinceSnapshot: 0,
    snapshotTimer: setInterval(() => {
      if (entry.updatesSinceSnapshot === 0) return;
      entry.version += 1;
      entry.updatesSinceSnapshot = 0;
      persistSnapshot(boardId, doc, entry.version).catch((err) => {
        console.error(`[snapshot] failed for board ${boardId}:`, err);
      });
    }, env.snapshotIntervalMs),
  };

  doc.on("update", () => {
    entry.updatesSinceSnapshot += 1;
  });

  return entry;
}

export async function getBoardDoc(boardId: string): Promise<Y.Doc> {
  let entryPromise = docs.get(boardId);
  if (!entryPromise) {
    entryPromise = createBoardDocEntry(boardId);
    docs.set(boardId, entryPromise);
  }
  const entry = await entryPromise;
  return entry.doc;
}

export function getObjectsMap(doc: Y.Doc): Y.Map<Y.Map<unknown>> {
  return doc.getMap("objects");
}

export function getCommentsArray(doc: Y.Doc): Y.Array<Record<string, unknown>> {
  return doc.getArray("comments");
}

export async function listSnapshots(boardId: string) {
  const { rows } = await pool.query(
    "select version, created_by, created_at from board_snapshots where board_id = $1 order by version desc",
    [boardId]
  );
  return rows;
}

/**
 * Restoring an older version is applied as a new forward-moving transaction
 * (diff current state to the snapshot's state, then set/delete accordingly)
 * rather than overwriting raw CRDT state, so the restore itself syncs live
 * to every connected client and remains undoable like any other edit.
 */
export async function restoreSnapshot(boardId: string, version: number, restoredBy: string): Promise<void> {
  const { rows } = await pool.query<{ blob: Buffer }>(
    "select blob from board_snapshots where board_id = $1 and version = $2",
    [boardId, version]
  );
  if (rows.length === 0) {
    throw new Error("Snapshot not found");
  }

  const snapshotDoc = new Y.Doc();
  Y.applyUpdate(snapshotDoc, new Uint8Array(rows[0].blob));
  const snapshotObjects = getObjectsMap(snapshotDoc);

  const doc = await getBoardDoc(boardId);
  const currentObjects = getObjectsMap(doc);

  doc.transact(() => {
    for (const key of Array.from(currentObjects.keys())) {
      if (!snapshotObjects.has(key)) {
        currentObjects.delete(key);
      }
    }
    for (const key of snapshotObjects.keys()) {
      const snapshotValue = snapshotObjects.get(key)!;
      const plain = snapshotValue.toJSON() as Record<string, unknown>;
      const existing = currentObjects.get(key);
      if (existing) {
        for (const [field, value] of Object.entries(plain)) {
          existing.set(field, value);
        }
      } else {
        const fresh = new Y.Map<unknown>();
        for (const [field, value] of Object.entries(plain)) {
          fresh.set(field, value);
        }
        currentObjects.set(key, fresh);
      }
    }
  }, `restore:${restoredBy}`);
}

export async function closeBoardDoc(boardId: string): Promise<void> {
  const entryPromise = docs.get(boardId);
  if (!entryPromise) return;
  const entry = await entryPromise;
  clearInterval(entry.snapshotTimer);
  docs.delete(boardId);
}
