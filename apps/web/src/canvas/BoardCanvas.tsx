import { useEffect, useRef, useState } from "react";
import { Stage, Layer, Rect, Ellipse, Text, Line, Transformer, Group, Circle } from "react-konva";
import type Konva from "konva";
import type { Awareness } from "y-protocols/awareness.js";
import { useAwareness } from "./useAwareness";
import type { BoardObject } from "./types";
import type { Tool } from "./Toolbar";
import type { useObjects } from "./useObjects";
import { api } from "../lib/api";

export interface ExportState {
  exportPng: () => void;
  exportSvg: () => void;
  exporting: boolean;
  exportUrl: string | null;
  exportError: string | null;
}

interface BoardCanvasProps {
  boardId: string;
  objectsApi: ReturnType<typeof useObjects>;
  awareness: Awareness | null;
  tool: Tool;
  onToolChange: (tool: Tool) => void;
  canEdit: boolean;
  user: { id: string; name: string; color: string };
  onSelectionChange: (ids: string[]) => void;
  selectedIds: string[];
  onExportStateChange: (state: ExportState) => void;
}

const STICKY_DEFAULT = { w: 128, h: 128 };
const SHAPE_DEFAULT = { w: 140, h: 100 };
const STICKY_COLORS = ["#eed8d6", "#d3e5d8", "#f4e9bf", "#d2dfec"];

export function BoardCanvas({
  boardId,
  objectsApi,
  awareness,
  tool,
  onToolChange,
  canEdit,
  user,
  onSelectionChange,
  selectedIds,
  onExportStateChange,
}: BoardCanvasProps) {
  const { objects, createObject, updateObject } = objectsApi;
  const cursors = useAwareness(awareness);
  const containerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<Konva.Stage>(null);
  const transformerRef = useRef<Konva.Transformer>(null);
  const [scale, setScale] = useState(1);
  const [stagePos, setStagePos] = useState({ x: 0, y: 0 });
  const [size, setSize] = useState({ width: 800, height: 600 });
  const [connectorFirstId, setConnectorFirstId] = useState<string | null>(null);
  const [exportUrl, setExportUrl] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingValue, setEditingValue] = useState("");

  const runExport = async (run: () => Promise<{ url: string }>) => {
    setExporting(true);
    setExportError(null);
    setExportUrl(null);
    try {
      const res = await run();
      setExportUrl(res.url);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : "Export failed");
    } finally {
      setExporting(false);
    }
  };

  const exportPng = () =>
    runExport(() => {
      const stage = stageRef.current;
      if (!stage) throw new Error("Canvas not ready yet");
      const dataUrl = stage.toDataURL({ pixelRatio: 2 });
      return api<{ url: string }>(`/boards/${boardId}/export/png`, {
        method: "POST",
        body: JSON.stringify({ dataUrl }),
      });
    });

  const exportSvg = () => runExport(() => api<{ url: string }>(`/boards/${boardId}/export/svg`, { method: "POST", body: "{}" }));

  useEffect(() => {
    onExportStateChange({ exportPng, exportSvg, exporting, exportUrl, exportError });
  }, [exporting, exportUrl, exportError]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) setSize({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!transformerRef.current || !stageRef.current) return;
    const nodes = selectedIds
      .map((id) => stageRef.current!.findOne(`#shape-${id}`))
      .filter((n): n is Konva.Node => Boolean(n));
    transformerRef.current.nodes(nodes);
    transformerRef.current.getLayer()?.batchDraw();
  }, [selectedIds, objects]);

  const toWorld = (point: { x: number; y: number }) => ({
    x: (point.x - stagePos.x) / scale,
    y: (point.y - stagePos.y) / scale,
  });

  const handleWheel = (e: Konva.KonvaEventObject<WheelEvent>) => {
    e.evt.preventDefault();
    const stage = stageRef.current;
    if (!stage) return;
    const pointer = stage.getPointerPosition();
    if (!pointer) return;
    zoomAt(pointer, e.evt.deltaY > 0 ? 0.92 : 1.08);
  };

  const zoomAt = (point: { x: number; y: number }, factor: number) => {
    const oldScale = scale;
    const newScale = Math.min(4, Math.max(0.1, oldScale * factor));
    const worldPoint = { x: (point.x - stagePos.x) / oldScale, y: (point.y - stagePos.y) / oldScale };
    setScale(newScale);
    setStagePos({ x: point.x - worldPoint.x * newScale, y: point.y - worldPoint.y * newScale });
  };

  const zoomBy = (factor: number) => zoomAt({ x: size.width / 2, y: size.height / 2 }, factor);
  const resetView = () => {
    setScale(1);
    setStagePos({ x: 0, y: 0 });
  };

  const handleStageMouseMove = () => {
    if (!awareness) return;
    const stage = stageRef.current;
    const pointer = stage?.getPointerPosition();
    if (!pointer) return;
    const world = toWorld(pointer);
    awareness.setLocalStateField("cursor", world);
    awareness.setLocalStateField("user", { id: user.id, name: user.name, color: user.color });
    awareness.setLocalStateField("selectedIds", selectedIds);
  };

  const handleStageClick = (e: Konva.KonvaEventObject<MouseEvent>) => {
    const stage = stageRef.current;
    if (!stage) return;
    const clickedOnEmpty = e.target === stage;
    if (!clickedOnEmpty) return;

    if (tool === "select") {
      onSelectionChange([]);
      return;
    }
    if (!canEdit) return;
    const pointer = stage.getPointerPosition();
    if (!pointer) return;
    const world = toWorld(pointer);

    if (tool === "connector") {
      setConnectorFirstId(null);
      return;
    }

    const defaults = tool === "sticky" ? STICKY_DEFAULT : SHAPE_DEFAULT;
    const id = createObject({
      type: tool,
      x: world.x - defaults.w / 2,
      y: world.y - defaults.h / 2,
      w: defaults.w,
      h: defaults.h,
      text: tool === "text" ? "Text" : "",
      color: tool === "sticky" ? STICKY_COLORS[Math.floor(Math.random() * STICKY_COLORS.length)] : "#ffffff",
    });
    onSelectionChange([id]);
    onToolChange("select");
  };

  const handleShapeClick = (obj: BoardObject, e: Konva.KonvaEventObject<MouseEvent>) => {
    e.cancelBubble = true;
    if (tool === "connector" && canEdit) {
      if (!connectorFirstId) {
        setConnectorFirstId(obj.id);
      } else if (connectorFirstId !== obj.id) {
        createObject({
          type: "connector",
          connectorFrom: connectorFirstId,
          connectorTo: obj.id,
          x: 0,
          y: 0,
          w: 0,
          h: 0,
        });
        setConnectorFirstId(null);
        onToolChange("select");
      }
      return;
    }
    if (tool !== "select") return;
    onSelectionChange([obj.id]);
  };

  const list = Array.from(objects.values());
  const visible = list.filter((obj) => {
    if (obj.type === "connector") return true;
    const left = (0 - stagePos.x) / scale - 200;
    const top = (0 - stagePos.y) / scale - 200;
    const right = (size.width - stagePos.x) / scale + 200;
    const bottom = (size.height - stagePos.y) / scale + 200;
    return obj.x + obj.w >= left && obj.x <= right && obj.y + obj.h >= top && obj.y <= bottom;
  });

  const byId = objects;
  const editingObj = editingId ? byId.get(editingId) : null;

  const commitEdit = () => {
    if (editingId) updateObject(editingId, { text: editingValue });
    setEditingId(null);
  };

  const cancelEdit = () => setEditingId(null);

  const startEdit = (obj: BoardObject) => {
    setEditingId(obj.id);
    setEditingValue(obj.text);
  };

  return (
    <div className="canvas-container" ref={containerRef}>
    <div role="group" aria-label="Zoom" className="zoom-control">
      <button type="button" aria-label="Zoom out" onClick={() => zoomBy(0.8)}>
        &minus;
      </button>
      <button type="button" aria-label="Reset view" className="zoom-reset" onClick={resetView}>
        {Math.round(scale * 100)}%
      </button>
      <button type="button" aria-label="Zoom in" onClick={() => zoomBy(1.25)}>
        +
      </button>
    </div>
    <Stage
      ref={stageRef}
      width={size.width}
      height={size.height}
      draggable={tool === "select"}
      scaleX={scale}
      scaleY={scale}
      x={stagePos.x}
      y={stagePos.y}
      onWheel={handleWheel}
      onMouseMove={handleStageMouseMove}
      onClick={handleStageClick}
      onDragEnd={(e) => {
        if (e.target === stageRef.current) {
          setStagePos({ x: e.target.x(), y: e.target.y() });
        }
      }}
    >
      <Layer>
        {visible
          .filter((o) => o.type === "connector")
          .map((obj) => {
            const from = obj.connectorFrom ? byId.get(obj.connectorFrom) : null;
            const to = obj.connectorTo ? byId.get(obj.connectorTo) : null;
            if (!from || !to) return null;
            const p1 = { x: from.x + from.w / 2, y: from.y + from.h / 2 };
            const p2 = { x: to.x + to.w / 2, y: to.y + to.h / 2 };
            return <Line key={obj.id} points={[p1.x, p1.y, p2.x, p2.y]} stroke="#7b858e" strokeWidth={2} />;
          })}

        {visible
          .filter((o) => o.type === "frame")
          .map((obj) => (
            <Group
              key={obj.id}
              id={`shape-${obj.id}`}
              x={obj.x}
              y={obj.y}
              rotation={obj.rotation}
              draggable={canEdit && tool === "select"}
              onClick={(e) => handleShapeClick(obj, e)}
              onDragMove={(e) => updateObject(obj.id, { x: e.target.x(), y: e.target.y() })}
              onTransformEnd={(e) => {
                const node = e.target;
                updateObject(obj.id, {
                  x: node.x(),
                  y: node.y(),
                  w: Math.max(20, obj.w * node.scaleX()),
                  h: Math.max(20, obj.h * node.scaleY()),
                  rotation: node.rotation(),
                });
                node.scaleX(1);
                node.scaleY(1);
              }}
            >
              <Rect width={obj.w} height={obj.h} stroke="#7b858e" cornerRadius={4} fill="rgba(255,255,255,0.75)" />
              <Text x={6} y={-22} text={obj.text || "Frame"} fontSize={13} fontStyle="600" fill="#17191f" />
            </Group>
          ))}

        {visible
          .filter((o) => o.type !== "frame" && o.type !== "connector")
          .map((obj) => (
            <ShapeNode
              key={obj.id}
              obj={obj}
              canEdit={canEdit}
              tool={tool}
              onClick={(e) => handleShapeClick(obj, e)}
              onDragMove={(x, y) => updateObject(obj.id, { x, y })}
              onTransformEnd={(patch) => updateObject(obj.id, patch)}
              onStartEdit={() => canEdit && startEdit(obj)}
              isEditing={editingId === obj.id}
            />
          ))}

        <Transformer ref={transformerRef} rotateEnabled borderStroke="#1f3f7a" anchorStroke="#1f3f7a" anchorFill="#ffffff" />
      </Layer>

      <Layer listening={false}>
        {cursors.map((c) => (
          <Group key={c.clientId} x={c.x} y={c.y}>
            <Circle radius={5} fill={c.color} />
            <Text x={8} y={-6} text={c.name} fontSize={12} fill={c.color} />
          </Group>
        ))}
      </Layer>
    </Stage>

    {editingObj && (() => {
      const box = textBoxFor(editingObj);
      const screenX = editingObj.x * scale + stagePos.x + box.x * scale;
      const screenY = editingObj.y * scale + stagePos.y + box.y * scale;
      return (
        <>
          <textarea
            autoFocus
            className="shape-editor"
            style={{
              left: screenX,
              top: screenY,
              width: box.w * scale,
              height: box.h * scale,
              fontSize: box.fontSize * scale,
              textAlign: editingObj.type === "text" ? "left" : "center",
            }}
            value={editingValue}
            onChange={(e) => setEditingValue(e.target.value)}
            onBlur={commitEdit}
            onFocus={(e) => e.target.select()}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                cancelEdit();
              } else if (e.key === "Enter" && !e.shiftKey && editingObj.type !== "sticky") {
                e.preventDefault();
                commitEdit();
              }
            }}
          />
          <div className="shape-editor-hint" style={{ left: screenX, top: screenY + box.h * scale + 6 }}>
            Press Esc or click outside to finish editing
          </div>
        </>
      );
    })()}
    </div>
  );
}

function textBoxFor(obj: BoardObject): { x: number; y: number; w: number; h: number; fontSize: number } {
  if (obj.type === "text") return { x: 0, y: 0, w: obj.w, h: obj.h, fontSize: 18 };
  if (obj.type === "ellipse") return { x: obj.w * 0.15, y: obj.h * 0.15, w: obj.w * 0.7, h: obj.h * 0.7, fontSize: 14 };
  return { x: 10, y: 10, w: obj.w - 20, h: obj.h - 20, fontSize: 14 };
}

function ShapeNode({
  obj,
  canEdit,
  tool,
  onClick,
  onDragMove,
  onTransformEnd,
  onStartEdit,
  isEditing,
}: {
  obj: BoardObject;
  canEdit: boolean;
  tool: Tool;
  onClick: (e: Konva.KonvaEventObject<MouseEvent>) => void;
  onDragMove: (x: number, y: number) => void;
  onTransformEnd: (patch: Partial<BoardObject>) => void;
  onStartEdit: () => void;
  isEditing: boolean;
}) {
  // Every object type renders as one draggable/transformable Group whose own
  // x/y/rotation is obj.x/obj.y/obj.rotation; children sit at LOCAL
  // coordinates inside it. Earlier this positioned a shape and its text as
  // two independent nodes both placed at absolute obj.x/obj.y — Konva only
  // moves the node you actually drag, so during a drag the box moved but the
  // text sat still until the next Yjs-driven re-render caught it up. Grouping
  // them means dragging or resizing the Group moves every child with it, with
  // no lag.
  const draggable = canEdit && tool === "select";
  const groupProps = {
    id: `shape-${obj.id}`,
    x: obj.x,
    y: obj.y,
    rotation: obj.rotation,
    draggable,
    onClick,
    onDragMove: (e: Konva.KonvaEventObject<DragEvent>) => onDragMove(e.target.x(), e.target.y()),
    onTransformEnd: (e: Konva.KonvaEventObject<Event>) => {
      const node = e.target as Konva.Group;
      onTransformEnd({
        x: node.x(),
        y: node.y(),
        w: Math.max(10, obj.w * node.scaleX()),
        h: Math.max(10, obj.h * node.scaleY()),
        rotation: node.rotation(),
      });
      node.scaleX(1);
      node.scaleY(1);
    },
  };

  const box = textBoxFor(obj);
  // While editing, the textarea overlay sits on top and shows the live text,
  // so the Konva Text is hidden to avoid a doubled/stale label underneath it.
  const textNode = !isEditing && (
    <Text
      x={box.x}
      y={box.y}
      width={box.w}
      height={box.h}
      text={obj.text}
      fontSize={box.fontSize}
      fill="#17191f"
      align={obj.type === "text" ? "left" : "center"}
      verticalAlign="middle"
      wrap="word"
      onDblClick={onStartEdit}
      onDblTap={onStartEdit}
    />
  );

  if (obj.type === "ellipse") {
    return (
      <Group {...groupProps}>
        <Ellipse x={obj.w / 2} y={obj.h / 2} radiusX={obj.w / 2} radiusY={obj.h / 2} fill={obj.color} stroke="#7b858e" strokeWidth={1.5} />
        {textNode}
      </Group>
    );
  }

  if (obj.type === "text") {
    return <Group {...groupProps}>{textNode}</Group>;
  }

  return (
    <Group {...groupProps}>
      <Rect
        width={obj.w}
        height={obj.h}
        fill={obj.color}
        stroke={obj.type === "sticky" ? "rgba(23,25,31,0.1)" : "#7b858e"}
        strokeWidth={obj.type === "sticky" ? 1 : 1.5}
        cornerRadius={obj.type === "sticky" ? 2 : 4}
        shadowColor="rgba(23,25,31,0.15)"
        shadowBlur={obj.type === "sticky" ? 6 : 0}
        shadowOffsetY={obj.type === "sticky" ? 2 : 0}
      />
      {textNode}
    </Group>
  );
}
