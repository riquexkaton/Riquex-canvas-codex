import { useEffect } from "react";
import { flushPendingSettings, readHostConversationId } from "../../store/preferences";
import { useCanvasStore } from "../../store/canvasStore";
import { syncBackground } from "../canvas/CanvasBackground";
import { receiveInspector } from "../comments/inspector";
import { refreshReferencesFromServer } from "../references/refresh";
import { changesReader } from "./changes";
import { selectionSync } from "./selection";

export function useCanvasSync() {
  useEffect(() => {
    let disposed = false;
    let checking = false;
    let requested = false;
    const readChanges = changesReader();
    const syncHostConversation = () => {
      const hostConv = readHostConversationId();
      if (hostConv && useCanvasStore.getState().activeConversationId !== hostConv) {
        useCanvasStore.getState().setActiveConversationId(hostConv);
      }
    };

    const handleVisibilityOrFocus = () => {
      if (disposed) return;
      if (document.visibilityState === "hidden") return flushPendingSettings();
      syncHostConversation();
      void sync();
    };
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);
    window.addEventListener("pagehide", flushPendingSettings);
    window.addEventListener("focus", handleVisibilityOrFocus);

    syncHostConversation();
    const hostSyncTimer = window.setTimeout(syncHostConversation, 250);
    const hostPollTimer = window.setInterval(syncHostConversation, 1500);
    const selection = selectionSync(() => void sync());

    async function sync() {
      if (disposed || document.hidden) return;
      if (checking) { requested = true; return; }
      checking = true;
      const initial = !selection.restored;
      const conversation = useCanvasStore.getState().activeConversationId;
      try {
        const reply = await readChanges(initial);
        if (disposed) return;
        if (!reply || conversation !== useCanvasStore.getState().activeConversationId) {
          requested = true;
          return;
        }
        const { state, reload, focus, selection: saved } = reply.data;
        const store = useCanvasStore.getState();
        if (!store.connected) store.setConnected(true);
        if (state) {
          void syncBackground(state.backgroundVersion);
          store.setFullState({ ...state, reload: initial ? [] : reload });
          if (initial) {
            const hasReferences = Array.isArray(state.references);
            selection.restore(saved, hasReferences);
            if (!hasReferences) refreshReferencesFromServer();
          }
        }
        selection.retry();
        if (focus) store.requestFocusPrototype(focus);
        reply.confirm();
      } catch {
        if (!disposed && useCanvasStore.getState().connected) useCanvasStore.getState().setConnected(false);
      } finally {
        checking = false;
        if (requested) { requested = false; void sync(); }
      }
    }
    const pollTimer = window.setInterval(sync, 2200);
    window.addEventListener("rq:sync", sync);
    void sync();

    window.addEventListener("message", receiveInspector);
    return () => {
      disposed = true;
      selection.dispose();
      clearTimeout(hostSyncTimer);
      clearInterval(hostPollTimer);
      clearInterval(pollTimer);
      window.removeEventListener("rq:sync", sync);
      window.removeEventListener("message", receiveInspector);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
      window.removeEventListener("pagehide", flushPendingSettings);
      window.removeEventListener("focus", handleVisibilityOrFocus);
    };
  }, []);
}
