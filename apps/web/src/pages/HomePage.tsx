import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, ApiError } from "../lib/api";
import { useAuth } from "../lib/auth";
import { colorForUser } from "../lib/colors";
import { relativeTime } from "../lib/time";
import { Logo } from "../components/Logo";

interface Workspace {
  id: string;
  name: string;
  role: string;
  board_count: number;
}

interface BoardMemberRef {
  id: string;
  name: string;
}

interface Board {
  id: string;
  name: string;
  created_at: string;
  role: string;
  members: BoardMemberRef[];
}

interface WorkspaceMember {
  id: string;
  name: string;
  email: string;
  role: string;
}

const TEMPLATES = ["Blank board", "Retro", "User journey", "System design"];

function BoardThumbnail() {
  return (
    <svg viewBox="0 0 320 160" width="100%" aria-hidden="true" className="board-thumb">
      <rect width="320" height="160" fill="var(--canvas)" />
      <circle cx="40" cy="40" r="1.5" fill="var(--canvas-dot)" />
      <circle cx="80" cy="40" r="1.5" fill="var(--canvas-dot)" />
      <circle cx="120" cy="40" r="1.5" fill="var(--canvas-dot)" />
      <circle cx="160" cy="40" r="1.5" fill="var(--canvas-dot)" />
      <circle cx="200" cy="40" r="1.5" fill="var(--canvas-dot)" />
      <circle cx="240" cy="40" r="1.5" fill="var(--canvas-dot)" />
      <circle cx="280" cy="40" r="1.5" fill="var(--canvas-dot)" />
      <circle cx="40" cy="80" r="1.5" fill="var(--canvas-dot)" />
      <circle cx="80" cy="80" r="1.5" fill="var(--canvas-dot)" />
      <circle cx="120" cy="80" r="1.5" fill="var(--canvas-dot)" />
      <circle cx="160" cy="80" r="1.5" fill="var(--canvas-dot)" />
      <circle cx="200" cy="80" r="1.5" fill="var(--canvas-dot)" />
      <circle cx="240" cy="80" r="1.5" fill="var(--canvas-dot)" />
      <circle cx="280" cy="80" r="1.5" fill="var(--canvas-dot)" />
      <circle cx="40" cy="120" r="1.5" fill="var(--canvas-dot)" />
      <circle cx="80" cy="120" r="1.5" fill="var(--canvas-dot)" />
      <circle cx="120" cy="120" r="1.5" fill="var(--canvas-dot)" />
      <circle cx="160" cy="120" r="1.5" fill="var(--canvas-dot)" />
      <circle cx="200" cy="120" r="1.5" fill="var(--canvas-dot)" />
      <circle cx="240" cy="120" r="1.5" fill="var(--canvas-dot)" />
      <circle cx="280" cy="120" r="1.5" fill="var(--canvas-dot)" />
    </svg>
  );
}

export function HomePage() {
  const { workspaceId } = useParams<{ workspaceId: string }>();
  const navigate = useNavigate();
  const { user, logout } = useAuth();

  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [workspacesLoading, setWorkspacesLoading] = useState(true);
  const [newWorkspaceOpen, setNewWorkspaceOpen] = useState(false);
  const [newWorkspaceName, setNewWorkspaceName] = useState("");

  const [boards, setBoards] = useState<Board[]>([]);
  const [boardsLoading, setBoardsLoading] = useState(true);
  const [newBoardName, setNewBoardName] = useState("");
  const [search, setSearch] = useState("");
  const [membersOpen, setMembersOpen] = useState(false);
  const [members, setMembers] = useState<WorkspaceMember[]>([]);

  const [error, setError] = useState<string | null>(null);

  const loadWorkspaces = () =>
    api<{ workspaces: Workspace[] }>("/workspaces")
      .then((res) => {
        setWorkspaces(res.workspaces);
        setError(null);
        if (!workspaceId && res.workspaces.length > 0) {
          navigate(`/workspaces/${res.workspaces[0].id}/boards`, { replace: true });
        }
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load workspaces."))
      .finally(() => setWorkspacesLoading(false));

  useEffect(() => {
    loadWorkspaces();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadBoards = () => {
    if (!workspaceId) return;
    setBoardsLoading(true);
    api<{ boards: Board[] }>(`/workspaces/${workspaceId}/boards`)
      .then((res) => {
        setBoards(res.boards);
        setError(null);
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : "Failed to load boards."))
      .finally(() => setBoardsLoading(false));
  };

  useEffect(() => {
    loadBoards();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspaceId]);

  const deleteWorkspace = async (id: string, name: string) => {
    if (!confirm(`Delete workspace "${name}" and all its boards? This can't be undone.`)) return;
    try {
      await api(`/workspaces/${id}`, { method: "DELETE" });
      if (id === workspaceId) navigate("/workspaces", { replace: true });
      await loadWorkspaces();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to delete workspace.");
    }
  };

  const deleteBoard = async (id: string, name: string) => {
    if (!confirm(`Delete board "${name}"? This can't be undone.`)) return;
    try {
      await api(`/boards/${id}`, { method: "DELETE" });
      await loadBoards();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to delete board.");
    }
  };

  const createWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newWorkspaceName.trim()) return;
    try {
      const res = await api<{ id: string }>("/workspaces", {
        method: "POST",
        body: JSON.stringify({ name: newWorkspaceName }),
      });
      setNewWorkspaceName("");
      setNewWorkspaceOpen(false);
      await loadWorkspaces();
      navigate(`/workspaces/${res.id}/boards`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to create workspace.");
    }
  };

  const createBoard = async (name: string) => {
    if (!workspaceId || !name.trim()) return;
    try {
      const res = await api<{ id: string }>(`/workspaces/${workspaceId}/boards`, {
        method: "POST",
        body: JSON.stringify({ name }),
      });
      setNewBoardName("");
      await loadBoards();
      navigate(`/boards/${res.id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to create board.");
    }
  };

  const openMembers = async () => {
    if (!workspaceId) return;
    setMembersOpen(true);
    try {
      const res = await api<{ members: WorkspaceMember[] }>(`/workspaces/${workspaceId}/members`);
      setMembers(res.members);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load members.");
    }
  };

  const activeWorkspace = workspaces.find((w) => w.id === workspaceId);
  const filteredBoards = useMemo(
    () => boards.filter((b) => b.name.toLowerCase().includes(search.trim().toLowerCase())),
    [boards, search]
  );

  return (
    <div className="home-layout">
      <aside className="home-sidebar">
        <div className="home-brand">
          <Logo />
          Mirro
        </div>
        <nav aria-label="Workspaces" className="home-workspace-nav">
          <div className="home-nav-label">Workspaces</div>
          {workspacesLoading ? (
            <p className="empty-state">Loading...</p>
          ) : (
            workspaces.map((w) => (
              <div key={w.id} className="home-workspace-row">
                <Link
                  to={`/workspaces/${w.id}/boards`}
                  className={`home-workspace-link ${w.id === workspaceId ? "active" : ""}`}
                >
                  <span>{w.name}</span>
                  <span className="home-workspace-count">{w.board_count}</span>
                </Link>
                {w.role === "owner" && (
                  <button
                    type="button"
                    className="home-workspace-delete"
                    aria-label={`Delete workspace ${w.name}`}
                    title="Delete workspace"
                    onClick={() => deleteWorkspace(w.id, w.name)}
                  >
                    ×
                  </button>
                )}
              </div>
            ))
          )}
          <button type="button" className="home-new-workspace-btn" onClick={() => setNewWorkspaceOpen(true)}>
            New workspace
          </button>
          {newWorkspaceOpen && (
            <form className="home-new-workspace-form" onSubmit={createWorkspace}>
              <input
                autoFocus
                placeholder="Workspace name"
                value={newWorkspaceName}
                onChange={(e) => setNewWorkspaceName(e.target.value)}
              />
              <div className="home-new-workspace-actions">
                <button type="submit">Create</button>
                <button type="button" className="link" onClick={() => setNewWorkspaceOpen(false)}>
                  Cancel
                </button>
              </div>
            </form>
          )}
        </nav>
        <div className="home-user-row">
          <span>{user?.name}</span>
          <button onClick={logout}>Log out</button>
        </div>
      </aside>

      <main className="home-main">
        <header className="home-header">
          <h1>{activeWorkspace?.name ?? "Workspaces"}</h1>
          <label className="visually-hidden" htmlFor="find-board">
            Find a board
          </label>
          <input
            id="find-board"
            type="search"
            placeholder="Find a board"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="home-search"
          />
          <button type="button" onClick={openMembers} disabled={!workspaceId}>
            Members
          </button>
          <button
            type="button"
            className="home-new-board-btn"
            onClick={() => createBoard(newBoardName || "Untitled board")}
            disabled={!workspaceId}
          >
            New board
          </button>
        </header>

        {error && <p className="form-error">{error}</p>}

        {workspaceId && (
          <>
            <section aria-label="Start a new board" className="home-template-grid">
              {TEMPLATES.map((t) => (
                <button key={t} type="button" className="home-template-card" onClick={() => createBoard(t)}>
                  <span className="home-template-thumb">
                    <BoardThumbnail />
                  </span>
                  {t}
                </button>
              ))}
            </section>

            <section className="home-recent-section">
              <h2>Recent boards</h2>
              {boardsLoading ? (
                <p className="empty-state">Loading boards...</p>
              ) : filteredBoards.length === 0 ? (
                <p className="empty-state">No boards yet — create one above to get started.</p>
              ) : (
                <div className="home-board-grid">
                  {filteredBoards.map((b) => (
                    <div key={b.id} className="home-board-card-wrap">
                      <Link to={`/boards/${b.id}`} className="home-board-card">
                        <BoardThumbnail />
                        <span className="home-board-card-body">
                          <strong>{b.name}</strong>
                          <span className="home-board-card-meta">
                            <span>
                              {b.role}, {relativeTime(b.created_at)}
                            </span>
                            <span className="avatar-stack">
                              {b.members.slice(0, 3).map((m) => (
                                <span key={m.id} className="avatar" style={{ background: colorForUser(m.id) }}>
                                  {m.name.charAt(0).toUpperCase()}
                                </span>
                              ))}
                            </span>
                          </span>
                        </span>
                      </Link>
                      {b.role === "owner" && (
                        <button
                          type="button"
                          className="home-board-delete"
                          aria-label={`Delete board ${b.name}`}
                          title="Delete board"
                          onClick={() => deleteBoard(b.id, b.name)}
                        >
                          ×
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </main>

      {membersOpen && (
        <div className="share-dialog-backdrop" onClick={() => setMembersOpen(false)}>
          <div className="share-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="share-dialog-header">
              <h2>Workspace members</h2>
              <button className="share-dialog-close" onClick={() => setMembersOpen(false)} aria-label="Close">
                ×
              </button>
            </div>
            <ul className="list">
              {members.map((m) => (
                <li key={m.id} className="share-member-row">
                  <span className="share-member-info">
                    <span className="avatar" style={{ background: colorForUser(m.id) }}>
                      {m.name.charAt(0).toUpperCase()}
                    </span>
                    <span>
                      <strong>{m.name}</strong>
                      <br />
                      <small>{m.email}</small>
                    </span>
                  </span>
                  <span className="role-badge">{m.role}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
