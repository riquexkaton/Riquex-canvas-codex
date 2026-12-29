import { useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import type { CanvasComment } from "@riquex/shared";
import { useCanvasStore } from "../../store/canvasStore";
import { apiFetch } from "../../lib/api";

export function useCanvasNotes() {
  const all = useCanvasStore(s => s.comments);
  const show = useCanvasStore(s => s.showPins);
  const conversation = useCanvasStore(s => s.activeConversationId);
  const notes = useMemo(() => all.filter(c =>
    c.anchorType === "canvas" && conversation && c.linkedConversationId === conversation
  ), [all, conversation]);
  return { show, notes };
}

export function usePinSelection() {
  return useCanvasStore(useShallow(s => ({
    selectedId: s.selectedCommentId, select: s.setSelectedCommentId
  })));
}

export function onCommentOpened(cancel: () => void) {
  return useCanvasStore.subscribe(s => {
    if (s.draftComment || s.selectedCommentId) cancel();
  });
}

export function movePin(comment: CanvasComment, next: { x: number; y: number }, detach: boolean) {
  // Only the completed gesture can detach an anchor. A cancellation simply
  // discards the local preview, preserving any concurrent comment updates.
  const patch = detach ? { ...next, anchorType: "artboard" as const, clearDom: true } : next;
  const moved = detach ? { ...comment, ...next, anchorType: "artboard" as const, dom: undefined }
    : { ...comment, ...next };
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
