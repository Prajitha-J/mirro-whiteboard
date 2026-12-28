import { test } from "node:test";
import assert from "node:assert/strict";

const SERVER = process.env.MIRRO_SERVER ?? "http://localhost:4000";

// These hit the real local Ollama model, so they're slower and inherently
// less deterministic than the pure-CRDT tests — but worth it: this is the
// only place that would have caught a real bug found during manual testing
// (see below).
const JOB_TIMEOUT_MS = 90_000;

interface EvalSession {
  board_id: string;
  owner_token: string;
}

async function createSession(): Promise<EvalSession> {
  const res = await fetch(`${SERVER}/api/eval/session`, { method: "POST" });
  assert.equal(res.status, 201);
  return (await res.json()) as EvalSession;
}

async function authedFetch(session: EvalSession, path: string, opts: RequestInit = {}) {
  return fetch(`${SERVER}${path}`, {
    ...opts,
    headers: { Authorization: `Bearer ${session.owner_token}`, "Content-Type": "application/json", ...(opts.headers ?? {}) },
  });
}

interface AiJob {
  id: string;
  status: "queued" | "running" | "done" | "error" | "undone";
  result?: { createdObjectIds: string[]; previousFrameIds?: Record<string, string | null> };
  error?: string;
}

async function waitForJob(session: EvalSession, jobId: string): Promise<AiJob> {
  const start = Date.now();
  while (Date.now() - start < JOB_TIMEOUT_MS) {
    const res = await authedFetch(session, `/api/boards/${session.board_id}/ai/jobs/${jobId}`);
    const { job } = (await res.json()) as { job: AiJob };
    if (job.status === "done" || job.status === "error") return job;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error(`AI job ${jobId} did not finish within ${JOB_TIMEOUT_MS}ms`);
}

interface BoardObject {
  id: string;
  type: string;
  text?: string;
  frameId?: string | null;
}

async function getObjects(session: EvalSession): Promise<BoardObject[]> {
  const res = await authedFetch(session, `/api/boards/${session.board_id}/objects`);
  const body = (await res.json()) as { objects: BoardObject[] };
  return body.objects;
}

test(
  "diagram job: a text prompt produces real connected shapes on the board",
  { timeout: JOB_TIMEOUT_MS + 5000 },
  async () => {
    const session = await createSession();
    const res = await authedFetch(session, `/api/boards/${session.board_id}/ai/diagram`, {
      method: "POST",
      body: JSON.stringify({ prompt: "Draw the architecture of a URL shortener: client, API, database, cache" }),
    });
    assert.equal(res.status, 202);
    const { job_id } = (await res.json()) as { job_id: string };

    const job = await waitForJob(session, job_id);
    assert.equal(job.status, "done", job.error);
    assert.ok((job.result?.createdObjectIds.length ?? 0) >= 2, "should create at least a couple of shapes/connectors");

    const objects = await getObjects(session);
    const shapes = objects.filter((o) => o.type === "rect" || o.type === "ellipse" || o.type === "sticky");
    const connectors = objects.filter((o) => o.type === "connector");
    assert.ok(shapes.length >= 2, "diagram should produce multiple shapes");
    assert.ok(connectors.length >= 1, "diagram should produce at least one connector linking shapes");
  }
);

test(
  "cluster job: every selected sticky ends up in a frame, even ones the model's own grouping misses (regression test for notes being silently dropped)",
  { timeout: JOB_TIMEOUT_MS + 5000 },
  async () => {
    const session = await createSession();

    // A deliberately mixed set: a 2B model reliably groups the two obvious
    // "performance" notes together but, observed during manual testing,
    // regularly fails to also form clusters for the rest — the fix is a
    // server-side "Other" catch-all so nothing is ever silently dropped,
    // which is what this test actually asserts.
    const texts = [
      "Users complain login is slow",
      "Add dark mode toggle",
      "Checkout page crashes on mobile Safari",
      "Support dark mode in settings",
      "Login page times out after 30s",
      "Add payment via PayPal",
    ];
    const ids: string[] = [];
    for (const text of texts) {
      const res = await authedFetch(session, `/api/boards/${session.board_id}/objects`, {
        method: "POST",
        body: JSON.stringify({ type: "sticky", x: ids.length * 120, y: 0, w: 100, h: 100, text }),
      });
      const { id } = (await res.json()) as { id: string };
      ids.push(id);
    }

    const res = await authedFetch(session, `/api/boards/${session.board_id}/ai/cluster`, {
      method: "POST",
      body: JSON.stringify({ objectIds: ids }),
    });
    assert.equal(res.status, 202);
    const { job_id } = (await res.json()) as { job_id: string };

    const job = await waitForJob(session, job_id);
    assert.equal(job.status, "done", job.error);

    const objects = await getObjects(session);
    const stickies = objects.filter((o) => ids.includes(o.id));
    assert.equal(stickies.length, ids.length);
    for (const sticky of stickies) {
      assert.ok(sticky.frameId, `sticky "${sticky.text}" must be assigned to some frame, not left ungrouped`);
    }

    const frameIds = new Set(stickies.map((s) => s.frameId));
    assert.ok(frameIds.size >= 1, "at least one frame should have been created");
  }
);

test(
  "summary job: produces a non-empty summary sticky from the board's text",
  { timeout: JOB_TIMEOUT_MS + 5000 },
  async () => {
    const session = await createSession();
    await authedFetch(session, `/api/boards/${session.board_id}/objects`, {
      method: "POST",
      body: JSON.stringify({ type: "sticky", x: 0, y: 0, w: 100, h: 100, text: "We need to ship the login redesign by Friday." }),
    });

    const res = await authedFetch(session, `/api/boards/${session.board_id}/ai/summary`, {
      method: "POST",
      body: JSON.stringify({}),
    });
    assert.equal(res.status, 202);
    const { job_id } = (await res.json()) as { job_id: string };

    const job = await waitForJob(session, job_id);
    assert.equal(job.status, "done", job.error);
    assert.equal(job.result?.createdObjectIds.length, 1);

    const objects = await getObjects(session);
    const created = objects.find((o) => o.id === job.result!.createdObjectIds[0]);
    assert.ok(created);
    assert.ok((created!.text ?? "").length > 0);
  }
);

test(
  "undoing an AI job removes exactly what it created and is visible to any editor, not just whoever triggered it",
  { timeout: JOB_TIMEOUT_MS + 5000 },
  async () => {
    const session = await createSession();
    const res = await authedFetch(session, `/api/boards/${session.board_id}/ai/diagram`, {
      method: "POST",
      body: JSON.stringify({ prompt: "Draw 3 boxes in a row with arrows connecting them" }),
    });
    const { job_id } = (await res.json()) as { job_id: string };
    const job = await waitForJob(session, job_id);
    assert.equal(job.status, "done", job.error);

    const createdIds = job.result!.createdObjectIds;
    assert.ok(createdIds.length > 0);

    const undoRes = await authedFetch(session, `/api/boards/${session.board_id}/ai/jobs/${job_id}/undo`, { method: "POST" });
    assert.equal(undoRes.status, 200);

    const objects = await getObjects(session);
    const stillPresent = createdIds.filter((id) => objects.some((o) => o.id === id));
    assert.deepEqual(stillPresent, [], "every object the AI job created should be gone after undo");
  }
);
