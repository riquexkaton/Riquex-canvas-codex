import { useShallow } from "zustand/react/shallow";
import { useCanvasStore } from "../../store/canvasStore";

export function usePromptSelection() {
  return useCanvasStore(
    useShallow((s) => ({
      launcherOpen: s.launcherOpen,
      playingPrototypeId: s.playingPrototypeId,
      prototypes: s.prototypes,
      selectedPrototypeIds: s.selectedPrototypeIds,
      activeConversationId: s.activeConversationId,
      agentapiAvailable: s.agentapiAvailable,
      directMode: s.directMode,
      useCuratedReferences: s.useCuratedReferences,
      references: s.references,
      pinnedReferenceIds: s.pinnedReferenceIds,
      referenceMode: s.referenceMode,
      viewport: s.promptViewport,
      interactive: s.promptInteractive,
      setActiveConversationId: s.setActiveConversationId,
      togglePinnedReference: s.togglePinnedReference,
      clearPinnedReferences: s.clearPinnedReferences,
      setReferenceMode: s.setReferenceMode,
      setViewport: s.setPromptViewport,
      setInteractive: s.setPromptInteractive,
      linkPrototypeReference: s.linkPrototypeReference,
      setLauncherOpen: s.setLauncherOpen,
      showToast: s.showToast
    }))
  );
}

export function useNewFrame() {
  return useCanvasStore(
    useShallow((s) => ({
      activeConversationId: s.activeConversationId,
      agentapiAvailable: s.agentapiAvailable,
      upsertPrototype: s.upsertPrototype,
      requestFocusPrototype: s.requestFocusPrototype,
      showToast: s.showToast
    }))
  );
}

export function usePromptMascot() {
  return useCanvasStore(s => s.showNeko && !s.settingsOpen && !s.helpOpen && !s.referencesOpen && !s.dialog);
}

export function focusReviewTarget(id: string) {
  const state = useCanvasStore.getState();
  const frame = state.prototypes.find(p => p.id === id);
  if (!frame || frame.generationStatus !== "ready" || frame.review?.phase !== "finished") return;
  state.requestFocusPrototype(frame.id);
  return frame;
}
