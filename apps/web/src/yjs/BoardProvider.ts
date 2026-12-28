import * as encoding from "lib0/encoding.js";
import * as decoding from "lib0/decoding.js";
import * as syncProtocol from "y-protocols/sync.js";
import * as awarenessProtocol from "y-protocols/awareness.js";
import * as Y from "yjs";

const MESSAGE_SYNC = 0;
const MESSAGE_AWARENESS = 1;

export type ConnectionStatus = "connecting" | "connected" | "disconnected";

export class BoardProvider {
  readonly doc: Y.Doc;
  readonly awareness: awarenessProtocol.Awareness;
  status: ConnectionStatus = "connecting";

  private ws: WebSocket | null = null;
  private shouldReconnect = true;
  private reconnectDelay = 1000;
  private onStatusChange: ((status: ConnectionStatus) => void) | null = null;
  private wsToken: string;
  private boardId: string;

  constructor(doc: Y.Doc, wsToken: string, boardId: string) {
    this.doc = doc;
    this.wsToken = wsToken;
    this.boardId = boardId;
    this.awareness = new awarenessProtocol.Awareness(doc);
    this.doc.on("update", this.handleLocalUpdate);
    this.awareness.on("update", this.handleAwarenessChange);
    this.connect();
  }

  onStatus(cb: (status: ConnectionStatus) => void): void {
    this.onStatusChange = cb;
  }

  private setStatus(status: ConnectionStatus) {
    this.status = status;
    this.onStatusChange?.(status);
  }

  private connect() {
    const protocol = location.protocol === "https:" ? "wss:" : "ws:";
    const url = `${protocol}//${location.host}/ws/boards/${this.boardId}?token=${encodeURIComponent(this.wsToken)}`;
    const ws = new WebSocket(url);
    ws.binaryType = "arraybuffer";
    this.ws = ws;
    this.setStatus("connecting");

    ws.onopen = () => {
      this.reconnectDelay = 1000;
      this.setStatus("connected");
      // Request the server's full state: without this, a fresh client only
      // ever receives *future* live updates and never the board's existing
      // history, because the server's own syncStep1 only asks the client
      // what it has, never the other way around.
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, MESSAGE_SYNC);
      syncProtocol.writeSyncStep1(encoder, this.doc);
      this.send(encoding.toUint8Array(encoder));
    };

    ws.onmessage = (event) => {
      const decoder = decoding.createDecoder(new Uint8Array(event.data as ArrayBuffer));
      const messageType = decoding.readVarUint(decoder);

      if (messageType === MESSAGE_SYNC) {
        const encoder = encoding.createEncoder();
        encoding.writeVarUint(encoder, MESSAGE_SYNC);
        syncProtocol.readSyncMessage(decoder, encoder, this.doc, this);
        if (encoding.length(encoder) > 1) this.send(encoding.toUint8Array(encoder));
        return;
      }
      if (messageType === MESSAGE_AWARENESS) {
        awarenessProtocol.applyAwarenessUpdate(this.awareness, decoding.readVarUint8Array(decoder), this);
      }
    };

    ws.onclose = () => {
      this.setStatus("disconnected");
      awarenessProtocol.removeAwarenessStates(this.awareness, Array.from(this.awareness.getStates().keys()), null);
      if (this.shouldReconnect) {
        setTimeout(() => this.connect(), this.reconnectDelay);
        this.reconnectDelay = Math.min(this.reconnectDelay * 1.5, 15000);
      }
    };

    ws.onerror = () => ws.close();
  }

  private send(buf: Uint8Array) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer);
  }

  private handleLocalUpdate = (update: Uint8Array, origin: unknown) => {
    if (origin === this) return;
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, MESSAGE_SYNC);
    syncProtocol.writeUpdate(encoder, update);
    this.send(encoding.toUint8Array(encoder));
  };

  private handleAwarenessChange = (
    changes: { added: number[]; updated: number[]; removed: number[] },
    origin: unknown
  ) => {
    if (origin === this) return;
    const changedIds = changes.added.concat(changes.updated, changes.removed);
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, MESSAGE_AWARENESS);
    encoding.writeVarUint8Array(encoder, awarenessProtocol.encodeAwarenessUpdate(this.awareness, changedIds));
    this.send(encoding.toUint8Array(encoder));
  };

  destroy(): void {
    this.shouldReconnect = false;
    this.doc.off("update", this.handleLocalUpdate);
    this.awareness.off("update", this.handleAwarenessChange);
    this.ws?.close();
  }
}
