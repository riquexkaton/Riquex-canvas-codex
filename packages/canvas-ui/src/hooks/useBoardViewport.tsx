import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from "react";
import { useReactFlowStoreApi } from "@xyflow/react";
import { createStore, useStore } from "zustand";
import type { ArtboardFlowNode } from "../components/ArtboardNode";
import { deferPreviewWork } from "../lib/previewQueue";
import { useCanvasStore } from "../store/canvasStore";

// Keep React Flow's measured boxes for fitView, keyboard navigation and selection.
// Only the contents of a box are disposable.
type Detail = "near" | "image" | "live";
const createDetails = () => createStore(() => new Map<string, Detail>());
const Details = createContext<ReturnType<typeof createDetails> | null>(null);
const margin = 160;
const liveLimit = 4;

export function useBoardDetail(id: string) {
  return useStore(useContext(Details)!, levels => levels.get(id));
}

export function BoardViewport({ nodes, children }: { nodes: ArtboardFlowNode[]; children: ReactNode }) {
  const [details] = useState(createDetails);
  const { viewportStore } = useReactFlowStoreApi();
  const dragging = useCanvasStore(s => s.draggingNode);

  useLayoutEffect(() => {
    const surface = document.querySelector<HTMLElement>(".react-flow__viewport");
    let settle: number | undefined;
    function update(moving: boolean) {
      const { transform: [tx, ty, zoom], width, height } = viewportStore.getState();
      if (!width || !height) return;
      const previous = details.getState();
      const next = new Map<string, Detail>();
      const visible: { id: string; score: number }[] = [];
      for (const node of nodes) {
        const { id, position, style, data } = node;
        const x = tx + position.x * zoom, y = ty + position.y * zoom;
        const w = Number(style!.width) * zoom, h = Number(style!.height) * zoom;
        if (x > width + margin || y > height + margin || x + w < -margin) continue;
        if (y + h < -margin) {
          // A static page can extend into view well below its original viewport.
          if (data.prototype.interactive === false && y + 16046 * zoom >= 0 &&
              !useCanvasStore.getState().contentHeights[id]) next.set(id, "near");
          continue;
        }
        // Include the header, which keeps its physical height even when zoomed out.
        if (x > width || y > height + 40 || x + w < 0 || y + h < 0) {
          next.set(id, moving && previous.get(id) === "live" ? "live" : "near");
          continue;
        }
        next.set(id, moving && previous.get(id) === "live" ? "live" : "image");
        if (!moving) {
          const area = (Math.min(width, x + w) - Math.max(0, x)) *
            Math.max(0, Math.min(height, y + h) - Math.max(0, y));
          // Prefer an existing document when two boards have similar coverage.
          const score = Math.round(area) * (previous.get(id) === "live" ? 1.08 : 1);
          visible.push({ id, score: data.active ? Infinity : score });
        }
      }
      if (!moving) {
        visible.sort((a, b) => b.score - a.score);
        for (const { id } of visible.slice(0, liveLimit)) next.set(id, "live");
      }
      if (previous.size !== next.size || [...next].some(([id, level]) => previous.get(id) !== level)) {
        details.setState(next, true);
      }
    }
    function applyZoom() {
      surface?.style.setProperty("--rq-board-zoom", String(viewportStore.getState().transform[2]));
    }
    applyZoom();
    update(false);
    const unsubscribe = viewportStore.subscribe((view, prev) => {
      if (view.transform[2] !== prev.transform[2]) applyZoom();
      if (view.transform === prev.transform && view.width === prev.width && view.height === prev.height) return;
      deferPreviewWork();
      // During a gesture keep existing documents and show cached imagery for new arrivals.
      update(true);
      window.clearTimeout(settle);
      settle = window.setTimeout(() => update(false), 100);
    });
    return () => { unsubscribe(); window.clearTimeout(settle); };
  }, [nodes, details, viewportStore]);

  useLayoutEffect(() => {
    if (dragging) return deferPreviewWork(true);
  }, [dragging]);
  return <Details.Provider value={details}>{children}</Details.Provider>;
}
