import { useEffect } from "react";
import { learnedTip } from "../../hooks/useNekoFeedback";
import { useCanvasStore } from "../../store/canvasStore";
import { canSelectFrames } from "./selection";
import { confirmDeleteFrames } from "./deleteFrames";

export function dismissPanels() {
  const state = useCanvasStore.getState();
  state.setContextMenu(null);
  state.setTopDrawerTab(null);
  state.setLauncherOpen(false);
  state.setHelpOpen(false);
  state.setSettingsOpen(false);
  state.setReferencesOpen(false);
}

function onKeyDown(e: KeyboardEvent) {
  const state = useCanvasStore.getState();
  const { setMode, setLauncherOpen, setDraftComment } = state;
  // A modal with disabled actions can temporarily leave focus on the body.
  if (e.defaultPrevented || document.querySelector("dialog:modal") || state.dialog) return;
  const target = e.target as HTMLElement | null;
  if (
    target &&
    (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable)
  ) {
    return;
  }
  const key = e.key.toLowerCase();
  if (e.ctrlKey || e.metaKey) {
    if (key === "a" && !e.shiftKey && !e.altKey) {
      if (!canSelectFrames(state) || window.getSelection()?.toString()) return;
      const ids = state.prototypes.filter(p => p.linkedConversationId === state.activeConversationId).map(p => p.id);
      if (ids.length) {
        e.preventDefault();
        state.setSelectedPrototypeIds(ids);
      }
    }
    return;
  }
  if (key === "v") { learnedTip("move"); setMode("move"); }
  else if (key === "i") {
    if (state.playingPrototypeId) {
      setMode("interact");
    } else if (state.selectedPrototypeIds.length === 1) {
      const selected = state.prototypes.find((p) => p.id === state.selectedPrototypeIds[0]);
      if (selected && selected.interactive !== false) {
        state.setPlayingPrototypeId(selected.id);
      }
    }
  }
  else if (key === "c") { learnedTip("pick"); setMode("pick"); }
  else if (key === "n") { learnedTip("free-pin"); setMode("free-pin"); }
  else if (e.key === "/" && !document.documentElement.hasAttribute("data-rq-floating")) {
    if (!state.playingPrototypeId) {
      e.preventDefault();
      setLauncherOpen(true);
    }
  } else if (e.key === "Escape") {
    if (state.draftComment) {
      setDraftComment(null);
      return;
    }
    if (state.selectedCommentId) {
      state.setSelectedCommentId(null);
      return;
    }
    if (state.playingPrototypeId) {
      if (state.mode === "pick") {
        setMode("interact");
      } else {
        state.setPlayingPrototypeId(null);
      }
      return;
    }
    dismissPanels();
    setMode("move");
  } else if (e.key === "Delete" || e.key === "Backspace") {
    if (!e.repeat && canSelectFrames(state) && state.selectedPrototypeIds.length) {
      e.preventDefault();
      state.setContextMenu(null);
      confirmDeleteFrames(state.selectedPrototypeIds);
    }
  }
}

export function useCanvasKeyboard() {
  useEffect(() => {
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
