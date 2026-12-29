import { UiContextPayloadSchema, type UiContextPayload } from "@riquex/shared";
import { readHostConversationId } from "../../store/preferences";
import { useCanvasStore } from "../../store/canvasStore";
import { apiFetch } from "../../lib/api";

function restoreUiContext(selection: unknown, hasReferences: boolean) {
  const state = useCanvasStore.getState();
  const parsed = UiContextPayloadSchema.safeParse(selection);
  if (!parsed.success || parsed.data.conversationId !== state.activeConversationId) return;
  const saved = parsed.data;
  const frames = new Set(state.prototypes.filter(p => p.linkedConversationId === saved.conversationId).map(p => p.id));
  const references = new Set(state.references.map(r => r.id));
  const selectedPrototypeIds = saved.selectedPrototypeIds.filter(id => frames.has(id));
  // Older servers load the library separately. Its response will prune stale pins.
  useCanvasStore.setState({
    selectedPrototypeIds,
    lastActiveId: selectedPrototypeIds.length === 1 ? selectedPrototypeIds[0] : null,
    pinnedReferenceIds: saved.pinnedReferenceIds.filter(id => !hasReferences || references.has(id)).slice(-3),
    referenceMode: saved.referenceMode,
    promptViewport: saved.promptViewport,
    promptInteractive: saved.promptInteractive
  });
}

// One in-flight write per mounted reader. The next successful poll retries an
// unconfirmed selection even when the user has returned to the previous one.
export function selectionSync(onConversationChange: () => void) {
  let disposed = false;
  let restored = false;
  let uiContextTimer: number | null = null;
  let confirmedContext = "";
  let writingContext = false;
  let contextPending = false;
  const pushUiContext = async () => {
    if (disposed || !restored || writingContext) return;
    const state = useCanvasStore.getState();
    const convId = readHostConversationId() || state.activeConversationId;
    if (!convId || convId !== state.activeConversationId) return;
    const payload = JSON.stringify({
      conversationId: convId,
      selectedPrototypeIds: state.selectedPrototypeIds,
      pinnedReferenceIds: state.pinnedReferenceIds,
      referenceMode: state.referenceMode,
      promptViewport: state.promptViewport,
      promptInteractive: state.promptInteractive
    } satisfies UiContextPayload);
    contextPending = false;
    if (payload === confirmedContext) return;
    writingContext = true;
    const response = await apiFetch("api/ui-context", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: payload
    }).catch(() => null);
    writingContext = false;
    if (disposed) return;
    // Only one write at a time. If the reply was lost, even a return to the
    // previous selection needs confirmation on the next successful sync.
    confirmedContext = response?.ok && convId === useCanvasStore.getState().activeConversationId ? payload : "";
    if (contextPending) scheduleUiContextPush();
    else if (!response?.ok) contextPending = true;
  };
  const scheduleUiContextPush = () => {
    if (disposed || !restored) return;
    contextPending = true;
    if (writingContext) return;
    if (uiContextTimer !== null) window.clearTimeout(uiContextTimer);
    uiContextTimer = window.setTimeout(() => {
      uiContextTimer = null;
      void pushUiContext();
    }, 120);
  };

  const unsubConv = useCanvasStore.subscribe((state, prev) => {
    if (state.activeConversationId !== prev.activeConversationId) {
      restored = false;
      confirmedContext = "";
      onConversationChange();
    }
    if (state.selectedPrototypeIds !== prev.selectedPrototypeIds ||
        state.pinnedReferenceIds !== prev.pinnedReferenceIds ||
        state.referenceMode !== prev.referenceMode || state.promptViewport !== prev.promptViewport ||
        state.promptInteractive !== prev.promptInteractive) scheduleUiContextPush();
  });

  return {
    get restored() { return restored; },
    restore(selection: unknown, hasReferences: boolean) {
      restoreUiContext(selection, hasReferences);
      restored = true;
      scheduleUiContextPush();
    },
    retry() {
      if (contextPending && !writingContext && uiContextTimer === null) scheduleUiContextPush();
    },
    dispose() {
      disposed = true;
      unsubConv();
      if (uiContextTimer !== null) window.clearTimeout(uiContextTimer);
    }
  };
}
