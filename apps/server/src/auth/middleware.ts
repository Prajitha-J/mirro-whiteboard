import type { NextFunction, Request, Response } from "express";
import { verifyToken, type Role, type TokenPayload } from "./jwt.js";
import { pool } from "../db/pool.js";
import { asyncHandler } from "../lib/asyncHandler.js";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: TokenPayload;
      boardRole?: Role;
    }
  }
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  const token = header?.startsWith("Bearer ") ? header.slice(7) : undefined;
  if (!token) {
    res.status(401).json({ error: "Missing bearer token" });
    return;
  }
  const payload = verifyToken(token);
  if (!payload) {
    res.status(401).json({ error: "Invalid or expired token" });
    return;
  }
  req.user = payload;
  next();
}

export async function resolveBoardRole(userId: string, tokenBoardId: string | undefined, tokenRole: Role | undefined, boardId: string): Promise<Role | null> {
  if (tokenBoardId === boardId && tokenRole) {
    return tokenRole;
  }
  const { rows } = await pool.query<{ role: Role }>(
    "select role from board_members where board_id = $1 and user_id = $2",
    [boardId, userId]
  );
  return rows[0]?.role ?? null;
}

export function requireBoardRole(allowed: Role[]) {
  return asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
    const boardId = req.params.boardId;
    if (!req.user || !boardId) {
      res.status(401).json({ error: "Unauthenticated" });
      return;
    }
    const role = await resolveBoardRole(req.user.sub, req.user.boardId, req.user.role, boardId);
    if (!role) {
      res.status(403).json({ error: "No access to this board" });
      return;
    }
    if (!allowed.includes(role)) {
      res.status(403).json({ error: `Role '${role}' cannot perform this action` });
      return;
    }
    req.boardRole = role;
    next();
  });
}
