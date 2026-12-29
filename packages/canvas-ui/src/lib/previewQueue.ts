import { useEffect, useState } from "react";
import type { PrototypeMeta } from "@riquex/shared";

declare global {
  interface Window {
    // Local performance harness only. No document content or telemetry.
    rqPreviewTiming?: (queuedMs: number) => void;
  }
}

type Task = { priority: number; run: () => Promise<void> };
let dragging = false;
let settling: number | undefined;

// Thumbnails can involve a browser capture. They must never occupy a slot
// needed by the player, the inspector or a document being reviewed.
function queue(limit: number) {
  const waiting = new Set<Task>();
  let running = 0;
  function pump() {
    while (running < limit && waiting.size) {
      let next: Task | undefined;
      for (const item of waiting) if (!next || item.priority < next.priority) next = item;
      if (!next || (next.priority > 0 && (dragging || settling !== undefined))) return;
      waiting.delete(next);
      running++;
      void next.run().finally(() => { running--; pump(); });
    }
  }
  function schedule(task: Task) {
    waiting.add(task);
    queueMicrotask(pump);
    return {
      cancel() { waiting.delete(task); },
      prioritize(priority: number) {
        if (!waiting.has(task) || task.priority === priority) return;
        task.priority = priority;
        queueMicrotask(pump);
      }
    };
  }
  return { schedule, pump };
}

export const documents = queue(3);
const captures = queue(2);
function resume() {
  documents.pump();
  captures.pump();
}
export function deferPreviewWork(drag = false) {
  if (drag) {
    dragging = true;
    return () => { dragging = false; resume(); };
  }
  window.clearTimeout(settling);
  settling = window.setTimeout(() => { settling = undefined; resume(); }, 120);
}

type Shot = { src: string; height?: number };
const shots = new Map<string, Shot>();
const pending = new Map<string, Promise<Shot>>();
export function clearThumbnails() { shots.clear(); pending.clear(); }

function thumbnail(key: string, id: string, fullPage: boolean) {
  const existing = pending.get(key);
  if (existing) return existing;
  const result = window.riquex.request("api/prototypes/" + id + "/thumbnail", "GET", { fullPage })
    .then(({ raw, height }) => {
      if (typeof raw !== "string" || !raw.startsWith("data:image/")) throw Error("Captura no disponible");
      if (fullPage && (typeof height !== "number" || !Number.isFinite(height))) throw Error("Captura incompleta");
      const shot = { src: raw, height: fullPage ? height : undefined };
      if (pending.get(key) === result) {
        shots.set(key, shot);
        if (shots.size > 64) shots.delete(shots.keys().next().value!);
      }
      return shot;
    })
    .finally(() => { if (pending.get(key) === result) pending.delete(key); });
  pending.set(key, result);
  return result;
}

export function useThumbnail(frame: PrototypeMeta, token: number, priority?: number, fullPage = false) {
  // Position and title changes also modify updatedAt. Only content, viewport
  // and dependencies change the image.
  const key = JSON.stringify([frame.id, frame.createdAt, token, frame.width, frame.height, frame.requirements, fullPage]);
  const [failed, setFailed] = useState<string>();
  const [image, setImage] = useState<{ key: string; shot: Shot }>();
  const cached = image?.key === key ? image.shot : shots.get(key);
  useEffect(() => {
    if (cached || failed === key || priority === undefined || frame.generationStatus !== "ready") return;
    let live = true;
    const queued = window.rqPreviewTiming && performance.now();
    const ticket = captures.schedule({ priority, run: async () => {
      if (queued !== undefined) window.rqPreviewTiming?.(performance.now() - queued);
      try {
        const shot = shots.get(key) ?? await thumbnail(key, frame.id, fullPage);
        if (live) { setImage({ key, shot }); setFailed(undefined); }
      } catch { if (live) setFailed(key); }
    } });
    return () => { live = false; ticket.cancel(); };
  }, [key, frame.id, frame.generationStatus, priority, cached, fullPage, failed]);
  return { ...cached, failed: failed === key, onError: () => {
    shots.delete(key);
    setImage(undefined);
    setFailed(key);
  } };
}
