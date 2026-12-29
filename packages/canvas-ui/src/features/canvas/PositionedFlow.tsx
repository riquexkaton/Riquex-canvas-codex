import { useCallback, useReducer, useRef } from "react";
import { ReactFlow, type OnNodesChange, type ReactFlowProps } from "@xyflow/react";
import { applySelection } from "./selection";
import { savePositions, type Positions } from "./positions";
import type { ArtboardFlowNode } from "./board";

export function PositionedFlow({ nodes, ...props }: ReactFlowProps<ArtboardFlowNode> & { nodes: ArtboardFlowNode[] }) {
  const transient = useRef<Positions>(new Map());
  const [, refresh] = useReducer(n => n + 1, 0);
  const onNodesChange: OnNodesChange<ArtboardFlowNode> = useCallback(changes => {
    const selection = changes.getByType("select");
    if (selection.length) applySelection(selection);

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
