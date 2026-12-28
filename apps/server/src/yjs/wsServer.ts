import type { IncomingMessage, Server as HttpServer } from "node:http";
import { WebSocketServer, WebSocket } from "ws";
import * as encoding from "lib0/encoding.js";
import * as decoding from "lib0/decoding.js";
import * as syncProtocol from "y-protocols/sync.js";
import * as awarenessProtocol from "y-protocols/awareness.js";
import * as Y from "yjs";
import { getBoardDoc } from "./docManager.js";
import { verifyToken } from "../auth/jwt.js";

const MESSAGE_SYNC = 0;
const MESSAGE_AWARENESS = 1;

const awarenessByBoard = new Map<string, awarenessProtocol.Awareness>();

function getAwareness(boardId: string, doc: Y.Doc): awarenessProtocol.Awareness {
  let awareness = awarenessByBoard.get(boardId);
  if (!awareness) {
    awareness = new awarenessProtocol.Awareness(doc);
    awarenessByBoard.set(boardId, awareness);
  }
  return awareness;
}

interface ConnectionContext {
  boardId: string;
  userId: string;
  role: string;
}

export function createWsServer(server: HttpServer): WebSocketServer {
  const wss = new WebSocketServer({ noServer: true });

  server.on("upgrade", (req, socket, head) => {
    const url = new URL(req.url ?? "", "http://internal");
    const match = url.pathname.match(/^\/ws\/boards\/([^/]+)$/);
    const token = url.searchParams.get("token");
    const auth = token ? verifyToken(token) : null;

    if (!match || !auth || auth.boardId !== match[1] || !auth.role) {
      socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
      socket.destroy();
      return;
    }

    const ctx: ConnectionContext = { boardId: match[1], userId: auth.sub, role: auth.role };
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit("connection", ws, req, ctx);
    });
  });

  wss.on("connection", async (ws: WebSocket, _req: IncomingMessage, ctx: ConnectionContext) => {
    const doc = await getBoardDoc(ctx.boardId);
    const awareness = getAwareness(ctx.boardId, doc);
    const controlledClientIds = new Set<number>();

    const send = (buf: Uint8Array) => {
      if (ws.readyState === WebSocket.OPEN) ws.send(buf);
    };

    {
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, MESSAGE_SYNC);
      syncProtocol.writeSyncStep1(encoder, doc);
      send(encoding.toUint8Array(encoder));
    }

    const existingStates = awareness.getStates();
    if (existingStates.size > 0) {
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, MESSAGE_AWARENESS);
      encoding.writeVarUint8Array(
        encoder,
        awarenessProtocol.encodeAwarenessUpdate(awareness, Array.from(existingStates.keys()))
      );
      send(encoding.toUint8Array(encoder));
    }

    const onDocUpdate = (update: Uint8Array, origin: unknown) => {
      if (origin === ws) return;
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, MESSAGE_SYNC);
      syncProtocol.writeUpdate(encoder, update);
      send(encoding.toUint8Array(encoder));
    };
    doc.on("update", onDocUpdate);

    const onAwarenessUpdate = (
      changes: { added: number[]; updated: number[]; removed: number[] },
      origin: unknown
    ) => {
      if (origin === ws) {
        changes.added.forEach((id) => controlledClientIds.add(id));
        changes.updated.forEach((id) => controlledClientIds.add(id));
        changes.removed.forEach((id) => controlledClientIds.delete(id));
        return;
      }
      const changedIds = changes.added.concat(changes.updated, changes.removed);
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, MESSAGE_AWARENESS);
      encoding.writeVarUint8Array(encoder, awarenessProtocol.encodeAwarenessUpdate(awareness, changedIds));
      send(encoding.toUint8Array(encoder));
    };
    awareness.on("update", onAwarenessUpdate);

    ws.on("message", (data: Buffer) => {
      const decoder = decoding.createDecoder(new Uint8Array(data));
      const messageType = decoding.readVarUint(decoder);

      if (messageType === MESSAGE_SYNC) {
        const encoder = encoding.createEncoder();
        encoding.writeVarUint(encoder, MESSAGE_SYNC);
        syncProtocol.readSyncMessage(decoder, encoder, doc, ws);
        if (encoding.length(encoder) > 1) send(encoding.toUint8Array(encoder));
        return;
      }

      if (messageType === MESSAGE_AWARENESS) {
        awarenessProtocol.applyAwarenessUpdate(awareness, decoding.readVarUint8Array(decoder), ws);
      }
    });

    ws.on("close", () => {
      doc.off("update", onDocUpdate);
      awareness.off("update", onAwarenessUpdate);
      if (controlledClientIds.size > 0) {
        awarenessProtocol.removeAwarenessStates(awareness, Array.from(controlledClientIds), null);
      }
    });
  });

  return wss;
}
