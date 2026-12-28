import { useEffect, useState, useCallback } from "react";
import * as Y from "yjs";
import { randomId } from "../lib/randomId";
import type { BoardObject, ObjectType } from "./types";

function toPlain(id: string, map: Y.Map<unknown>): BoardObject {
  return { id, ...(map.toJSON() as Omit<BoardObject, "id">) };
}

export function useObjects(doc: Y.Doc) {
  const objects = doc.getMap<Y.Map<unknown>>("objects");
  const [snapshot, setSnapshot] = useState<Map<string, BoardObject>>(() => {
    const map = new Map<string, BoardObject>();
    objects.forEach((value, key) => map.set(key, toPlain(key, value)));
    return map;
  });

  useEffect(() => {
    const sync = () => {
      const map = new Map<string, BoardObject>();
      objects.forEach((value, key) => map.set(key, toPlain(key, value)));
      setSnapshot(map);
    };
    sync();
    objects.observeDeep(sync);
    return () => objects.unobserveDeep(sync);
  }, [objects]);

  const createObject = useCallback(
    (partial: Partial<BoardObject> & { type: ObjectType }) => {
      const id = randomId();
      doc.transact(() => {
        const map = new Y.Map<unknown>();
        map.set("type", partial.type);
        map.set("x", partial.x ?? 0);
        map.set("y", partial.y ?? 0);
        map.set("w", partial.w ?? 160);
        map.set("h", partial.h ?? 100);
        map.set("text", partial.text ?? "");
        map.set("rotation", partial.rotation ?? 0);
        map.set("color", partial.color ?? "#ffffff");
        map.set("frameId", partial.frameId ?? null);
        map.set("connectorFrom", partial.connectorFrom ?? null);
        map.set("connectorTo", partial.connectorTo ?? null);
        objects.set(id, map);
      });
      return id;
    },
    [doc, objects]
  );

  const updateObject = useCallback(
    (id: string, patch: Partial<BoardObject>) => {
      const map = objects.get(id);
      if (!map) return;
      doc.transact(() => {
        for (const [key, value] of Object.entries(patch)) {
          if (key === "id") continue;
          map.set(key, value);
        }
      });
    },
    [doc, objects]
  );

  const deleteObjects = useCallback(
    (ids: string[]) => {
      doc.transact(() => {
        for (const id of ids) objects.delete(id);
      });
    },
    [doc, objects]
  );

  return { objects: snapshot, createObject, updateObject, deleteObjects };
}
