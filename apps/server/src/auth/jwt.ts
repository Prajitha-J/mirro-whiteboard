import jwt from "jsonwebtoken";
import { env } from "../env.js";

export type Role = "owner" | "editor" | "commenter" | "viewer";

export interface TokenPayload {
  sub: string;
  email: string;
  name: string;
  boardId?: string;
  role?: Role;
}

export function signToken(payload: TokenPayload, expiresIn: jwt.SignOptions["expiresIn"] = "7d"): string {
  return jwt.sign(payload, env.jwtSecret, { expiresIn });
}

export function verifyToken(token: string): TokenPayload | null {
  try {
    return jwt.verify(token, env.jwtSecret) as TokenPayload;
  } catch {
    return null;
  }
}
