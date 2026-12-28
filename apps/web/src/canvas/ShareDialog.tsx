import { useEffect, useState } from "react";
import { api, ApiError } from "../lib/api";
import { colorForUser } from "../lib/colors";
import type { BoardMember } from "./types";

type Role = "owner" | "editor" | "commenter" | "viewer";

interface ShareLink {
  token: string;
  role: "editor" | "commenter" | "viewer";
}

interface ShareDialogProps {
  boardId: string;
  isOwner: boolean;
  members: BoardMember[];
  currentUserId: string;
  onReloadMembers: () => Promise<void>;
  onClose: () => void;
  onExportPng: () => void;
  onExportSvg: () => void;
  exporting: boolean;
  exportUrl: string | null;
  exportError: string | null;
}

export function ShareDialog({
  boardId,
  isOwner,
  members,
  currentUserId,
  onReloadMembers,
  onClose,
  onExportPng,
  onExportSvg,
  exporting,
  exportUrl,
  exportError,
}: ShareDialogProps) {
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"editor" | "commenter" | "viewer">("editor");
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviting, setInviting] = useState(false);

  const [link, setLink] = useState<ShareLink | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [linkBusy, setLinkBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isOwner) return;
    api<{ link: ShareLink | null }>(`/boards/${boardId}/share-links/active`)
      .then((res) => setLink(res.link))
      .catch((err) => setLinkError(err instanceof ApiError ? err.message : "Failed to load share link."));
  }, [boardId, isOwner]);

  const invite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    setInviting(true);
    setInviteError(null);
    try {
      await api(`/boards/${boardId}/invite`, {
        method: "POST",
        body: JSON.stringify({ email: inviteEmail.trim(), role: inviteRole }),
      });
      setInviteEmail("");
      await onReloadMembers();
    } catch (err) {
      setInviteError(err instanceof ApiError ? err.message : "Could not send that invite.");
    } finally {
      setInviting(false);
    }
  };

  const changeMemberRole = async (userId: string, role: Role) => {
    try {
      await api(`/boards/${boardId}/members/${userId}`, { method: "PATCH", body: JSON.stringify({ role }) });
      await onReloadMembers();
    } catch (err) {
      setInviteError(err instanceof ApiError ? err.message : "Could not update that role.");
    }
  };

  const changeLinkRole = async (value: string) => {
    setLinkBusy(true);
    setLinkError(null);
    try {
      if (value === "off") {
        await api(`/boards/${boardId}/share-links/active`, { method: "DELETE" });
        setLink(null);
      } else {
        const role = value as "editor" | "commenter" | "viewer";
        const res = await api<ShareLink>(`/boards/${boardId}/share-links`, {
          method: "POST",
          body: JSON.stringify({ role }),
        });
        setLink(res);
      }
    } catch (err) {
      setLinkError(err instanceof ApiError ? err.message : "Could not update the share link.");
    } finally {
      setLinkBusy(false);
    }
  };

  const copyLink = () => {
    if (!link) return;
    const url = `${location.origin}/join/${link.token}`;
    navigator.clipboard.writeText(url).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  return (
    <div className="share-dialog-backdrop" onClick={onClose}>
      <section
        role="dialog"
        aria-label="Share this board"
        className="share-dialog"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="share-dialog-header">
          <h2>Share this board</h2>
          <button type="button" aria-label="Close" className="share-dialog-close" onClick={onClose}>
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M3 3l12 12M15 3L3 15" />
            </svg>
          </button>
        </div>

        {isOwner && (
          <>
            <form className="share-invite-row" onSubmit={invite}>
              <label htmlFor="invite-email" style={{ position: "absolute", width: 1, height: 1, overflow: "hidden" }}>
                Email
              </label>
              <input
                id="invite-email"
                type="email"
                placeholder="Email addresses"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
              />
              <select
                aria-label="Role for new people"
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as typeof inviteRole)}
              >
                <option value="editor">Editor</option>
                <option value="commenter">Commenter</option>
                <option value="viewer">Viewer</option>
              </select>
              <button type="submit" disabled={inviting}>
                Invite
              </button>
            </form>
            {inviteError && <p className="error">{inviteError}</p>}

            <div>
              {members.map((m) => (
                <div key={m.id} className="share-member-row">
                  <span aria-hidden="true" className="avatar" style={{ background: colorForUser(m.id) }}>
                    {m.name.charAt(0).toUpperCase()}
                  </span>
                  <span className="share-member-info">
                    <strong>
                      {m.name}
                      {m.id === currentUserId ? " (you)" : ""}
                    </strong>
                    <br />
                    <span>{m.email}</span>
                  </span>
                  {m.role === "owner" ? (
                    <span style={{ paddingRight: 12 }}>Owner</span>
                  ) : (
                    <select value={m.role} onChange={(e) => changeMemberRole(m.id, e.target.value as Role)} aria-label={`Role for ${m.name}`}>
                      <option value="editor">Editor</option>
                      <option value="commenter">Commenter</option>
                      <option value="viewer">Viewer</option>
                    </select>
                  )}
                </div>
              ))}
            </div>

            <div className="share-link-box">
              <div className="share-link-row">
                <span>
                  <strong>Share link</strong>
                  <br />
                  <span style={{ color: "var(--text-2)" }}>Anyone with the link gets this role</span>
                </span>
                <select
                  aria-label="Role for the share link"
                  value={link?.role ?? "off"}
                  onChange={(e) => changeLinkRole(e.target.value)}
                  disabled={linkBusy}
                >
                  <option value="off">Off</option>
                  <option value="editor">Editor</option>
                  <option value="commenter">Commenter</option>
                  <option value="viewer">Viewer</option>
                </select>
                <button type="button" onClick={copyLink} disabled={!link}>
                  {copied ? "Copied" : "Copy link"}
                </button>
              </div>
              {linkError && <p className="error">{linkError}</p>}
              <span style={{ color: "var(--text-2)" }}>Turning the link off removes access for people who joined through it.</span>
            </div>
          </>
        )}

        <div className="share-export-row">
          <strong>Export board</strong>
          <button type="button" onClick={onExportPng} disabled={exporting}>
            PNG
          </button>
          <button type="button" onClick={onExportSvg} disabled={exporting}>
            SVG
          </button>
        </div>
        {exportUrl && (
          <a href={exportUrl} target="_blank" rel="noreferrer">
            Download (expires in 3h)
          </a>
        )}
        {exportError && <p className="error">{exportError}</p>}
      </section>
    </div>
  );
}
