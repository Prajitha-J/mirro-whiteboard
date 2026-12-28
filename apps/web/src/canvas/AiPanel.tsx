import { useEffect, useRef, useState } from "react";
import { api, ApiError } from "../lib/api";

interface AiJob {
  id: string;
  type: "cluster" | "diagram" | "summary";
  status: "queued" | "running" | "done" | "error" | "undone";
  progress: number;
  error: string | null;
}

interface AiPanelProps {
  boardId: string;
  canEdit: boolean;
  selectedIds: string[];
}

export function AiPanel({ boardId, canEdit, selectedIds }: AiPanelProps) {
  const [prompt, setPrompt] = useState("");
  const [job, setJob] = useState<AiJob | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const pollRef = useRef<number | null>(null);

  useEffect(() => {
    if (!job || job.status === "done" || job.status === "error" || job.status === "undone") {
      if (pollRef.current) window.clearInterval(pollRef.current);
      return;
    }
    pollRef.current = window.setInterval(async () => {
      try {
        const res = await api<{ job: AiJob }>(`/boards/${boardId}/ai/jobs/${job.id}`);
        setJob(res.job);
      } catch (err) {
        setActionError(err instanceof ApiError ? err.message : "Lost track of that job");
        if (pollRef.current) window.clearInterval(pollRef.current);
      }
    }, 1200);
    return () => {
      if (pollRef.current) window.clearInterval(pollRef.current);
    };
  }, [job, boardId]);

  const start = async (type: AiJob["type"], payload: Record<string, unknown>) => {
    setActionError(null);
    try {
      const res = await api<{ job_id: string }>(`/boards/${boardId}/ai/${type}`, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      setJob({ id: res.job_id, type, status: "queued", progress: 0, error: null });
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : "Could not start the AI job");
    }
  };

  const undo = async () => {
    if (!job) return;
    setActionError(null);
    try {
      await api(`/boards/${boardId}/ai/jobs/${job.id}/undo`, { method: "POST" });
      setJob({ ...job, status: "undone" });
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : "Could not undo that job");
    }
  };

  if (!canEdit) return null;

  const busy = job !== null && job.status !== "done" && job.status !== "error" && job.status !== "undone";

  return (
    <div className="ai-panel">
      <h3>AI facilitator</h3>
      <div className="ai-row">
        <input
          placeholder="Describe a diagram, e.g. architecture of a URL shortener"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          disabled={busy}
        />
        <button disabled={busy || !prompt.trim()} onClick={() => start("diagram", { prompt })}>
          Draw diagram
        </button>
      </div>
      <div className="ai-row">
        <button disabled={busy} onClick={() => start("summary", {})}>
          Summarize board
        </button>
        <button disabled={busy || selectedIds.length === 0} onClick={() => start("cluster", { objectIds: selectedIds })}>
          Cluster selected ({selectedIds.length})
        </button>
      </div>
      {actionError && <div className="ai-status error">{actionError}</div>}
      {job && (
        <div className="ai-status">
          <span>
            {job.type} - {job.status}
            {busy ? "..." : ""}
          </span>
          {job.status === "error" && <span className="error">{job.error}</span>}
          {job.status === "done" && (
            <button className="link" onClick={undo}>
              Undo
            </button>
          )}
        </div>
      )}
    </div>
  );
}
