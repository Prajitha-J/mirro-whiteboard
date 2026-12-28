import { useEffect, useState } from "react";
import { api, ApiError } from "../lib/api";

interface Snapshot {
  version: number;
  created_by: string | null;
  created_at: string;
}

interface HistoryPanelProps {
  boardId: string;
  canRestore: boolean;
}

export function HistoryPanel({ boardId, canRestore }: HistoryPanelProps) {
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
  const [restoring, setRestoring] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    setError(null);
    api<{ snapshots: Snapshot[] }>(`/boards/${boardId}/history`)
      .then((res) => setSnapshots(res.snapshots))
      .catch((err) => setError(err instanceof ApiError ? err.message : "Could not load history"));
  };

  useEffect(() => {
    load();
  }, [boardId]);

  const restore = async (version: number) => {
    setRestoring(version);
    setError(null);
    try {
      await api(`/boards/${boardId}/history/${version}/restore`, { method: "POST" });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Restore failed");
    } finally {
      setRestoring(null);
    }
  };

  return (
    <div className="history-panel">
      <h3>Version history</h3>
      <button className="link" onClick={load}>
        Refresh
      </button>
      {error && <div className="ai-status error">{error}</div>}
      <ul className="comments-list">
        {snapshots.map((s) => (
          <li key={s.version}>
            <div className="comment-meta">
              <strong>Version {s.version}</strong>
              <span>{new Date(s.created_at).toLocaleString()}</span>
            </div>
            {canRestore && (
              <button disabled={restoring === s.version} onClick={() => restore(s.version)}>
                {restoring === s.version ? "Restoring..." : "Restore"}
              </button>
            )}
          </li>
        ))}
        {snapshots.length === 0 && <li className="empty">No snapshots yet.</li>}
      </ul>
    </div>
  );
}
