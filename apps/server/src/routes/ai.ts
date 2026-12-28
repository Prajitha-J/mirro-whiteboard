import { Router } from "express";
import { requireAuth, requireBoardRole } from "../auth/middleware.js";
import { asyncHandler } from "../lib/asyncHandler.js";
import { startAiJob, getAiJob, undoAiJob } from "../ai/jobs.js";

export const aiRouter = Router();

aiRouter.use(requireAuth);

const JOB_TYPES = ["cluster", "diagram", "summary"] as const;

aiRouter.post(
  "/boards/:boardId/ai/:type",
  requireBoardRole(["owner", "editor"]),
  asyncHandler(async (req, res) => {
    const type = req.params.type as (typeof JOB_TYPES)[number];
    if (!JOB_TYPES.includes(type)) {
      res.status(400).json({ error: `type must be one of ${JOB_TYPES.join(", ")}` });
      return;
    }
    const { prompt, objectIds } = req.body as { prompt?: string; objectIds?: string[] };
    if (type === "diagram" && !prompt) {
      res.status(400).json({ error: "prompt is required for a diagram job" });
      return;
    }
    if (type === "cluster" && (!objectIds || objectIds.length === 0)) {
      res.status(400).json({ error: "objectIds is required for a cluster job" });
      return;
    }
    const jobId = await startAiJob(req.params.boardId, type, req.user!.sub, { prompt, objectIds });
    res.status(202).json({ job_id: jobId });
  })
);

aiRouter.get(
  "/boards/:boardId/ai/jobs/:jobId",
  requireBoardRole(["owner", "editor", "commenter", "viewer"]),
  asyncHandler(async (req, res) => {
    const job = await getAiJob(req.params.jobId);
    if (!job || job.board_id !== req.params.boardId) {
      res.status(404).json({ error: "Job not found" });
      return;
    }
    res.json({ job });
  })
);

aiRouter.post(
  "/boards/:boardId/ai/jobs/:jobId/undo",
  requireBoardRole(["owner", "editor"]),
  asyncHandler(async (req, res) => {
    await undoAiJob(req.params.boardId, req.params.jobId, req.user!.sub);
    res.json({ undone: true });
  })
);
