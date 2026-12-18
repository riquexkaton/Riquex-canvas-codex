import { syncBackground } from "../components/CanvasBackground";
import { useEffect } from "react";
import type { DesignReferenceEntry, DomSnapshot, WsEvent } from "@riquex/shared";
import { flushPendingSettings, readHostConversationId, useCanvasStore } from "../store/canvasStore";
import { apiFetch } from "../lib/api";

export function refreshReferencesFromServer(opts?: { updatedIds?: string[] }) {
  void apiFetch("api/references")
    .then((r) => (r.ok ? r.json() : null))
    .then(
      (
        data: {
          references?: DesignReferenceEntry[];
          useCuratedReferences?: boolean;
          curatingReferenceIds?: string[];
        } | null
      ) => {
        if (data && Array.isArray(data.references)) {
          useCanvasStore.getState().applyReferencesUpdate({
            references: data.references,
            useCuratedReferences: data.useCuratedReferences,
            curatingReferenceIds: data.curatingReferenceIds,
            updatedIds: opts?.updatedIds
          });
        }
      }
    )
    .catch(() => {});
}

function applyRealtimeEvent(event: WsEvent, reload?: string[]) {
  const store = useCanvasStore.getState();

  switch (event.type) {
    case "state:sync":
      store.setFullState({
        prototypes: event.prototypes,
        comments: event.comments,
        reload,
        settings: event.settings,
        references: event.references,
        useCuratedReferences: event.useCuratedReferences,
        curatingReferenceIds: event.curatingReferenceIds,
        serverConversationId: event.serverConversationId,
        agentapiAvailable: event.agentapiAvailable,
        workspaceDir: event.workspaceDir
      });
      break;
    case "settings:updated":
      store.applyServerSettings(event.settings);
      break;
    case "prototype:updated":
      store.upsertPrototype(event.prototype);
      break;
    case "prototype:reload":
      store.bumpReload(event.prototypeId);
      break;
    case "prototype:deleted":
      store.removePrototypes([event.prototypeId]);
      break;
    case "comment:created":
    case "comment:updated":
      store.upsertComment(event.comment);
      break;
    case "comment:deleted":
      store.removeComment(event.commentId);
      break;
    case "comments:sync":
      store.setComments(event.comments);
      break;
    case "canvas:focus":
      store.requestFocusPrototype(event.prototypeId);
      break;
    case "references:updated": {
      const prevCurating = new Set(store.curatingReferenceIds);
      const nextCurating = new Set(event.curatingReferenceIds ?? []);
      const completedCurations = (event.updatedIds ?? []).filter(
        (id) => prevCurating.has(id) && !nextCurating.has(id)
      );

      if (Array.isArray(event.references)) {
        store.applyReferencesUpdate({
          references: event.references,
          useCuratedReferences: event.useCuratedReferences,
          curatingReferenceIds: event.curatingReferenceIds,
          updatedIds: event.updatedIds
        });
      } else {
        if (Array.isArray(event.curatingReferenceIds)) {
          store.setCuratingReferenceIds(event.curatingReferenceIds);
        }
        refreshReferencesFromServer({ updatedIds: event.updatedIds });
      }

      if (completedCurations.length > 0) {
        const updatedRef = event.references?.find((r) => r.id === completedCurations[0]);
        store.showToast(
          updatedRef
            ? `Curación IA aplicada: "${updatedRef.title}"`
            : "Referencia curada y actualizada en tiempo real",
          "success"
        );
      }
      break;
    }
    case "ui:reload":
      window.location.reload();
      break;
  }
}

export function useCanvasSocket() {
  useEffect(() => {
    let disposed = false;

    let restored = false;
    const syncHostConversation = () => {
      const hostConv = readHostConversationId();
      if (hostConv && useCanvasStore.getState().activeConversationId !== hostConv) {
        useCanvasStore.getState().setActiveConversationId(hostConv);
      }
    };

    let uiContextTimer: number | null = null;
    let lastUiContextJson = "";
    const pushUiContext = () => {
      if (disposed) return;
      if (!restored) return;
      const state = useCanvasStore.getState();
      const convId = readHostConversationId() || state.activeConversationId;
      if (!convId) return;
      const payload = JSON.stringify({
        conversationId: convId,
        selectedPrototypeIds: state.selectedPrototypeIds,
        pinnedReferenceIds: state.pinnedReferenceIds,
        referenceMode: state.referenceMode,
        promptViewport: state.promptViewport,
        promptInteractive: state.promptInteractive
      });
      if (payload === lastUiContextJson) return;
      lastUiContextJson = payload;
      void apiFetch("api/ui-context", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: payload
      }).catch(() => {});
    };
    const scheduleUiContextPush = () => {
      if (uiContextTimer !== null) window.clearTimeout(uiContextTimer);
      uiContextTimer = window.setTimeout(() => {
        uiContextTimer = null;
        pushUiContext();
      }, 120);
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
    const unsubConv = useCanvasStore.subscribe((state, prev) => {
      if (state.activeConversationId !== prev.activeConversationId) {
        restored = false;
        lastUiContextJson = "";
        void sync();
      }
      if (state.selectedPrototypeIds !== prev.selectedPrototypeIds ||
          state.pinnedReferenceIds !== prev.pinnedReferenceIds ||
          state.referenceMode !== prev.referenceMode || state.promptViewport !== prev.promptViewport ||
          state.promptInteractive !== prev.promptInteractive) scheduleUiContextPush();
    });

    let checking = false, requested = false;
    async function sync() {
      if (disposed || document.hidden) return;
      if (checking) { requested = true; return; }
      checking = true;
      const initial = !restored;
      try {
        const response = await apiFetch("api/changes", { body: JSON.stringify({ initial }) });
        if (!response.ok) throw Error();
        const changes = await response.json();
        if (disposed) return;
        const store = useCanvasStore.getState();
        if (!store.connected) store.setConnected(true);
        if (changes.state) {
          void syncBackground(changes.state.backgroundVersion);
          applyRealtimeEvent({ ...changes.state, type: "state:sync" }, initial ? [] : changes.reload);
          if (initial) {
            restored = true;
            const valid = new Set(useCanvasStore.getState().prototypes.map(p => p.id));
            const ids: string[] = changes.selection?.selectedPrototypeIds ?? [];
            store.setSelectedPrototypeIds(ids.filter(id => valid.has(id)));
            if (!Array.isArray(changes.state.references)) refreshReferencesFromServer();
            scheduleUiContextPush();
          }
        }
        if (changes.focus) store.requestFocusPrototype(changes.focus);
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

    const handleMessage = (event: MessageEvent) => {
      const data = event.data;
      if (!data || typeof data !== "object" || typeof data.type !== "string") return;

      if (!event.source || !/^[a-z0-9-]+$/.test(data.prototypeId || "")) return;
      const source = document.querySelector<HTMLIFrameElement>(`iframe[data-prototype-id="${data.prototypeId}"]`);
      if (source?.contentWindow !== event.source &&
          document.querySelector<HTMLIFrameElement>(`iframe[data-player-prototype-id="${data.prototypeId}"]`)?.contentWindow !== event.source) return;
      const store = useCanvasStore.getState();

      const resolveIframe = (prototypeId: string) =>
        document.querySelector<HTMLIFrameElement>(
          `iframe[data-player-prototype-id="${prototypeId}"]`
        ) ||
        document.querySelector<HTMLIFrameElement>(
          `iframe[data-prototype-id="${prototypeId}"]`
        );

      if (data.type === "rq:element-picked") {
        const prototypeId = String(data.prototypeId);
        const iframe = resolveIframe(prototypeId);
        const iframeRect = iframe?.getBoundingClientRect();
        const scale =
          iframe && iframeRect && iframe.offsetWidth ? iframeRect.width / iframe.offsetWidth : 1;

        store.setDraftComment({
          anchorType: "dom",
          prototypeId,
          x: Number(data.relX) || 0,
          y: Number(data.relY) || 0,
          screenX: iframeRect
            ? iframeRect.left + (Number(data.relX) || 0) * scale
            : window.innerWidth / 2,
          screenY: iframeRect
            ? iframeRect.top + (Number(data.relY) || 0) * scale
            : window.innerHeight / 2,
          dom: data.dom as DomSnapshot
        });
      } else if (data.type === "rq:artboard-clicked") {
        const prototypeId = String(data.prototypeId);
        const iframe = resolveIframe(prototypeId);
        const iframeRect = iframe?.getBoundingClientRect();
        const scale =
          iframe && iframeRect && iframe.offsetWidth ? iframeRect.width / iframe.offsetWidth : 1;

        store.setDraftComment({
          anchorType: "artboard",
          prototypeId,
          x: Number(data.relX) || 0,
          y: Number(data.relY) || 0,
          screenX: iframeRect
            ? iframeRect.left + (Number(data.relX) || 0) * scale
            : window.innerWidth / 2,
          screenY: iframeRect
            ? iframeRect.top + (Number(data.relY) || 0) * scale
            : window.innerHeight / 2
        });
      } else if (data.type === "rq:pin-positions") {
        store.setLivePinPositions(String(data.prototypeId), data.positions || {});
      } else if (data.type === "rq:content-height") {
        const prototypeId = String(data.prototypeId);
        const canvasIframe = document.querySelector<HTMLIFrameElement>(
          `iframe[data-prototype-id="${prototypeId}"]`
        );
        if (
          canvasIframe?.contentWindow &&
          event.source === canvasIframe.contentWindow &&
          typeof data.height === "number" &&
          Number.isFinite(data.height)
        ) {
          store.setContentHeight(prototypeId, data.height);
        }
      } else if (data.type === "rq:bridge-ready") {
        const prototypeId = String(data.prototypeId);
        const iframe = resolveIframe(prototypeId);
        if (iframe?.contentWindow && event.source === iframe.contentWindow) {
          const isPlayer = iframe.hasAttribute("data-player-prototype-id");
          const proto = store.prototypes.find((p) => p.id === prototypeId);
          const bridgeMode = isPlayer
            ? store.mode === "pick"
              ? "pick"
              : "interact"
            : store.mode === "move" || store.mode === "format"
              ? "interact"
              : store.mode;
          iframe.contentWindow.postMessage(
            { type: "rq:set-mode", mode: bridgeMode, prototypeId },
            "*"
          );
          iframe.contentWindow.postMessage(
            { type: "rq:set-theme", hue: store.accentHue, intensity: store.accentIntensity },
            "*"
          );
          if (!isPlayer) {
            iframe.contentWindow.postMessage(
              {
                type: "rq:set-full-height",
                enabled: proto?.interactive === false && proto?.generationStatus !== "generating",
                baseViewportHeight: proto?.height ?? 780
              },
              "*"
            );
          }
          const selectors = store.comments
            .filter((c) => c.prototypeId === prototypeId && c.dom?.selector)
            .map((c) => ({ commentId: c.id, selector: c.dom!.selector }));
          iframe.contentWindow.postMessage(
            { type: "rq:track-selectors", selectors },
            "*"
          );
        }
      }
    };

    window.addEventListener("message", handleMessage);

    return () => {
      disposed = true;
      unsubConv();
      clearTimeout(hostSyncTimer);
      clearInterval(hostPollTimer);
      if (uiContextTimer !== null) clearTimeout(uiContextTimer);
      clearInterval(pollTimer);
      window.removeEventListener("rq:sync", sync);
      window.removeEventListener("message", handleMessage);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
      window.removeEventListener("pagehide", flushPendingSettings);
      window.removeEventListener("focus", handleVisibilityOrFocus);
    };
  }, []);
}

