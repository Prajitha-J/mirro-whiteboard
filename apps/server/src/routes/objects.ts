import { randomUUID } from "node:crypto";
import { Router } from "express";
import * as Y from "yjs";
import { requireAuth, requireBoardRole } from "../auth/middleware.js";
import { getBoardDoc, getObjectsMap } from "../yjs/docManager.js";
import { asyncHandler } from "../lib/asyncHandler.js";

export const objectsRouter = Router();

objectsRouter.use(requireAuth);

const VALID_TYPES = ["sticky", "rect", "ellipse", "text", "connector", "frame"];

interface ObjectBody {
  type?: string;
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  text?: string;
  rotation?: number;
  color?: string;
  frameId?: string | null;
  connectorFrom?: string | null;
  connectorTo?: string | null;
}

function yMapToObject(id: string, map: Y.Map<unknown>) {
  return { id, ...(map.toJSON() as Record<string, unknown>) };
}

objectsRouter.get(
  "/boards/:boardId/objects",
  requireBoardRole(["owner", "editor", "commenter", "viewer"]),
  asyncHandler(async (req, res) => {
    const doc = await getBoardDoc(req.params.boardId);
    const objects = getObjectsMap(doc);
    const result = Array.from(objects.entries()).map(([id, map]) => yMapToObject(id, map));
    res.json({ objects: result });
  })
);

objectsRouter.post(
  "/boards/:boardId/objects",
  requireBoardRole(["owner", "editor"]),
  asyncHandler(async (req, res) => {
    const body = req.body as ObjectBody;
    if (!body.type || !VALID_TYPES.includes(body.type)) {
      res.status(400).json({ error: `type must be one of ${VALID_TYPES.join(", ")}` });
      return;
    }
    const doc = await getBoardDoc(req.params.boardId);
    const objects = getObjectsMap(doc);
    const id = randomUUID();

    doc.transact(() => {
      const map = new Y.Map<unknown>();
      map.set("type", body.type);
      map.set("x", body.x ?? 0);
      map.set("y", body.y ?? 0);
      map.set("w", body.w ?? 100);
      map.set("h", body.h ?? 100);
      map.set("text", body.text ?? "");
      map.set("rotation", body.rotation ?? 0);
      map.set("color", body.color ?? "#ffe28a");
      map.set("frameId", body.frameId ?? null);
      map.set("connectorFrom", body.connectorFrom ?? null);
      map.set("connectorTo", body.connectorTo ?? null);
      objects.set(id, map);
    }, `api:${req.user!.sub}`);

    res.status(201).json({ id });
  })
);

objectsRouter.patch(
  "/boards/:boardId/objects/:objectId",
  requireBoardRole(["owner", "editor"]),
  asyncHandler(async (req, res) => {
    const body = req.body as ObjectBody;
    const doc = await getBoardDoc(req.params.boardId);
    const objects = getObjectsMap(doc);
    const existing = objects.get(req.params.objectId);
    if (!existing) {
      res.status(404).json({ error: "Object not found" });
      return;
    }

    doc.transact(() => {
      for (const [key, value] of Object.entries(body)) {
        existing.set(key, value);
      }
    }, `api:${req.user!.sub}`);

    res.json(yMapToObject(req.params.objectId, existing));
  })
);

objectsRouter.delete(
  "/boards/:boardId/objects/:objectId",
  requireBoardRole(["owner", "editor"]),
  asyncHandler(async (req, res) => {
    const doc = await getBoardDoc(req.params.boardId);
    const objects = getObjectsMap(doc);
    if (!objects.has(req.params.objectId)) {
      res.status(404).json({ error: "Object not found" });
      return;
    }
    doc.transact(() => {
      objects.delete(req.params.objectId);
    }, `api:${req.user!.sub}`);
    res.status(204).send();
  })
);
