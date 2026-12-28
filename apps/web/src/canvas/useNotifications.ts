import { useCallback, useEffect, useState } from "react";
import type { Comment } from "./types";

function storageKey(boardId: string): string {
  return `mirro_seen_comments_${boardId}`;
}

function loadSeen(boardId: string): Set<string> {
  try {
    const raw = localStorage.getItem(storageKey(boardId));
    return new Set(raw ? (JSON.parse(raw) as string[]) : []);
  } catch {
    return new Set();
  }
}

export function useNotifications(boardId: string, comments: Comment[], userId: string) {
  const [seen, setSeen] = useState<Set<string>>(() => loadSeen(boardId));

  useEffect(() => {
    setSeen(loadSeen(boardId));
  }, [boardId]);

  const mentions = comments.filter((c) => c.mentionedUserIds.includes(userId));
  const unread = mentions.filter((c) => !seen.has(c.id));

  const markAllSeen = useCallback(() => {
    const next = new Set(seen);
    for (const m of mentions) next.add(m.id);
    setSeen(next);
    localStorage.setItem(storageKey(boardId), JSON.stringify(Array.from(next)));
  }, [boardId, mentions, seen]);

  return { unreadCount: unread.length, markAllSeen };
}
