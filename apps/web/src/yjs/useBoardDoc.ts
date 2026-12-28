import { useEffect, useRef, useState } from "react";
import * as Y from "yjs";
import { IndexeddbPersistence } from "y-indexeddb";
import { api, ApiError } from "../lib/api";
import { BoardProvider, type ConnectionStatus } from "./BoardProvider";

export interface BoardDoc {
  doc: Y.Doc;
  provider: BoardProvider | null;
  undoManager: Y.UndoManager | null;
  status: ConnectionStatus;
  ready: boolean;
  error: string | null;
}

export function useBoardDoc(boardId: string): BoardDoc {
  const [status, setStatus] = useState<ConnectionStatus>("connecting");
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const docRef = useRef<Y.Doc>(new Y.Doc());
  const providerRef = useRef<BoardProvider | null>(null);
  const undoManagerRef = useRef<Y.UndoManager | null>(null);

  useEffect(() => {
    let cancelled = false;
    const doc = new Y.Doc();
    docRef.current = doc;
    setReady(false);
    setError(null);
    setStatus("connecting");

    const persistence = new IndexeddbPersistence(`mirro-board-${boardId}`, doc);
    const objects = doc.getMap("objects");
    const comments = doc.getArray("comments");
    // Default trackedOrigins (local, origin-less transactions only) means each
    // browser's undo/redo stack only contains edits made in that browser, so
    // undo/redo is naturally scoped per user without extra bookkeeping.
    const undoManager = new Y.UndoManager([objects, comments]);
    undoManagerRef.current = undoManager;

    api<{ token: string }>(`/boards/${boardId}/ws-token`)
      .then((res) => {
        if (cancelled) return;
        const provider = new BoardProvider(doc, res.token, boardId);
        provider.onStatus(setStatus);
        providerRef.current = provider;
        setReady(true);
      })
      .catch((err) => {
        if (cancelled) return;
        setStatus("disconnected");
        setError(err instanceof ApiError ? err.message : "Failed to connect to board.");
      });

    return () => {
      cancelled = true;
      providerRef.current?.destroy();
      providerRef.current = null;
      persistence.destroy();
      undoManager.destroy();
      doc.destroy();
    };
  }, [boardId]);

  return { doc: docRef.current, provider: providerRef.current, undoManager: undoManagerRef.current, status, ready, error };
}
