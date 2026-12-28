import { useCallback, useEffect, useState } from "react";
import * as Y from "yjs";
import type { BoardMember, Comment } from "./types";

function parseMentions(text: string, members: BoardMember[]): string[] {
  const mentioned: string[] = [];
  for (const member of members) {
    const handle = `@${member.name.replace(/\s+/g, "")}`;
    if (text.toLowerCase().includes(handle.toLowerCase())) {
      mentioned.push(member.id);
    }
  }
  return mentioned;
}

export function useComments(doc: Y.Doc, members: BoardMember[]) {
  const commentsArray = doc.getArray<Comment>("comments");
  const [comments, setComments] = useState<Comment[]>(() => commentsArray.toArray());

  useEffect(() => {
    const sync = () => setComments(commentsArray.toArray());
    sync();
    commentsArray.observe(sync);
    return () => commentsArray.unobserve(sync);
  }, [commentsArray]);

  const addComment = useCallback(
    (objectId: string | null, text: string, author: { id: string; name: string }) => {
      const comment: Comment = {
        id: crypto.randomUUID(),
        objectId,
        authorId: author.id,
        authorName: author.name,
        text,
        mentionedUserIds: parseMentions(text, members),
        createdAt: Date.now(),
        resolved: false,
      };
      doc.transact(() => {
        commentsArray.push([comment]);
      });
    },
    [doc, commentsArray, members]
  );

  const resolveComment = useCallback(
    (id: string) => {
      const index = commentsArray.toArray().findIndex((c) => c.id === id);
      if (index === -1) return;
      doc.transact(() => {
        const current = commentsArray.get(index);
        commentsArray.delete(index, 1);
        commentsArray.insert(index, [{ ...current, resolved: true }]);
      });
    },
    [doc, commentsArray]
  );

  return { comments, addComment, resolveComment };
}
