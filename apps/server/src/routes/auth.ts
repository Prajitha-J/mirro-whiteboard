import { Router } from "express";
import { pool } from "../db/pool.js";
import { hashPassword, comparePassword } from "../auth/password.js";
import { signToken } from "../auth/jwt.js";
import { asyncHandler } from "../lib/asyncHandler.js";

export const authRouter = Router();

authRouter.post("/signup", asyncHandler(async (req, res) => {
  const { email, password, name } = req.body as { email?: string; password?: string; name?: string };
  if (!email || !password || !name) {
    res.status(400).json({ error: "email, password and name are required" });
    return;
  }
  const existing = await pool.query("select id from users where email = $1", [email]);
  if (existing.rows.length > 0) {
    res.status(409).json({ error: "Email already registered" });
    return;
  }
  const passwordHash = await hashPassword(password);
  const { rows } = await pool.query<{ id: string }>(
    "insert into users (email, password_hash, name) values ($1, $2, $3) returning id",
    [email, passwordHash, name]
  );
  const token = signToken({ sub: rows[0].id, email, name });
  res.status(201).json({ token, user: { id: rows[0].id, email, name } });
}));

authRouter.post("/login", asyncHandler(async (req, res) => {
  const { email, password } = req.body as { email?: string; password?: string };
  if (!email || !password) {
    res.status(400).json({ error: "email and password are required" });
    return;
  }
  const { rows } = await pool.query<{ id: string; password_hash: string; name: string }>(
    "select id, password_hash, name from users where email = $1",
    [email]
  );
  const user = rows[0];
  if (!user || !(await comparePassword(password, user.password_hash))) {
    res.status(401).json({ error: "Invalid credentials" });
    return;
  }
  const token = signToken({ sub: user.id, email, name: user.name });
  res.json({ token, user: { id: user.id, email, name: user.name } });
}));
