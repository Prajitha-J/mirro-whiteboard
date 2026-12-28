import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useBoardDoc } from "../yjs/useBoardDoc";
import { useObjects } from "../canvas/useObjects";
import { useComments } from "../canvas/useComments";
import { useBoardMembers } from "../canvas/useBoardMembers";
import { useNotifications } from "../canvas/useNotifications";
import { BoardCanvas, type ExportState } from "../canvas/BoardCanvas";
import { Toolbar, type Tool } from "../canvas/Toolbar";
import { CommentsPanel } from "../canvas/CommentsPanel";
import { AiPanel } from "../canvas/AiPanel";
import { HistoryPanel } from "../canvas/HistoryPanel";
import { ShareDialog } from "../canvas/ShareDialog";
import { Logo } from "../components/Logo";
import { api, ApiError } from "../lib/api";
import { useAuth } from "../lib/auth";
import { colorForUser } from "../lib/colors";

interface BoardInfo {
  board: { id: string; name: string; workspace_name: string };
  role: "owner" | "editor" | "commenter" | "viewer";
}

type SidebarTab = "comments" | "ai" | "history";

const STATUS_TEXT: Record<string, string> = {
  connected: "Saved",
  connecting: "Connecting",
  disconnected: "Offline",
};

export function BoardEditorPage() {
  const { boardId } = useParams<{ boardId: string }>();
  const { user } = useAuth();
  const { doc, provider, undoManager, status, ready, error: docError } = useBoardDoc(boardId!);
  const objectsApi = useObjects(doc);
  const { members, reload: reloadMembers } = useBoardMembers(boardId!);
  const { comments, addComment, resolveComment } = useComments(doc, members);
  const { unreadCount, markAllSeen } = useNotifications(boardId!, comments, user!.id);
  const [tool, setTool] = useState<Tool>("select");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [info, setInfo] = useState<BoardInfo | null>(null);
  const [infoError, setInfoError] = useState<string | null>(null);
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>("comments");
  const [shareOpen, setShareOpen] = useState(false);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [exportState, setExportState] = useState<ExportState | null>(null);

  useEffect(() => {
    setInfo(null);
    setInfoError(null);
    api<BoardInfo>(`/boards/${boardId}`)
      .then(setInfo)
      .catch((err) => setInfoError(err instanceof ApiError ? err.message : "Failed to load board."));
  }, [boardId]);

  const canEdit = info?.role === "owner" || info?.role === "editor";
  const canComment = canEdit || info?.role === "commenter";
  const isOwner = info?.role === "owner";

  const userColor = useMemo(() => colorForUser(user!.id), [user]);

  useEffect(() => {
    if (!undoManager) return;
    const sync = () => {
      setCanUndo(undoManager.undoStack.length > 0);
      setCanRedo(undoManager.redoStack.length > 0);
    };
    sync();
    undoManager.on("stack-item-added", sync);
    undoManager.on("stack-item-popped", sync);
    return () => {
      undoManager.off("stack-item-added", sync);
      undoManager.off("stack-item-popped", sync);
    };
  }, [undoManager]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const typingInInput = ["INPUT", "TEXTAREA"].includes((e.target as HTMLElement)?.tagName);
      if (typingInInput) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !e.shiftKey) {
        e.preventDefault();
        undoManager?.undo();
      } else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === "y" || (e.key.toLowerCase() === "z" && e.shiftKey))) {
        e.preventDefault();
        undoManager?.redo();
      } else if (e.key === "Delete" || e.key === "Backspace") {
        if (selectedIds.length > 0 && canEdit) {
          objectsApi.deleteObjects(selectedIds);
          setSelectedIds([]);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [undoManager, selectedIds, canEdit, objectsApi]);

  if (infoError || docError) {
    return (
      <div className="page page-error">
        <p>{infoError ?? docError}</p>
        <Link to="/workspaces">Back to workspaces</Link>
      </div>
    );
  }

  if (!ready || !info) {
    return <div className="page">Loading board...</div>;
  }

  const avatars = members.slice(0, 4);
  const overflowCount = Math.max(0, members.length - avatars.length);

  return (
    <div className="board-editor">
      <header className="board-header">
        <Link to="/workspaces" aria-label="All boards">
          <Logo />
        </Link>
        <div className="breadcrumb">
          <span className="workspace-name">{info.board.workspace_name}</span>
          <span aria-hidden="true" className="workspace-name">
            /
          </span>
          <strong className="board-name">{info.board.name}</strong>
        </div>
        <div className="status-dot-row">
          <span aria-hidden="true" className={`status-dot status-${status}`} />
          <span>{STATUS_TEXT[status] ?? status}</span>
        </div>
        <span className="role-badge">{info.role}</span>
        <div className="header-spacer" />
        <div className="avatar-stack" role="img" aria-label={`Here now: ${members.map((m) => m.name).join(", ")}`}>
          {avatars.map((m) => (
            <span key={m.id} className="avatar" style={{ background: colorForUser(m.id) }}>
              {m.name.charAt(0).toUpperCase()}
            </span>
          ))}
          {overflowCount > 0 && <span className="avatar overflow">+{overflowCount}</span>}
        </div>
        <nav aria-label="Board" className="board-nav">
          <button
            className={sidebarTab === "comments" ? "active" : ""}
            onClick={() => {
              setSidebarTab("comments");
              markAllSeen();
            }}
          >
            Comments {unreadCount > 0 ? `(${unreadCount})` : ""}
          </button>
          <button className={sidebarTab === "history" ? "active" : ""} onClick={() => setSidebarTab("history")}>
            History
          </button>
          <button className="share-btn" onClick={() => setShareOpen(true)}>
            Share
          </button>
        </nav>
      </header>
      <div className="board-body">
        <div className="canvas-area">
          <Toolbar
            tool={tool}
            onToolChange={setTool}
            onUndo={() => undoManager?.undo()}
            onRedo={() => undoManager?.redo()}
            onDelete={() => {
              objectsApi.deleteObjects(selectedIds);
              setSelectedIds([]);
            }}
            hasSelection={selectedIds.length > 0}
            canUndo={canUndo}
            canRedo={canRedo}
          />
          <BoardCanvas
            boardId={boardId!}
            objectsApi={objectsApi}
            awareness={provider?.awareness ?? null}
            tool={tool}
            onToolChange={setTool}
            canEdit={Boolean(canEdit)}
            user={{ id: user!.id, name: user!.name, color: userColor }}
            selectedIds={selectedIds}
            onSelectionChange={setSelectedIds}
            onExportStateChange={setExportState}
          />
        </div>
        <div className="sidebar">
          <div className="sidebar-tabs">
            <button className={sidebarTab === "comments" ? "active" : ""} onClick={() => setSidebarTab("comments")}>
              Comments
            </button>
            <button className={sidebarTab === "ai" ? "active" : ""} onClick={() => setSidebarTab("ai")}>
              Facilitator
            </button>
            <button className={sidebarTab === "history" ? "active" : ""} onClick={() => setSidebarTab("history")}>
              History
            </button>
          </div>
          {sidebarTab === "comments" && (
            <CommentsPanel
              comments={comments}
              members={members}
              selectedObjectId={selectedIds[0] ?? null}
              canComment={Boolean(canComment)}
              user={{ id: user!.id, name: user!.name }}
              onAdd={(objectId, text) => addComment(objectId, text, { id: user!.id, name: user!.name })}
              onResolve={resolveComment}
            />
          )}
          {sidebarTab === "ai" && <AiPanel boardId={boardId!} canEdit={Boolean(canEdit)} selectedIds={selectedIds} />}
          {sidebarTab === "history" && <HistoryPanel boardId={boardId!} canRestore={Boolean(canEdit)} />}
        </div>
      </div>
      {shareOpen && exportState && (
        <ShareDialog
          boardId={boardId!}
          isOwner={Boolean(isOwner)}
          members={members}
          currentUserId={user!.id}
          onReloadMembers={reloadMembers}
          onClose={() => setShareOpen(false)}
          onExportPng={exportState.exportPng}
          onExportSvg={exportState.exportSvg}
          exporting={exportState.exporting}
          exportUrl={exportState.exportUrl}
          exportError={exportState.exportError}
        />
      )}
    </div>
  );
}
