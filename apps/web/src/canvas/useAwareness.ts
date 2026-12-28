import { useEffect, useState } from "react";
import type { Awareness } from "y-protocols/awareness.js";
import type { Cursor } from "./types";

export function useAwareness(awareness: Awareness | null): Cursor[] {
  const [cursors, setCursors] = useState<Cursor[]>([]);

  useEffect(() => {
    if (!awareness) return;
    const sync = () => {
      const next: Cursor[] = [];
      awareness.getStates().forEach((state, clientId) => {
        if (clientId === awareness.clientID) return;
        const cursor = state.cursor as { x: number; y: number } | undefined;
        if (!cursor) return;
        next.push({
          clientId,
          userId: state.user?.id ?? String(clientId),
          name: state.user?.name ?? "Guest",
          color: state.user?.color ?? "#999999",
          x: cursor.x,
          y: cursor.y,
          selectedIds: state.selectedIds ?? [],
        });
      });
      setCursors(next);
    };
    sync();
    awareness.on("change", sync);
    return () => awareness.off("change", sync);
  }, [awareness]);

  return cursors;
}
