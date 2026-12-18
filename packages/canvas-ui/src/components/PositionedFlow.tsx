import { useCallback, useReducer, useRef } from "react";
import { ReactFlow, type OnNodesChange, type ReactFlowProps, type XYPosition } from "@xyflow/react";
import { useCanvasStore } from "../store/canvasStore";
import { apiFetch } from "../lib/api";
import type { ArtboardFlowNode } from "./ArtboardNode";

type Positions = Map<string, XYPosition>;

function applyPositions(positions: Positions) {
  useCanvasStore.setState(state => ({
    prototypes: state.prototypes.map(p => {
      const point = positions.get(p.id);
      return point ? { ...p, ...point } : p;
    })
  }));
}

// One history entry and one server round trip for a drag, including multi-selection.
export async function savePositions(points: Positions) {
  const before: Positions = new Map();
  const moved: Positions = new Map();
  for (const p of useCanvasStore.getState().prototypes) {
    const pos = points.get(p.id);
    if (!pos || (pos.x === p.x && pos.y === p.y)) continue;
    before.set(p.id, { x: p.x, y: p.y });
    moved.set(p.id, pos);
  }
  if (!moved.size) return;
  applyPositions(moved);
  const [[id, point]] = moved;
  const single = moved.size === 1;
  const result = await apiFetch(single ? "api/prototypes/" + encodeURIComponent(id) : "api/positions", {
    method: "PATCH",
    body: JSON.stringify(single ? point : { moves: Array.from(moved, ([id, pos]) => ({ id, ...pos })) })
  });
  const failed = result.ok ? single ? [] : (await result.json()).failed as string[] : [...moved.keys()];
  if (!failed.length) return;
  // A late rejection must not undo a more recent drag.
  const rollback: Positions = new Map();
  for (const p of useCanvasStore.getState().prototypes) {
    const pos = moved.get(p.id);
    if (pos && failed.includes(p.id) && pos.x === p.x && pos.y === p.y) rollback.set(p.id, before.get(p.id)!);
  }
  if (rollback.size) applyPositions(rollback);
  useCanvasStore.getState().showToast("No se pudieron guardar todas las posiciones", "error");
}

export function PositionedFlow({ nodes, ...props }: ReactFlowProps<ArtboardFlowNode> & { nodes: ArtboardFlowNode[] }) {
  const transient = useRef<Positions>(new Map());
  const [, refresh] = useReducer(n => n + 1, 0);
  const onNodesChange: OnNodesChange<ArtboardFlowNode> = useCallback(changes => {
    const selection = changes.getByType("select");
    if (selection.length) {
      const state = useCanvasStore.getState();
      const ids = new Set(state.selectedPrototypeIds);
      for (const item of selection) {
        if (item.selected) ids.add(item.id);
        else ids.delete(item.id);
      }
      state.setSelectedPrototypeIds([...ids]);
    }

    const positions = changes.getByType("position");
    const dimensions = changes.getByType("dimensions");
    if (!positions.length && !transient.current.size) return;
    const commit: Positions = new Map();
    let changed = false;
    for (const { id, position, dragging } of positions) {
      if (!position) continue;
      const point = { x: Math.round(position.x), y: Math.round(position.y) };
      if (dragging || dimensions.some(d => d.id === id && d.resizing)) {
        const last = transient.current.get(id);
        if (last?.x === point.x && last.y === point.y) continue;
        transient.current.set(id, point);
      } else {
        transient.current.delete(id);
        commit.set(id, point);
      }
      changed = true;
    }
    // A left/top resize ends with a dimensions-only event. NodeResizer persists
    // the final origin and size together.
    for (const d of dimensions) {
      if (d.resizing === false && transient.current.delete(d.id)) changed = true;
    }
    if (commit.size) void savePositions(commit);
    if (changed) refresh();
  }, []);

  const displayed = transient.current.size ? nodes.map(node => {
    const position = transient.current.get(node.id);
    return position ? { ...node, position } : node;
  }) : nodes;
  return <ReactFlow {...props} nodes={displayed} onNodesChange={onNodesChange} />;
}
