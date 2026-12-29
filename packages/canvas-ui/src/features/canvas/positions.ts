import type { XYPosition } from "@xyflow/react";
import type { PrototypeMeta } from "@riquex/shared";
import { useCanvasStore } from "../../store/canvasStore";
import { apiFetch } from "../../lib/api";

export type Positions = Map<string, XYPosition>;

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

export async function resizeBoard(prototype: PrototypeMeta, patch: Partial<PrototypeMeta>) {
  const { upsertPrototype, showToast } = useCanvasStore.getState();
  const resized = { ...prototype, ...patch };
  upsertPrototype(resized);
  const res = await apiFetch(`api/prototypes/${prototype.id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patch)
  });
  if (!res.ok) {
    if (useCanvasStore.getState().prototypes.includes(resized)) upsertPrototype(prototype);
    showToast("No se pudo guardar el tamaño del frame", "error");
  }
}
