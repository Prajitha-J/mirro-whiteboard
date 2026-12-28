import { randomUUID } from "node:crypto";
import { Router } from "express";
import { pool } from "../db/pool.js";
import { requireAuth, requireBoardRole } from "../auth/middleware.js";
import { listSnapshots, restoreSnapshot, closeBoardDoc } from "../yjs/docManager.js";
import { signToken } from "../auth/jwt.js";
import { asyncHandler } from "../lib/asyncHandler.js";

export const boardsRouter = Router();

boardsRouter.use(requireAuth);

boardsRouter.post(
  "/workspaces/:workspaceId/boards",
  asyncHandler(async (req, res) => {
    const { workspaceId } = req.params;
    const { name } = req.body as { name?: string };
    const userId = req.user!.sub;

    const membership = await pool.query(
      "select role from workspace_members where workspace_id = $1 and user_id = $2",
      [workspaceId, userId]
    );
    if (membership.rows.length === 0) {
      res.status(403).json({ error: "Not a member of this workspace" });
      return;
    }

    const client = await pool.connect();
    try {
      await client.query("begin");
      const { rows } = await client.query<{ id: string }>(
        "insert into boards (workspace_id, name) values ($1, $2) returning id",
        [workspaceId, name ?? "Untitled board"]
      );
      await client.query(
        `insert into board_members (board_id, user_id, role)
         select $1, user_id, role from workspace_members where workspace_id = $2`,
        [rows[0].id, workspaceId]
      );
      await client.query("commit");
      res.status(201).json({ id: rows[0].id, name: name ?? "Untitled board" });
    } catch (err) {
      await client.query("rollback");
      throw err;
    } finally {
      client.release();
    }
  })
);

boardsRouter.get(
  "/workspaces/:workspaceId/boards",
  asyncHandler(async (req, res) => {
    const { workspaceId } = req.params;
    const { rows } = await pool.query(
      `select b.id, b.name, b.created_at, bm.role
       from boards b
       join board_members bm on bm.board_id = b.id
       where b.workspace_id = $1 and bm.user_id = $2
       order by b.created_at desc`,
      [workspaceId, req.user!.sub]
    );
    const boardIds = rows.map((r) => r.id);
    const membersByBoard = new Map<string, { id: string; name: string }[]>();
    if (boardIds.length > 0) {
      const { rows: memberRows } = await pool.query(
        `select bm.board_id, u.id, u.name
         from board_members bm
         join users u on u.id = bm.user_id
         where bm.board_id = any($1::uuid[])
         order by u.name`,
        [boardIds]
      );
      for (const row of memberRows) {
        const list = membersByBoard.get(row.board_id) ?? [];
        list.push({ id: row.id, name: row.name });
        membersByBoard.set(row.board_id, list);
      }
    }
    res.json({
      boards: rows.map((r) => ({ ...r, members: membersByBoard.get(r.id) ?? [] })),
    });
  })
);

boardsRouter.get(
  "/workspaces/:workspaceId/members",
  asyncHandler(async (req, res) => {
    const { workspaceId } = req.params;
    const membership = await pool.query(
      "select 1 from workspace_members where workspace_id = $1 and user_id = $2",
      [workspaceId, req.user!.sub]
    );
    if (membership.rows.length === 0) {
      res.status(403).json({ error: "Not a member of this workspace" });
      return;
    }
    const { rows } = await pool.query(
      `select u.id, u.name, u.email, wm.role
       from workspace_members wm
       join users u on u.id = wm.user_id
       where wm.workspace_id = $1
       order by u.name`,
      [workspaceId]
    );
    res.json({ members: rows });
  })
);

boardsRouter.get(
  "/boards/:boardId",
  requireBoardRole(["owner", "editor", "commenter", "viewer"]),
  asyncHandler(async (req, res) => {
    const { rows } = await pool.query(
      `select b.id, b.name, b.workspace_id, b.created_at, w.name as workspace_name
       from boards b join workspaces w on w.id = b.workspace_id
       where b.id = $1`,
      [req.params.boardId]
    );
    if (rows.length === 0) {
      res.status(404).json({ error: "Board not found" });
      return;
    }
    res.json({ board: rows[0], role: req.boardRole });
  })
);

boardsRouter.get(
  "/boards/:boardId/ws-token",
  requireBoardRole(["owner", "editor", "commenter", "viewer"]),
  (req, res) => {
    const token = signToken(
      { sub: req.user!.sub, email: req.user!.email, name: req.user!.name, boardId: req.params.boardId, role: req.boardRole! },
      "2h"
    );
    res.json({ token });
  }
);

boardsRouter.get(
  "/boards/:boardId/share-links/active",
  requireBoardRole(["owner"]),
  asyncHandler(async (req, res) => {
    const { rows } = await pool.query(
      `select token, role from share_links
       where board_id = $1 and revoked_at is null and (expires_at is null or expires_at > now())
       order by created_at desc limit 1`,
      [req.params.boardId]
    );
    res.json({ link: rows[0] ?? null });
  })
);

boardsRouter.post(
  "/boards/:boardId/share-links",
  requireBoardRole(["owner"]),
  asyncHandler(async (req, res) => {
    const { role } = req.body as { role?: "editor" | "commenter" | "viewer" };
    if (!role || !["editor", "commenter", "viewer"].includes(role)) {
      res.status(400).json({ error: "role must be editor, commenter or viewer" });
      return;
    }
    const token = randomUUID();
    await pool.query(
      "update share_links set revoked_at = now() where board_id = $1 and revoked_at is null",
      [req.params.boardId]
    );
    await pool.query(
      "insert into share_links (board_id, token, role, created_by) values ($1, $2, $3, $4)",
      [req.params.boardId, token, role, req.user!.sub]
    );
    res.status(201).json({ token, role });
  })
);

boardsRouter.delete(
  "/boards/:boardId/share-links/active",
  requireBoardRole(["owner"]),
  asyncHandler(async (req, res) => {
    await pool.query(
      "update share_links set revoked_at = now() where board_id = $1 and revoked_at is null",
      [req.params.boardId]
    );
    res.status(204).end();
  })
);

boardsRouter.post(
  "/boards/join/:token",
  asyncHandler(async (req, res) => {
    const { rows } = await pool.query(
      "select board_id, role from share_links where token = $1 and (expires_at is null or expires_at > now())",
      [req.params.token]
    );
    if (rows.length === 0) {
      res.status(404).json({ error: "Invalid or expired share link" });
      return;
    }
    const { board_id: boardId, role } = rows[0] as { board_id: string; role: string };
    await pool.query(
      `insert into board_members (board_id, user_id, role) values ($1, $2, $3)
       on conflict (board_id, user_id) do update set role = excluded.role`,
      [boardId, req.user!.sub, role]
    );
    res.json({ boardId, role });
  })
);

boardsRouter.get(
  "/boards/:boardId/members",
  requireBoardRole(["owner", "editor", "commenter", "viewer"]),
  asyncHandler(async (req, res) => {
    const { rows } = await pool.query(
      `select u.id, u.name, u.email, bm.role
       from board_members bm
       join users u on u.id = bm.user_id
       where bm.board_id = $1
       order by u.name`,
      [req.params.boardId]
    );
    res.json({ members: rows });
  })
);

boardsRouter.post(
  "/boards/:boardId/invite",
  requireBoardRole(["owner"]),
  asyncHandler(async (req, res) => {
    const { email, role } = req.body as { email?: string; role?: "editor" | "commenter" | "viewer" };
    if (!email || !role || !["editor", "commenter", "viewer"].includes(role)) {
      res.status(400).json({ error: "email and a valid role are required" });
      return;
    }
    const { rows } = await pool.query("select id from users where email = $1", [email.trim().toLowerCase()]);
    if (rows.length === 0) {
      res.status(404).json({ error: "No Mirro account found for that email yet. Ask them to sign up first." });
      return;
    }
    await pool.query(
      `insert into board_members (board_id, user_id, role) values ($1, $2, $3)
       on conflict (board_id, user_id) do update set role = excluded.role`,
      [req.params.boardId, rows[0].id, role]
    );
    res.status(201).json({ ok: true });
  })
);

boardsRouter.patch(
  "/boards/:boardId/members/:userId",
  requireBoardRole(["owner"]),
  asyncHandler(async (req, res) => {
    const { role } = req.body as { role?: "owner" | "editor" | "commenter" | "viewer" };
    if (!role || !["owner", "editor", "commenter", "viewer"].includes(role)) {
      res.status(400).json({ error: "role must be owner, editor, commenter or viewer" });
      return;
    }
    await pool.query("update board_members set role = $1 where board_id = $2 and user_id = $3", [
      role,
      req.params.boardId,
      req.params.userId,
    ]);
    res.json({ ok: true });
  })
);

boardsRouter.delete(
  "/boards/:boardId",
  requireBoardRole(["owner"]),
  asyncHandler(async (req, res) => {
    await pool.query("delete from boards where id = $1", [req.params.boardId]);
    await closeBoardDoc(req.params.boardId);
    res.status(204).end();
  })
);

boardsRouter.get(
  "/boards/:boardId/history",
  requireBoardRole(["owner", "editor", "commenter", "viewer"]),
  asyncHandler(async (req, res) => {
    const snapshots = await listSnapshots(req.params.boardId);
    res.json({ snapshots });
  })
);

boardsRouter.post(
  "/boards/:boardId/history/:version/restore",
  requireBoardRole(["owner", "editor"]),
  asyncHandler(async (req, res) => {
    const version = Number(req.params.version);
    await restoreSnapshot(req.params.boardId, version, req.user!.sub);
    res.json({ restored: version });
  })
);
