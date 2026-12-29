import { useCanvasStore } from "../../store/canvasStore";

export function canSelectFrames(state: ReturnType<typeof useCanvasStore.getState>) {
  return state.mode === "move" && state.activeConversationId && !state.draggingNode &&
    !state.playingPrototypeId && !state.draftComment && !state.selectedCommentId &&
    !state.settingsOpen && !state.referencesOpen && !state.helpOpen && !state.topDrawerTab && !state.launcherOpen;
}

export function applySelection(selection: { id: string; selected: boolean }[]) {
  const state = useCanvasStore.getState();
  const ids = new Set(state.selectedPrototypeIds);
  for (const item of selection) {
    if (item.selected) ids.add(item.id);
    else ids.delete(item.id);
  }
  state.setSelectedPrototypeIds([...ids]);
}

export function useRailTarget() {
  return useCanvasStore(s => s.playingPrototypeId ||
    (s.selectedPrototypeIds.length === 1 ? s.selectedPrototypeIds[0] : s.lastActiveId));
}

export function selectFromRail(id: string, ready: boolean) {
  const state = useCanvasStore.getState();
  state.setSelectedPrototypeIds([id]);
  if (state.playingPrototypeId && ready) {
    if (state.playingPrototypeId !== id) {
      state.setPlayingPrototypeId(id);
      if (state.mode === "format" || state.mode === "pick") state.setMode(state.mode);
    }
    return;
  }
  if (state.playingPrototypeId) state.setPlayingPrototypeId(null);
  return { showNeko: state.showNeko, requestFocusPrototype: state.requestFocusPrototype };
}

export function isActiveConversation(id: string | null) {
  return useCanvasStore.getState().activeConversationId === id;
}

export function hasGenerationInProgress() {
  return useCanvasStore.getState().prototypes.some(p => p.generationStatus === "generating");
}
