import { test } from "node:test";
import assert from "node:assert/strict";
import * as encoding from "lib0/encoding.js";
import * as decoding from "lib0/decoding.js";
import * as syncProtocol from "y-protocols/sync.js";
import * as Y from "yjs";
import WebSocket from "ws";

const MESSAGE_SYNC = 0;
const SERVER = process.env.MIRRO_SERVER ?? "http://localhost:4000";

interface EvalSession {
  board_id: string;
  owner_token: string;
  editor_token: string;
  viewer_token: string;
}

async function createSession(): Promise<EvalSession> {
  const res = await fetch(`${SERVER}/api/eval/session`, { method: "POST" });
  assert.equal(res.status, 201);
  return (await res.json()) as EvalSession;
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * A faithful client: sends its own syncStep1 on open (what a fresh browser
 * tab must do to pull a board's existing history), not just reacting to the
 * server's. Missing this was a real bug — see BoardProvider.ts's onopen —
 * where a fresh page load only ever saw *future* edits, never the board's
 * existing objects.
 */
function connectClient(boardId: string, token: string, doc: Y.Doc): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const wsUrl = SERVER.replace(/^http/, "ws") + `/ws/boards/${boardId}?token=${encodeURIComponent(token)}`;
    const ws = new WebSocket(wsUrl);
    ws.binaryType = "arraybuffer";

    ws.on("open", () => {
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, MESSAGE_SYNC);
      syncProtocol.writeSyncStep1(encoder, doc);
      ws.send(encoding.toUint8Array(encoder));
      resolve(ws);
    });
    ws.on("error", reject);

    ws.on("message", (data: ArrayBuffer) => {
      const decoder = decoding.createDecoder(new Uint8Array(data as ArrayBuffer));
      const messageType = decoding.readVarUint(decoder);
      if (messageType === MESSAGE_SYNC) {
        const encoder = encoding.createEncoder();
        encoding.writeVarUint(encoder, MESSAGE_SYNC);
        syncProtocol.readSyncMessage(decoder, encoder, doc, ws);
        if (encoding.length(encoder) > 1) ws.send(encoding.toUint8Array(encoder));
      }
    });

    doc.on("update", (update: Uint8Array, origin: unknown) => {
      if (origin === ws) return;
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, MESSAGE_SYNC);
      syncProtocol.writeUpdate(encoder, update);
      ws.send(encoding.toUint8Array(encoder));
    });
  });
}

test("concurrent edits from 2 clients converge on a 3rd (viewer) client", async () => {
  const session = await createSession();

  const docA = new Y.Doc();
  const docB = new Y.Doc();
  const docC = new Y.Doc();

  const [wsA, wsB, wsC] = await Promise.all([
    connectClient(session.board_id, session.owner_token, docA),
    connectClient(session.board_id, session.editor_token, docB),
    connectClient(session.board_id, session.viewer_token, docC),
  ]);

  await wait(300);

  const objectsA = docA.getMap<Y.Map<unknown>>("objects");
  const objectsB = docB.getMap<Y.Map<unknown>>("objects");

  docA.transact(() => {
    const map = new Y.Map<unknown>();
    map.set("type", "sticky");
    map.set("text", "from-A");
    objectsA.set("obj-a", map);
  });

  docB.transact(() => {
    const map = new Y.Map<unknown>();
    map.set("type", "sticky");
    map.set("text", "from-B");
    objectsB.set("obj-b", map);
  });

  await wait(500);

  const objectsC = docC.getMap<Y.Map<unknown>>("objects");
  assert.deepEqual(Array.from(objectsC.keys()).sort(), ["obj-a", "obj-b"]);
  assert.deepEqual(Array.from(objectsA.keys()).sort(), ["obj-a", "obj-b"]);
  assert.deepEqual(Array.from(objectsB.keys()).sort(), ["obj-a", "obj-b"]);

  wsA.close();
  wsB.close();
  wsC.close();
});

test("a client connecting AFTER objects already exist receives the board's full existing history (regression test for the empty-canvas-on-load bug)", async () => {
  const session = await createSession();

  // Create objects via REST first — nobody is connected over WS yet.
  for (const text of ["pre-existing-1", "pre-existing-2", "pre-existing-3"]) {
    const res = await fetch(`${SERVER}/api/boards/${session.board_id}/objects`, {
      method: "POST",
      headers: { Authorization: `Bearer ${session.owner_token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ type: "sticky", x: 0, y: 0, w: 100, h: 100, text }),
    });
    assert.equal(res.status, 201);
  }

  // Now a fresh client connects, as a freshly-loaded browser tab would.
  const lateDoc = new Y.Doc();
  const ws = await connectClient(session.board_id, session.viewer_token, lateDoc);
  await wait(500);

  const objects = lateDoc.getMap<Y.Map<unknown>>("objects");
  const texts = Array.from(objects.values()).map((m) => m.get("text")).sort();
  assert.deepEqual(
    texts,
    ["pre-existing-1", "pre-existing-2", "pre-existing-3"],
    "a client that connects after objects were created via REST must still receive them over the socket"
  );

  ws.close();
});
