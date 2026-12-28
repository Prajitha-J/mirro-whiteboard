import type { ObjectType } from "./types";

export type Tool = "select" | ObjectType;

function Icon({ path }: { path: string }) {
  return (
    <svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={path} />
    </svg>
  );
}

const ICONS: Record<Tool, string> = {
  select: "M5 3l12 7-5.2 1.6L9.4 17z",
  sticky: "M4 4h14v9l-5 5H4zM18 13h-5v5",
  rect: "M3.5 5.5h15v11h-15z",
  ellipse: "M11 5c4.4 0 8 2.7 8 6s-3.6 6-8 6-8-2.7-8-6 3.6-6 8-6z",
  text: "M4 6V4h14v2M11 4v14M8.5 18h5",
  connector: "M3 17h6V6h9M15 3l3 3-3 3",
  frame: "M6 2v18M16 2v18M2 6h18M2 16h18",
};

const TOOLS: { tool: Tool; label: string }[] = [
  { tool: "select", label: "Select and move" },
  { tool: "sticky", label: "Sticky note" },
  { tool: "rect", label: "Rectangle" },
  { tool: "ellipse", label: "Ellipse" },
  { tool: "text", label: "Text" },
  { tool: "connector", label: "Connector" },
  { tool: "frame", label: "Frame" },
];

interface ToolbarProps {
  tool: Tool;
  onToolChange: (tool: Tool) => void;
  onUndo: () => void;
  onRedo: () => void;
  onDelete: () => void;
  hasSelection: boolean;
  canUndo: boolean;
  canRedo: boolean;
}

export function Toolbar({ tool, onToolChange, onUndo, onRedo, onDelete, hasSelection, canUndo, canRedo }: ToolbarProps) {
  return (
    <div role="toolbar" aria-label="Drawing tools" aria-orientation="vertical" className="toolbar-rail">
      {TOOLS.map((t) => (
        <button
          key={t.tool}
          type="button"
          aria-label={t.label}
          title={t.label}
          className={`tool-btn ${tool === t.tool ? "active" : ""}`}
          onClick={() => onToolChange(t.tool)}
        >
          <Icon path={ICONS[t.tool]} />
        </button>
      ))}
      <span className="toolbar-divider" />
      <button type="button" aria-label="Undo my last edit" title="Undo my last edit" className="tool-btn" onClick={onUndo} disabled={!canUndo}>
        <Icon path="M7 4L3 8l4 4M3 8h10a5 5 0 0 1 0 10H8" />
      </button>
      <button type="button" aria-label="Redo" title="Redo" className="tool-btn" onClick={onRedo} disabled={!canRedo}>
        <Icon path="M15 4l4 4-4 4M19 8H9a5 5 0 0 0 0 10h5" />
      </button>
      <button type="button" aria-label="Delete selection" title="Delete" className="tool-btn" onClick={onDelete} disabled={!hasSelection}>
        <Icon path="M5 7h14 M9 7V5h6v2 M7 7l1 13h8l1-13" />
      </button>
    </div>
  );
}
