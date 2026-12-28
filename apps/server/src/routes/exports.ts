import { randomUUID } from "node:crypto";
import { Router } from "express";
import { requireAuth, requireBoardRole } from "../auth/middleware.js";
import { asyncHandler } from "../lib/asyncHandler.js";
import { uploadExport } from "../lib/minio.js";
import { getBoardDoc, getObjectsMap } from "../yjs/docManager.js";
import { pool } from "../db/pool.js";

export const exportsRouter = Router();

exportsRouter.use(requireAuth);

function escapeXml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" }[c]!));
}

async function buildSvg(boardId: string): Promise<string> {
  const doc = await getBoardDoc(boardId);
  const objects = Array.from(getObjectsMap(doc).values()).map((m) => m.toJSON() as Record<string, unknown>);
  if (objects.length === 0) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200"></svg>`;
  }

  const maxX = Math.max(...objects.map((o) => (o.x as number) + (o.w as number))) + 40;
  const maxY = Math.max(...objects.map((o) => (o.y as number) + (o.h as number))) + 40;
  const byId = new Map(
    Array.from(getObjectsMap(doc).entries()).map(([id, m]) => [id, m.toJSON() as Record<string, unknown>])
  );

  const parts: string[] = [];
  for (const obj of objects) {
    const x = obj.x as number;
    const y = obj.y as number;
    const w = obj.w as number;
    const h = obj.h as number;
    const text = escapeXml((obj.text as string) ?? "");
    const color = (obj.color as string) ?? "#ffe28a";

    if (obj.type === "connector") {
      const from = byId.get(obj.connectorFrom as string);
      const to = byId.get(obj.connectorTo as string);
      if (from && to) {
        const x1 = (from.x as number) + (from.w as number) / 2;
        const y1 = (from.y as number) + (from.h as number) / 2;
        const x2 = (to.x as number) + (to.w as number) / 2;
        const y2 = (to.y as number) + (to.h as number) / 2;
        parts.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#555" stroke-width="2" />`);
      }
      continue;
    }
    if (obj.type === "ellipse") {
      parts.push(
        `<ellipse cx="${x + w / 2}" cy="${y + h / 2}" rx="${w / 2}" ry="${h / 2}" fill="${color}" stroke="#333" />`
      );
    } else if (obj.type === "frame") {
      parts.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="#888" stroke-dasharray="6,4" />`);
    } else {
      parts.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${color}" stroke="#333" />`);
    }
    if (text && obj.type !== "connector") {
      parts.push(`<text x="${x + 8}" y="${y + 20}" font-size="14" fill="#222">${text}</text>`);
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${maxX}" height="${maxY}">
  <rect width="100%" height="100%" fill="white" />
  ${parts.join("\n  ")}
</svg>`;
}

exportsRouter.post(
  "/boards/:boardId/export/svg",
  requireBoardRole(["owner", "editor", "commenter", "viewer"]),
  asyncHandler(async (req, res) => {
    const svg = await buildSvg(req.params.boardId);
    const key = `${req.params.boardId}/${randomUUID()}.svg`;
    const url = await uploadExport(key, Buffer.from(svg, "utf-8"), "image/svg+xml");
    await pool.query(
      "insert into exports (board_id, format, minio_key, created_by) values ($1, 'svg', $2, $3)",
      [req.params.boardId, key, req.user!.sub]
    );
    res.json({ url, expiresInSeconds: 60 * 60 * 3 });
  })
);

exportsRouter.post(
  "/boards/:boardId/export/png",
  requireBoardRole(["owner", "editor", "commenter", "viewer"]),
  asyncHandler(async (req, res) => {
    const { dataUrl } = req.body as { dataUrl?: string };
    if (!dataUrl || !dataUrl.startsWith("data:image/png;base64,")) {
      res.status(400).json({ error: "dataUrl must be a base64 PNG data URL rendered by the client" });
      return;
    }
    const buffer = Buffer.from(dataUrl.replace("data:image/png;base64,", ""), "base64");
    const key = `${req.params.boardId}/${randomUUID()}.png`;
    const url = await uploadExport(key, buffer, "image/png");
    await pool.query(
      "insert into exports (board_id, format, minio_key, created_by) values ($1, 'png', $2, $3)",
      [req.params.boardId, key, req.user!.sub]
    );
    res.json({ url, expiresInSeconds: 60 * 60 * 3 });
  })
);
