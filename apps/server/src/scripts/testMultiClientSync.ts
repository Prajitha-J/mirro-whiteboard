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
  commenter_token: string;
  viewer_token: string;
}

function connectClient(boardId: string, token: string, doc: Y.Doc): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const wsUrl = SERVER.replace(/^http/, "ws") + `/ws/boards/${boardId}?token=${encodeURIComponent(token)}`;
    const ws = new WebSocket(wsUrl);
    ws.binaryType = "arraybuffer";

    ws.on("open", () => resolve(ws));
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

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  const sessionRes = await fetch(`${SERVER}/api/eval/session`, { method: "POST" });
  if (!sessionRes.ok) throw new Error(`eval session failed: ${sessionRes.status}`);
  const session = (await sessionRes.json()) as EvalSession;
  console.log(`Board: ${session.board_id}`);

  const docA = new Y.Doc();
  const docB = new Y.Doc();
  const docC = new Y.Doc();

  const [wsA, wsB, wsC] = await Promise.all([
    connectClient(session.board_id, session.owner_token, docA),
    connectClient(session.board_id, session.editor_token, docB),
    connectClient(session.board_id, session.viewer_token, docC),
  ]);
  console.log("All 3 clients connected.");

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
  const idsOnC = Array.from(objectsC.keys()).sort();
  const idsOnA = Array.from(objectsA.keys()).sort();
  const idsOnB = Array.from(objectsB.keys()).sort();

  const expected = ["obj-a", "obj-b"];
  const ok =
    JSON.stringify(idsOnC) === JSON.stringify(expected) &&
    JSON.stringify(idsOnA) === JSON.stringify(expected) &&
    JSON.stringify(idsOnB) === JSON.stringify(expected);

  console.log("Objects seen by A:", idsOnA);
  console.log("Objects seen by B:", idsOnB);
  console.log("Objects seen by C (viewer, read-only):", idsOnC);

  wsA.close();
  wsB.close();
  wsC.close();

  if (!ok) {
    console.error("FAIL: concurrent edits from A and B did not converge for all clients.");
    process.exit(1);
  }
  console.log("PASS: concurrent edits from 2 independent clients converged on a 3rd (viewer) client.");
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
