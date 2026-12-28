import { useCallback, useEffect, useState } from "react";
import { api, ApiError } from "../lib/api";
import type { BoardMember } from "./types";

export function useBoardMembers(boardId: string): {
  members: BoardMember[];
  reload: () => Promise<void>;
  error: string | null;
} {
  const [members, setMembers] = useState<BoardMember[]>([]);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const res = await api<{ members: BoardMember[] }>(`/boards/${boardId}/members`);
      setMembers(res.members);
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load members.");
    }
  }, [boardId]);

  useEffect(() => {
    reload();
  }, [reload]);

  return { members, reload, error };
}
