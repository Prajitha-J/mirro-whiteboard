import { test } from "node:test";
import assert from "node:assert/strict";

const SERVER = process.env.MIRRO_SERVER ?? "http://localhost:4000";

interface EvalSession {
  board_id: string;
  owner_token: string;
  editor_token: string;
  commenter_token: string;
  viewer_token: string;
}

async function createSession(): Promise<EvalSession> {
  const res = await fetch(`${SERVER}/api/eval/session`, { method: "POST" });
  assert.equal(res.status, 201, "eval session should be created (is ENABLE_EVAL_HOOKS=true on the running server?)");
  return (await res.json()) as EvalSession;
}

test("POST /api/eval/session returns the exact contract the grading harness expects", async () => {
  const session = await createSession();
  assert.equal(typeof session.board_id, "string");
  for (const key of ["owner_token", "editor_token", "commenter_token", "viewer_token"] as const) {
    assert.equal(typeof session[key], "string");
    assert.ok(session[key].length > 10, `${key} should look like a JWT`);
  }
});

test("GET /api/boards/:id/objects requires a token", async () => {
  const session = await createSession();
  const res = await fetch(`${SERVER}/api/boards/${session.board_id}/objects`);
  assert.equal(res.status, 401);
});

test("every role can read objects", async () => {
  const session = await createSession();
  for (const token of [session.owner_token, session.editor_token, session.commenter_token, session.viewer_token]) {
    const res = await fetch(`${SERVER}/api/boards/${session.board_id}/objects`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(res.status, 200);
    const body = (await res.json()) as { objects: unknown[] };
    assert.ok(Array.isArray(body.objects));
  }
});

test("owner and editor can create objects; commenter and viewer get 403", async () => {
  const session = await createSession();

  for (const token of [session.owner_token, session.editor_token]) {
    const res = await fetch(`${SERVER}/api/boards/${session.board_id}/objects`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ type: "sticky", x: 0, y: 0, w: 100, h: 100, text: "role-test" }),
    });
    assert.equal(res.status, 201);
    const body = (await res.json()) as { id: string };
    assert.equal(typeof body.id, "string");
  }

  for (const token of [session.commenter_token, session.viewer_token]) {
    const res = await fetch(`${SERVER}/api/boards/${session.board_id}/objects`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ type: "sticky", x: 0, y: 0, w: 100, h: 100, text: "should-be-rejected" }),
    });
    assert.equal(res.status, 403);
  }
});

test("PATCH enforces the same role rule as POST, and writes are visible to GET", async () => {
  const session = await createSession();

  const createRes = await fetch(`${SERVER}/api/boards/${session.board_id}/objects`, {
    method: "POST",
    headers: { Authorization: `Bearer ${session.owner_token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ type: "sticky", x: 1, y: 2, w: 100, h: 100, text: "before" }),
  });
  const { id } = (await createRes.json()) as { id: string };

  const forbidden = await fetch(`${SERVER}/api/boards/${session.board_id}/objects/${id}`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${session.viewer_token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ text: "viewer-should-not-write" }),
  });
  assert.equal(forbidden.status, 403);

  const allowed = await fetch(`${SERVER}/api/boards/${session.board_id}/objects/${id}`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${session.editor_token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ text: "after" }),
  });
  assert.equal(allowed.status, 200);

  const getRes = await fetch(`${SERVER}/api/boards/${session.board_id}/objects`, {
    headers: { Authorization: `Bearer ${session.owner_token}` },
  });
  const { objects } = (await getRes.json()) as { objects: { id: string; text: string }[] };
  const updated = objects.find((o) => o.id === id)!;
  assert.equal(updated.text, "after", "the PATCH must mutate the same object the GET reads back");
});
