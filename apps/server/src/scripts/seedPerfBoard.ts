import * as Y from "yjs";
import { pool } from "../db/pool.js";
import { getBoardDoc, getObjectsMap } from "../yjs/docManager.js";
import { signToken } from "../auth/jwt.js";
import { hashPassword } from "../auth/password.js";

const OBJECT_COUNT = Number(process.env.SEED_COUNT ?? 2000);

const TYPES = ["sticky", "rect", "ellipse", "text"] as const;
const COLORS = ["#ffe28a", "#d6e4ff", "#c8f7c5", "#ffd6d6", "#e6d6ff"];

async function main() {
  const { rows } = await pool.query<{ id: string }>(
    "insert into workspaces (name) values ($1) returning id",
    [`Perf Seed Workspace`]
  );
  const workspaceId = rows[0].id;
  const { rows: boardRows } = await pool.query<{ id: string }>(
    "insert into boards (workspace_id, name) values ($1, $2) returning id",
    [workspaceId, `Perf Seed Board (${OBJECT_COUNT} objects)`]
  );
  const boardId = boardRows[0].id;

  const passwordHash = await hashPassword(crypto.randomUUID());
  const { rows: userRows } = await pool.query<{ id: string }>(
    "insert into users (email, password_hash, name) values ($1, $2, $3) returning id",
    [`perf-${boardId}@mirro.local`, passwordHash, "Perf Tester"]
  );
  const userId = userRows[0].id;
  await pool.query("insert into board_members (board_id, user_id, role) values ($1, $2, 'owner')", [boardId, userId]);
  const token = signToken({ sub: userId, email: `perf-${boardId}@mirro.local`, name: "Perf Tester", boardId, role: "owner" });

  const doc = await getBoardDoc(boardId);
  const objects = getObjectsMap(doc);

  const start = Date.now();
  doc.transact(() => {
    const cols = Math.ceil(Math.sqrt(OBJECT_COUNT));
    for (let i = 0; i < OBJECT_COUNT; i++) {
      const id = crypto.randomUUID();
      const map = new Y.Map<unknown>();
      const type = TYPES[i % TYPES.length];
      const col = i % cols;
      const row = Math.floor(i / cols);
      map.set("type", type);
      map.set("x", col * 220);
      map.set("y", row * 160);
      map.set("w", 180);
      map.set("h", 120);
      map.set("text", `Object ${i}`);
      map.set("rotation", 0);
      map.set("color", COLORS[i % COLORS.length]);
      map.set("frameId", null);
      map.set("connectorFrom", null);
      map.set("connectorTo", null);
      objects.set(id, map);
    }
  });
  console.log(`Generated ${OBJECT_COUNT} objects in-memory in ${Date.now() - start}ms`);

  const encodeStart = Date.now();
  const blob = Buffer.from(Y.encodeStateAsUpdate(doc));
  await pool.query("insert into board_snapshots (board_id, version, blob) values ($1, 1, $2)", [boardId, blob]);
  console.log(`Encoded + stored snapshot (${blob.byteLength} bytes) in ${Date.now() - encodeStart}ms`);

  console.log(`\nBoard ready: ${boardId}`);
  console.log(`Token: ${token}`);
  await pool.end();
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
