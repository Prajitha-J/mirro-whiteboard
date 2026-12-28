import { Router } from "express";
import { pool } from "../db/pool.js";
import { requireAuth } from "../auth/middleware.js";
import { asyncHandler } from "../lib/asyncHandler.js";
import { closeBoardDoc } from "../yjs/docManager.js";

export const workspacesRouter = Router();

workspacesRouter.use(requireAuth);

workspacesRouter.post("/", asyncHandler(async (req, res) => {
  const { name } = req.body as { name?: string };
  if (!name) {
    res.status(400).json({ error: "name is required" });
    return;
  }
  const userId = req.user!.sub;
  const client = await pool.connect();
  try {
    await client.query("begin");
    const { rows } = await client.query<{ id: string }>(
      "insert into workspaces (name, owner_id) values ($1, $2) returning id",
      [name, userId]
    );
    await client.query(
      "insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'owner')",
      [rows[0].id, userId]
    );
    await client.query("commit");
    res.status(201).json({ id: rows[0].id, name });
  } catch (err) {
    await client.query("rollback");
    throw err;
  } finally {
    client.release();
  }
}));

workspacesRouter.get("/", asyncHandler(async (req, res) => {
  const userId = req.user!.sub;
  const { rows } = await pool.query(
    `select w.id, w.name, wm.role,
       (select count(*)::int from boards b where b.workspace_id = w.id) as board_count
     from workspaces w
     join workspace_members wm on wm.workspace_id = w.id
     where wm.user_id = $1
     order by w.created_at desc`,
    [userId]
  );
  res.json({ workspaces: rows });
}));

workspacesRouter.delete("/:workspaceId", asyncHandler(async (req, res) => {
  const { workspaceId } = req.params;
  const membership = await pool.query(
    "select role from workspace_members where workspace_id = $1 and user_id = $2",
    [workspaceId, req.user!.sub]
  );
  if (membership.rows.length === 0 || membership.rows[0].role !== "owner") {
    res.status(403).json({ error: "Only the workspace owner can delete it" });
    return;
  }
  const { rows: boardRows } = await pool.query<{ id: string }>(
    "select id from boards where workspace_id = $1",
    [workspaceId]
  );
  await pool.query("delete from workspaces where id = $1", [workspaceId]);
  for (const board of boardRows) {
    await closeBoardDoc(board.id);
  }
  res.status(204).end();
}));
