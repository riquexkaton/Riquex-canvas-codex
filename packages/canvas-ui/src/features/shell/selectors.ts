import { useShallow } from "zustand/react/shallow";
import { useCanvasStore, type CanvasState } from "../../store/canvasStore";

export function useTranslucency() {
  return useCanvasStore(s => s.translucentUI);
}

export function useDialog() {
  return useCanvasStore(useShallow(s => ({
    dialog: s.dialog,
    setDialog: s.setDialog,
    showNeko: s.showNeko && s.nekoLevel !== "silent"
  })));
}

export function useMascot() {
  return useCanvasStore(useShallow(s => ({
    expressive: s.nekoLevel === "expressive",
    busy: s.prototypes.some(p => p.generationStatus === "generating")
  })));
}

export const showToast: CanvasState["showToast"] = (...args) => useCanvasStore.getState().showToast(...args);
export const applyAccent: CanvasState["setAccent"] = (...args) => useCanvasStore.getState().setAccent(...args);

export function useSettings() {
  return useCanvasStore(
    useShallow((s) => ({
      translucentUI: s.translucentUI,
      setTranslucentUI: s.setTranslucentUI,
      settingsOpen: s.settingsOpen,
      settingsCategory: s.settingsCategory,
      autoRun: s.autoRun,
      accentHue: s.accentHue,
      accentIntensity: s.accentIntensity,
      jelly: s.jelly, setJelly: s.setJelly,
      reviewMode: s.reviewMode, setReviewMode: s.setReviewMode,
      directMode: s.directMode, setDirectMode: s.setDirectMode,
      saveTokens: s.saveTokens, setSaveTokens: s.setSaveTokens,
      showNeko: s.showNeko, setShowNeko: s.setShowNeko,
      nekoLevel: s.nekoLevel, setNekoLevel: s.setNekoLevel,
      showPins: s.showPins,
      prototypes: s.prototypes,
      activeConversationId: s.activeConversationId,
      useCuratedReferences: s.useCuratedReferences,
      setSettingsOpen: s.setSettingsOpen,
      setSettingsCategory: s.setSettingsCategory,
      setAutoRun: s.setAutoRun,
      setAccent: s.setAccent,
      setShowPins: s.setShowPins,
      setActiveConversationId: s.setActiveConversationId,
      setUseCuratedReferences: s.setUseCuratedReferences,
      requestFocusPrototype: s.requestFocusPrototype,
      setDialog: s.setDialog,
      showToast: s.showToast
    }))
  );
}

export function useToolRail() {
  return useCanvasStore(
    useShallow((s) => ({
      mode: s.mode,
      topDrawerTab: s.topDrawerTab,
      helpOpen: s.helpOpen,
      settingsOpen: s.settingsOpen,
      referencesOpen: s.referencesOpen,
      playingPrototypeId: s.playingPrototypeId,
      pinnedReferencesCount: s.pinnedReferenceIds.length,
      curatingReferencesCount: s.curatingReferenceIds.length,
      activeConversationId: s.activeConversationId,
      prototypes: s.prototypes,
      comments: s.comments,
      selectedPrototypeIds: s.selectedPrototypeIds,
      setMode: s.setMode,
      setTopDrawerTab: s.setTopDrawerTab,
      setHelpOpen: s.setHelpOpen,
      setSettingsOpen: s.setSettingsOpen,
      setReferencesOpen: s.setReferencesOpen,
      requestFocusPrototype: s.requestFocusPrototype
    }))
  );
}

export function useHelp() {
  return useCanvasStore(
    useShallow((s) => ({
      helpOpen: s.helpOpen,
      prototypes: s.prototypes,
      selectedPrototypeIds: s.selectedPrototypeIds,
      activeConversationId: s.activeConversationId,
      setHelpOpen: s.setHelpOpen,
      showToast: s.showToast
    }))
  );
}
