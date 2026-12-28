import { useState } from "react";
import type { BoardMember, Comment } from "./types";

interface CommentsPanelProps {
  comments: Comment[];
  members: BoardMember[];
  selectedObjectId: string | null;
  canComment: boolean;
  user: { id: string; name: string };
  onAdd: (objectId: string | null, text: string) => void;
  onResolve: (id: string) => void;
}

export function CommentsPanel({ comments, members, selectedObjectId, canComment, user, onAdd, onResolve }: CommentsPanelProps) {
  const [text, setText] = useState("");

  const scoped = selectedObjectId ? comments.filter((c) => c.objectId === selectedObjectId) : comments;
  const visible = scoped.filter((c) => !c.resolved);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    onAdd(selectedObjectId, text.trim());
    setText("");
  };

  return (
    <div className="comments-panel">
      <h3>{selectedObjectId ? "Comments on selection" : "Board comments"}</h3>
      <ul className="comments-list">
        {visible.map((c) => (
          <li key={c.id}>
            <div className="comment-meta">
              <strong>{c.authorName}</strong>
              <span>{new Date(c.createdAt).toLocaleTimeString()}</span>
            </div>
            <p>{c.text}</p>
            {canComment && (
              <button className="link" onClick={() => onResolve(c.id)}>
                Resolve
              </button>
            )}
          </li>
        ))}
        {visible.length === 0 && <li className="empty">No comments yet.</li>}
      </ul>
      {canComment && (
        <form onSubmit={submit}>
          <input
            placeholder={`Comment${selectedObjectId ? " on selection" : ""}... use @name to mention`}
            value={text}
            onChange={(e) => setText(e.target.value)}
            list="mention-members"
          />
          <datalist id="mention-members">
            {members
              .filter((m) => m.id !== user.id)
              .map((m) => (
                <option key={m.id} value={`@${m.name.replace(/\s+/g, "")} `} />
              ))}
          </datalist>
          <button type="submit">Post</button>
        </form>
      )}
    </div>
  );
}
