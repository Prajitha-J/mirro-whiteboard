import { randomUUID } from "node:crypto";
import { Router } from "express";
import { pool } from "../db/pool.js";
import { env } from "../env.js";
import { signToken, type Role } from "../auth/jwt.js";
import { hashPassword } from "../auth/password.js";
import { asyncHandler } from "../lib/asyncHandler.js";

export const evalRouter = Router();

const ROLES: Role[] = ["owner", "editor", "commenter", "viewer"];

evalRouter.post("/session", asyncHandler(async (req, res) => {
  if (!env.enableEvalHooks) {
    res.status(404).json({ error: "Eval hooks are disabled" });
    return;
  }

  const client = await pool.connect();
  try {
    await client.query("begin");

    const suffix = randomUUID().slice(0, 8);
    const { rows: wsRows } = await client.query<{ id: string }>(
      "insert into workspaces (name, owner_id) values ($1, $2) returning id",
      [`Eval Workspace ${suffix}`, null]
    );
    const workspaceId = wsRows[0].id;

    const { rows: boardRows } = await client.query<{ id: string }>(
      "insert into boards (workspace_id, name) values ($1, $2) returning id",
      [workspaceId, `Eval Board ${suffix}`]
    );
    const boardId = boardRows[0].id;

    const tokens: Record<string, string> = {};
    const passwordHash = await hashPassword(randomUUID());

    for (const role of ROLES) {
      const email = `eval-${role}-${suffix}@mirro.local`;
      const { rows: userRows } = await client.query<{ id: string }>(
        "insert into users (email, password_hash, name) values ($1, $2, $3) returning id",
        [email, passwordHash, `Eval ${role}`]
      );
      const userId = userRows[0].id;

      await client.query(
        "insert into board_members (board_id, user_id, role) values ($1, $2, $3)",
        [boardId, userId, role]
      );

      if (role === "owner") {
        await client.query("update workspaces set owner_id = $1 where id = $2", [userId, workspaceId]);
      }

      tokens[`${role}_token`] = signToken({ sub: userId, email, name: `Eval ${role}`, boardId, role });
    }

    await client.query("commit");

    res.status(201).json({
      board_id: boardId,
      owner_token: tokens.owner_token,
      editor_token: tokens.editor_token,
      commenter_token: tokens.commenter_token,
      viewer_token: tokens.viewer_token,
    });
  } catch (err) {
    await client.query("rollback");
    throw err;
  } finally {
    client.release();
  }
}));
