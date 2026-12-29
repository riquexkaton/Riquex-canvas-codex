import { useShallow } from "zustand/react/shallow";
import { useCanvasStore } from "../../store/canvasStore";

export function useReferenceSelection() {
  return useCanvasStore(
    useShallow((s) => ({
      referencesOpen: s.referencesOpen,
      references: s.references,
      curatingReferenceIds: s.curatingReferenceIds,
      recentlyUpdatedReferenceIds: s.recentlyUpdatedReferenceIds,
      pinnedReferenceIds: s.pinnedReferenceIds,
      useCuratedReferences: s.useCuratedReferences,
      activeConversationId: s.activeConversationId,
      setReferencesOpen: s.setReferencesOpen,
      setDialog: s.setDialog,
      setCuratingReferenceIds: s.setCuratingReferenceIds,
      applyReferencesUpdate: s.applyReferencesUpdate,
      togglePinnedReference: s.togglePinnedReference,
      setReferenceMode: s.setReferenceMode,
      setUseCuratedReferences: s.setUseCuratedReferences,
      showToast: s.showToast
    }))
  );
}
