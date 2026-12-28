import { randomUUID } from "node:crypto";
import * as Y from "yjs";
import { pool } from "../db/pool.js";
import { getBoardDoc, getObjectsMap } from "../yjs/docManager.js";
import { generateJson } from "./ollama.js";

export type AiJobType = "cluster" | "diagram" | "summary";
export type AiJobStatus = "queued" | "running" | "done" | "error" | "undone";

export interface AiJobResult {
  createdObjectIds: string[];
  /** For 'cluster': objectId -> its frameId before the job ran, so undo can restore it. */
  previousFrameIds?: Record<string, string | null>;
}

async function updateJob(jobId: string, patch: { status?: AiJobStatus; progress?: number; result?: AiJobResult; error?: string }) {
  await pool.query(
    `update ai_jobs set
       status = coalesce($2, status),
       progress = coalesce($3, progress),
       result = coalesce($4, result),
       error = coalesce($5, error),
       updated_at = now()
     where id = $1`,
    [jobId, patch.status ?? null, patch.progress ?? null, patch.result ? JSON.stringify(patch.result) : null, patch.error ?? null]
  );
}

function boundingBox(objects: { x: number; y: number; w: number; h: number }[]) {
  const minX = Math.min(...objects.map((o) => o.x));
  const minY = Math.min(...objects.map((o) => o.y));
  const maxX = Math.max(...objects.map((o) => o.x + o.w));
  const maxY = Math.max(...objects.map((o) => o.y + o.h));
  return { x: minX - 24, y: minY - 40, w: maxX - minX + 48, h: maxY - minY + 64 };
}

function createPlainObject(objects: Y.Map<Y.Map<unknown>>, fields: Record<string, unknown>): string {
  const id = randomUUID();
  const map = new Y.Map<unknown>();
  const defaults = {
    x: 0,
    y: 0,
    w: 160,
    h: 100,
    text: "",
    rotation: 0,
    color: "#d6e4ff",
    frameId: null,
    connectorFrom: null,
    connectorTo: null,
  };
  for (const [key, value] of Object.entries({ ...defaults, ...fields })) {
    map.set(key, value);
  }
  objects.set(id, map);
  return id;
}

interface DiagramResponse {
  shapes: { type: "rect" | "ellipse" | "sticky"; label: string; x: number; y: number; w?: number; h?: number }[];
  connectors: { from: number; to: number }[];
}

function isDiagramResponse(value: unknown): value is DiagramResponse {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    Array.isArray(v.shapes) &&
    v.shapes.every(
      (s) => s && typeof s === "object" && typeof (s as DiagramResponse["shapes"][number]).label === "string"
    ) &&
    Array.isArray(v.connectors)
  );
}

interface SummaryResponse {
  summary: string;
  actionItems: string[];
}

function isSummaryResponse(value: unknown): value is SummaryResponse {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return typeof v.summary === "string" && Array.isArray(v.actionItems);
}

interface ClusterResponse {
  clusters: { label: string; objectIndexes: number[] }[];
}

function isClusterResponse(value: unknown): value is ClusterResponse {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    Array.isArray(v.clusters) &&
    v.clusters.every(
      (c) =>
        c &&
        typeof c === "object" &&
        typeof (c as ClusterResponse["clusters"][number]).label === "string" &&
        Array.isArray((c as ClusterResponse["clusters"][number]).objectIndexes)
    )
  );
}

async function runDiagramJob(boardId: string, jobId: string, prompt: string): Promise<AiJobResult> {
  const response = await generateJson<DiagramResponse>(
    {
      system:
        "You turn a short description into a simple system diagram. Reply with JSON only: " +
        '{"shapes":[{"type":"rect"|"ellipse","label":"short label","x":number,"y":number,"w":number,"h":number}],' +
        '"connectors":[{"from":shapeIndex,"to":shapeIndex}]}. ' +
        "Lay shapes out left-to-right in a readable flow, spaced at least 220px apart on x. Use 4 to 8 shapes.",
      prompt,
    },
    isDiagramResponse
  );

  const doc = await getBoardDoc(boardId);
  const objects = getObjectsMap(doc);
  const createdIds: string[] = [];

  doc.transact(() => {
    const idByIndex: string[] = [];
    response.shapes.forEach((shape, index) => {
      const id = createPlainObject(objects, {
        type: shape.type === "ellipse" ? "ellipse" : "rect",
        text: shape.label,
        x: shape.x,
        y: shape.y,
        w: shape.w ?? 160,
        h: shape.h ?? 90,
        color: "#dce8ff",
      });
      idByIndex[index] = id;
      createdIds.push(id);
    });
    for (const connector of response.connectors) {
      const fromId = idByIndex[connector.from];
      const toId = idByIndex[connector.to];
      if (!fromId || !toId) continue;
      const id = createPlainObject(objects, { type: "connector", connectorFrom: fromId, connectorTo: toId });
      createdIds.push(id);
    }
  }, `ai:${jobId}`);

  return { createdObjectIds: createdIds };
}

async function runSummaryJob(boardId: string, jobId: string): Promise<AiJobResult> {
  const doc = await getBoardDoc(boardId);
  const objects = getObjectsMap(doc);
  const texts = Array.from(objects.values())
    .map((m) => m.get("text"))
    .filter((t): t is string => typeof t === "string" && t.trim().length > 0);

  const response = await generateJson<SummaryResponse>(
    {
      system:
        'Summarize this whiteboard\'s sticky notes and text. Reply with JSON only: {"summary":"2-4 sentence summary","actionItems":["short action item", "..."]}.',
      prompt: texts.length > 0 ? texts.join("\n- ") : "The board is currently empty.",
    },
    isSummaryResponse
  );

  const bodyText = `Summary:\n${response.summary}\n\nAction items:\n${response.actionItems.map((a) => `- ${a}`).join("\n")}`;

  let createdId = "";
  doc.transact(() => {
    createdId = createPlainObject(objects, {
      type: "sticky",
      text: bodyText,
      x: -40,
      y: -260,
      w: 280,
      h: 220,
      color: "#fff3b0",
    });
  }, `ai:${jobId}`);

  return { createdObjectIds: [createdId] };
}

async function runClusterJob(boardId: string, jobId: string, objectIds: string[]): Promise<AiJobResult> {
  const doc = await getBoardDoc(boardId);
  const objects = getObjectsMap(doc);

  const selected = objectIds
    .map((id) => ({ id, map: objects.get(id) }))
    .filter((entry): entry is { id: string; map: Y.Map<unknown> } => Boolean(entry.map));

  const notesForPrompt = selected.map((entry, index) => `${index}: ${(entry.map.get("text") as string) || "(empty)"}`);

  const response = await generateJson<ClusterResponse>(
    {
      system:
        "Group these sticky notes into 2-5 labelled themes. Reply with JSON only: " +
        '{"clusters":[{"label":"short theme name","objectIndexes":[0,2]}]}. Every index must appear in exactly one cluster.',
      prompt: notesForPrompt.join("\n"),
    },
    isClusterResponse
  );

  const createdIds: string[] = [];
  const previousFrameIds: Record<string, string | null> = {};

  doc.transact(() => {
    for (const cluster of response.clusters) {
      const members = cluster.objectIndexes.map((i) => selected[i]).filter(Boolean);
      if (members.length === 0) continue;

      const boxes = members.map((m) => ({
        x: m.map.get("x") as number,
        y: m.map.get("y") as number,
        w: m.map.get("w") as number,
        h: m.map.get("h") as number,
      }));
      const box = boundingBox(boxes);

      const frameId = createPlainObject(objects, {
        type: "frame",
        text: cluster.label,
        x: box.x,
        y: box.y,
        w: box.w,
        h: box.h,
      });
      createdIds.push(frameId);

      for (const member of members) {
        previousFrameIds[member.id] = (member.map.get("frameId") as string | null) ?? null;
        member.map.set("frameId", frameId);
      }
    }
  }, `ai:${jobId}`);

  return { createdObjectIds: createdIds, previousFrameIds };
}

export async function startAiJob(
  boardId: string,
  type: AiJobType,
  createdBy: string,
  payload: { prompt?: string; objectIds?: string[] }
): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    "insert into ai_jobs (board_id, type, status, created_by) values ($1, $2, 'queued', $3) returning id",
    [boardId, type, createdBy]
  );
  const jobId = rows[0].id;

  void (async () => {
    try {
      await updateJob(jobId, { status: "running", progress: 10 });
      let result: AiJobResult;
      if (type === "diagram") {
        result = await runDiagramJob(boardId, jobId, payload.prompt ?? "");
      } else if (type === "summary") {
        result = await runSummaryJob(boardId, jobId);
      } else {
        result = await runClusterJob(boardId, jobId, payload.objectIds ?? []);
      }
      await updateJob(jobId, { status: "done", progress: 100, result });
    } catch (err) {
      console.error(`[ai-job ${jobId}] failed:`, err);
      await updateJob(jobId, { status: "error", error: err instanceof Error ? err.message : String(err) });
    }
  })();

  return jobId;
}

export async function getAiJob(jobId: string) {
  const { rows } = await pool.query(
    "select id, board_id, type, status, progress, result, error, created_at, updated_at from ai_jobs where id = $1",
    [jobId]
  );
  return rows[0] ?? null;
}

/**
 * Reverts an AI job's effect as a new, normal CRDT transaction: deletes
 * whatever it created and restores any field it mutated on existing objects.
 * Because this lands as a fresh transaction broadcast like any other edit,
 * any user with edit rights can trigger it (not just whoever ran the job or
 * whoever happens to hit Ctrl+Z next on their own machine), and the undo
 * itself remains further undoable in the triggering user's own undo stack.
 */
export async function undoAiJob(boardId: string, jobId: string, undoneBy: string): Promise<void> {
  const job = await getAiJob(jobId);
  if (!job || job.board_id !== boardId) throw new Error("AI job not found for this board");
  if (job.status !== "done" || !job.result) throw new Error("Only a completed AI job can be undone");

  const result = job.result as AiJobResult;
  const doc = await getBoardDoc(boardId);
  const objects = getObjectsMap(doc);

  doc.transact(() => {
    if (result.previousFrameIds) {
      for (const [objectId, previousFrameId] of Object.entries(result.previousFrameIds)) {
        objects.get(objectId)?.set("frameId", previousFrameId);
      }
    }
    for (const id of result.createdObjectIds) {
      objects.delete(id);
    }
  }, `undo-ai:${undoneBy}`);

  await pool.query("update ai_jobs set status = 'undone' where id = $1", [jobId]);
}
