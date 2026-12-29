import { useShallow } from "zustand/react/shallow";
import { useCanvasStore } from "../../store/canvasStore";
import type { CanvasComment } from "@riquex/shared";

const commentsByFrame = new WeakMap<CanvasComment[], Map<string, CanvasComment[]>>();
function commentsFor(all: CanvasComment[], id: string) {
  let groups = commentsByFrame.get(all);
  if (!groups) {
    groups = new Map();
    for (const comment of all) {
      if (!comment.prototypeId) continue;
      const list = groups.get(comment.prototypeId) ?? [];
      list.push(comment);
      groups.set(comment.prototypeId, list);
    }
    commentsByFrame.set(all, groups);
  }
  return groups.get(id) ?? [];
}

export function useFrameComments(id?: string) {
  return useCanvasStore(useShallow(s => id ? commentsFor(s.comments, id) : []));
}

export function useCommentDraft() {
  return useCanvasStore(
    useShallow((s) => ({
      draftComment: s.draftComment,
      prototypes: s.prototypes,
      autoRun: s.autoRun,
      activeConversationId: s.activeConversationId,
      setDraftComment: s.setDraftComment,
      upsertComment: s.upsertComment,
      setSelectedCommentId: s.setSelectedCommentId,
      setDrawerOpen: s.setDrawerOpen,
      showToast: s.showToast
    }))
  );
}

export function useCommentThread() {
  return useCanvasStore(
    useShallow((s) => ({
      selectedCommentId: s.selectedCommentId,
      comments: s.comments,
      draftComment: s.draftComment,
      topDrawerTab: s.topDrawerTab,
      autoRun: s.autoRun,
      setSelectedCommentId: s.setSelectedCommentId,
      upsertComment: s.upsertComment,
      removeComment: s.removeComment,
      showToast: s.showToast
    }))
  );
}

export function useCommentDrawer() {
  return useCanvasStore(
    useShallow((s) => ({
      topDrawerTab: s.topDrawerTab,
      mode: s.mode,
      prototypes: s.prototypes,
      comments: s.comments,
      curatingReferenceIds: s.curatingReferenceIds,
      activeConversationId: s.activeConversationId,
      toast: s.toast,
      setTopDrawerTab: s.setTopDrawerTab,
      setSelectedCommentId: s.setSelectedCommentId,
      upsertComment: s.upsertComment,
      removeComment: s.removeComment,
      requestFocusPrototype: s.requestFocusPrototype,
      setDialog: s.setDialog,
      showToast: s.showToast
    }))
  );
}
