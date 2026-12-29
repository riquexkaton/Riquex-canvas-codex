import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { useReactFlow, useViewportStore, ViewportPortal } from "@xyflow/react";
import { motion, useReducedMotion } from "motion/react";
import type { CanvasComment } from "@riquex/shared";
import { useCanvasStore, type LivePinPosition } from "../store/canvasStore";
import { apiFetch } from "../lib/api";
import { M3_SPRING_FAST } from "../lib/motion";
import { CommentPinMorphLoader } from "./CommentPinMorphLoader";

type Point = { x: number; y: number };
type Bounds = { width: number; height: number };
type Pin = Point & { id: string };
type Drag = {
  id: string;
  pointer: number;
  start: Point;
  screen: Point;
  origin: Point;
  next?: Point;
};

export function CommentPinsLayer() {
  const all = useCanvasStore(s => s.comments);
  const show = useCanvasStore(s => s.showPins);
  const conversation = useCanvasStore(s => s.activeConversationId);
  const notes = useMemo(() => all.filter(c =>
    c.anchorType === "canvas" && conversation && c.linkedConversationId === conversation
  ), [all, conversation]);
  if (!show || !notes.length) return null;
  return (
    <ViewportPortal>
      <div className="pointer-events-none absolute left-0 top-0">
        <CommentPins comments={notes} />
      </div>
    </ViewportPortal>
  );
}

// Separate nearby controls in screen pixels. Never write these display offsets
// to the document or change the selector that identifies a DOM anchor.
function placePin(point: Point, occupied: Point[], zoom: number, step: number, bounds?: Bounds): Point {
  const fit = (v: number, size: number) => {
    const inset = Math.min(size / 2, step / 2 + 2);
    return Math.max(inset, Math.min(v, size - inset));
  };
  const project = (x: number, y: number) => bounds
    ? { x: fit(x, bounds.width * zoom), y: fit(y, bounds.height * zoom) }
    : { x, y };
  const origin = project(point.x * zoom, point.y * zoom);
  const colliding = (p: Point) => occupied.find(q => Math.abs(p.x - q.x) < step && Math.abs(p.y - q.y) < step);
  let pos = origin;
  const anchor = colliding(origin);
  if (anchor) {
    // Try nearby slots around the existing pin, including rows near an edge.
    for (let ring = 1; ring <= 4; ring++) {
      let best = Infinity;
      for (let dx = -ring; dx <= ring; dx++) {
        for (let dy = -ring; dy <= ring; dy++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
          const candidate = project(anchor.x + dx * step, anchor.y + dy * step);
          const distance = Math.hypot(candidate.x - origin.x, candidate.y - origin.y);
          if (distance < best && !colliding(candidate)) {
            pos = candidate;
            best = distance;
          }
        }
      }
      if (best < Infinity) break;
    }
  }
  occupied.push(pos);
  return { x: pos.x / zoom, y: pos.y / zoom };
}

export function CommentPins({ comments, bounds, positions }: {
  comments: CanvasComment[];
  bounds?: Bounds;
  positions?: Record<string, LivePinPosition>;
}) {
  const zoom = useViewportStore(s => Math.min(1, s.transform[2]));
  const { screenToFlowPosition } = useReactFlow();
  const reduced = useReducedMotion();
  const selectedId = useCanvasStore(s => s.selectedCommentId);
  const drag = useRef<Drag | null>(null);
  const suppressClick = useRef<string | null>(null);
  const [preview, setPreview] = useState<Pin | null>(null);

  function cancel() {
    drag.current = null;
    setPreview(null);
  }
  useEffect(() => {
    window.addEventListener("blur", cancel);
    return () => window.removeEventListener("blur", cancel);
  }, []);

  function down(e: PointerEvent<HTMLButtonElement>, id: string, start: Point) {
    if (e.button !== 0 || !e.isPrimary || drag.current) return;
    e.stopPropagation();
    suppressClick.current = null;
    const screen = { x: e.clientX, y: e.clientY };
    drag.current = { id, pointer: e.pointerId, start, screen, origin: screenToFlowPosition(screen) };
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function move(e: PointerEvent<HTMLButtonElement>) {
    const d = drag.current;
    if (!d || d.pointer !== e.pointerId) return;
    e.stopPropagation();
    if (!d.next && Math.hypot(e.clientX - d.screen.x, e.clientY - d.screen.y) < 4) return;
    const flow = screenToFlowPosition({ x: e.clientX, y: e.clientY });
    const x = Math.round(d.start.x + flow.x - d.origin.x);
    const y = Math.round(d.start.y + flow.y - d.origin.y);
    d.next = bounds ? {
      x: Math.max(12, Math.min(bounds.width - 12, x)),
      y: Math.max(12, Math.min(bounds.height - 12, y))
    } : { x, y };
    setPreview({ id: d.id, ...d.next });
  }

  function finish(e: PointerEvent<HTMLButtonElement>, comment: CanvasComment) {
    const d = drag.current;
    if (!d || d.pointer !== e.pointerId || comment.id !== d.id) return;
    e.stopPropagation();
    cancel();
    if (!d.next) return;
    suppressClick.current = d.id;
    if (e.type !== "pointerup" ||
        (d.next.x === Math.round(d.start.x) && d.next.y === Math.round(d.start.y))) return;

    // Only the completed gesture can detach an anchor. A cancellation simply
    // discards the local preview, preserving any concurrent comment updates.
    const patch = bounds ? { ...d.next, anchorType: "artboard" as const, clearDom: true } : d.next;
    const moved = bounds ? { ...comment, ...d.next, anchorType: "artboard" as const, dom: undefined }
      : { ...comment, ...d.next };
    useCanvasStore.getState().upsertComment(moved);
    void apiFetch(`api/comments/${comment.id}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch)
    }).then(res => {
      if (res.ok) return;
      const store = useCanvasStore.getState();
      if (store.comments.includes(moved)) store.upsertComment(comment);
      store.showToast("No se pudo mover el comentario.", "warn");
    });
  }

  const occupied: Point[] = [];
  const step = !bounds || matchMedia("(pointer: coarse)").matches ||
    comments.some(c => c.status === "in_progress" || c.status === "queued") ? 48 : 36;
  return comments.map((comment, idx) => {
    const live = comment.anchorType === "dom" ? positions?.[comment.id] : undefined;
    const dragging = preview?.id === comment.id;
    if (live && !live.visible && !dragging) return null;
    const point = placePin(live ?? comment, occupied, zoom, step, bounds);
    const at = dragging ? preview : point;
    const selected = selectedId === comment.id;
    const working = comment.status === "in_progress";
    const queued = comment.status === "queued";
    const label = bounds ? String(idx + 1) : "N" + (idx + 1);
    const name = bounds ? "Comentario #" + label : "Nota " + label;
    const tone = selected
      ? "border-[var(--cs-shell)] bg-[var(--cs-primary)] text-[var(--cs-on-primary)]"
      : comment.status === "error"
        ? "border-[var(--cs-coral)] bg-[var(--cs-shell)] text-[var(--cs-coral)]"
        : "border-[var(--cs-primary)]/75 bg-[var(--cs-shell)] text-[var(--cs-ink)] hover:border-[var(--cs-primary)]";
    return (
      <div key={comment.id} className="absolute w-max focus-within:z-10 hover:z-10"
        style={{ left: at.x, top: at.y, transform: `translate(-50%, -50%) scale(${1 / zoom})` }}>
        <motion.button
          data-comment-pin-id={comment.id}
          initial={reduced ? false : { scale: 0.4, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          whileHover={reduced ? undefined : { scale: 1.06 }}
          whileTap={reduced ? undefined : { scale: 0.92 }}
          transition={M3_SPRING_FAST}
          type="button"
          aria-label={working ? "IA aplicando " + name.toLowerCase() : queued ? name + " en cola" : name}
          onPointerDown={e => down(e, comment.id, point)}
          onPointerMove={move}
          onPointerUp={e => finish(e, comment)}
          onPointerCancel={e => finish(e, comment)}
          onLostPointerCapture={e => finish(e, comment)}
          onClick={e => {
            e.stopPropagation();
            if (e.detail && suppressClick.current === comment.id) {
              suppressClick.current = null;
              return;
            }
            useCanvasStore.getState().setSelectedCommentId(selected ? null : comment.id);
          }}
          className={`nodrag nopan pointer-events-auto relative flex touch-none cursor-grab items-center justify-center font-mono text-[11px] font-semibold active:cursor-grabbing ${working || queued
            ? "h-11 w-11 rounded-full border-0 bg-transparent p-0"
            : "os-squircle h-8 min-w-8 pointer-coarse:min-h-11 pointer-coarse:min-w-11 rounded-[15px] border-[2.5px] px-1.5 transition-colors " + tone}`}
        >
          {working || queued ? <CommentPinMorphLoader label={label} isWorking={working} selected={selected} /> : <span>{label}</span>}
        </motion.button>
      </div>
    );
  });
}
