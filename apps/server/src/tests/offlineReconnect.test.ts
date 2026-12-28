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
}

async function createSession(): Promise<EvalSession> {
  const res = await fetch(`${SERVER}/api/eval/session`, { method: "POST" });
  assert.equal(res.status, 201);
  return (await res.json()) as EvalSession;
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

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

test("edits made while a client is disconnected ('offline') merge cleanly with server-side changes on reconnect — no data lost on either side", async () => {
  const session = await createSession();

  // Client A connects, syncs, then "goes offline" (socket closed).
  const docA = new Y.Doc();
  const wsA1 = await connectClient(session.board_id, session.owner_token, docA);
  await wait(300);
  wsA1.close();
  await wait(100);

  // While A is offline: A makes a local edit (this is what y-indexeddb would
  // have buffered in a real browser), and someone else edits the server's
  // copy of the board via REST.
  const objectsA = docA.getMap<Y.Map<unknown>>("objects");
  docA.transact(() => {
    const map = new Y.Map<unknown>();
    map.set("type", "sticky");
    map.set("text", "made-while-offline");
    objectsA.set("offline-obj", map);
  });

  const serverSideRes = await fetch(`${SERVER}/api/boards/${session.board_id}/objects`, {
    method: "POST",
    headers: { Authorization: `Bearer ${session.editor_token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ type: "sticky", x: 0, y: 0, w: 100, h: 100, text: "made-on-server-while-A-was-offline" }),
  });
  assert.equal(serverSideRes.status, 201);

  // A reconnects with the SAME Y.Doc (as a real browser reopening the same
  // IndexedDB-backed doc would) — the state-vector exchange should bring
  // both sides up to date without either edit being lost.
  const wsA2 = await connectClient(session.board_id, session.owner_token, docA);
  await wait(500);

  const textsOnA = Array.from(objectsA.values()).map((m) => m.get("text")).sort();
  assert.deepEqual(
    textsOnA,
    ["made-on-server-while-A-was-offline", "made-while-offline"],
    "reconnected client must see both its own offline edit and what changed on the server while it was away"
  );

  const getRes = await fetch(`${SERVER}/api/boards/${session.board_id}/objects`, {
    headers: { Authorization: `Bearer ${session.owner_token}` },
  });
  const { objects } = (await getRes.json()) as { objects: { text: string }[] };
  const textsOnServer = objects.map((o) => o.text).sort();
  assert.deepEqual(
    textsOnServer,
    ["made-on-server-while-A-was-offline", "made-while-offline"],
    "the offline edit must also have been pushed back up to the server, not just held locally"
  );

  wsA2.close();
});
