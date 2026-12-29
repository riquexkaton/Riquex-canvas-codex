import type { ImpeccableRunInput, PromptIntentMode, PrototypeMeta, ReferenceMode, ViewportPreset } from "@riquex/shared";
import { apiFetch } from "../../lib/api";
import { useCanvasStore } from "../../store/canvasStore";

type PromptRequest = {
  conversationId: string | null;
  prompt: string;
  viewport: ViewportPreset;
  interactive: boolean;
  intentMode: PromptIntentMode;
  useCuratedReferences: boolean;
  pinnedReferenceIds: string[];
  referenceMode: ReferenceMode;
  selectedPrototypeId: string | null;
  images: { name: string; dataUrl: string }[];
};

type Reply = {
  dispatched?: boolean;
  cancelled?: boolean;
  reason?: string;
  isNewFrame?: boolean;
  conversationId?: string;
  prototypes?: PrototypeMeta[];
  prototype?: PrototypeMeta;
  targetPrototype?: PrototypeMeta;
};

// apiFetch owns the single delivery to the host and rolls back its reservation
// on rejection. The composer owns the draft until this acknowledgement arrives.
export async function sendPrompt(path: "api/prompt", body: PromptRequest): Promise<Reply>;
export async function sendPrompt(path: "api/impeccable/run", body: ImpeccableRunInput): Promise<Reply>;
export async function sendPrompt(path: string, body: PromptRequest | ImpeccableRunInput): Promise<Reply> {
  const response = await apiFetch(path, { method: "POST", body: JSON.stringify(body) });
  const reply: Reply = await response.json().catch(() => ({}));
  return response.ok ? reply : { reason: reply.reason };
}

export function applyPromptReply(data: Reply, request: PromptRequest) {
  const { conversationId: activeConversationId, pinnedReferenceIds } = request;
  const { setActiveConversationId, linkPrototypeReference, showToast,
    upsertPrototype, requestFocusPrototype } = useCanvasStore.getState();
  if (typeof data.conversationId === "string" && data.conversationId.trim()) {
    const nextConvId = data.conversationId.trim();
    if (nextConvId !== activeConversationId) {
      setActiveConversationId(nextConvId);
      const sidecarUi = (
        window as unknown as {
          sidecar?: { ui?: { toggleConversation?: (id: string) => void } };
        }
      ).sidecar?.ui;
      sidecarUi?.toggleConversation?.(nextConvId);
    }
  }
  const createdList = Array.isArray(data.prototypes)
    ? data.prototypes
    : data.prototype
      ? [data.prototype]
      : [];
  const primaryPinnedId = pinnedReferenceIds[0] ?? null;
  for (const created of createdList) {
    if (created && typeof created.id === "string") {
      upsertPrototype(created);
      if (primaryPinnedId) {
        linkPrototypeReference(created.id, primaryPinnedId);
      }
    }
  }
  if (createdList[0] && typeof createdList[0].id === "string") {
    requestFocusPrototype(createdList[0].id);
  }
  const editedTitle =
    typeof data.targetPrototype?.title === "string" && data.targetPrototype.title
      ? data.targetPrototype.title
      : null;
  showToast(
    createdList.length > 1
      ? `Generando ${createdList.length} frames en paralelo…`
      : createdList.length === 1
        ? "Generando nuevo frame…"
        : editedTitle
          ? `Editando "${editedTitle}"…`
          : "Enviado a Codex…",
    "success"
  );
}

export function canSubmit(sending: boolean) {
  return !sending && useCanvasStore.getState().launcherOpen;
}

export function focusCreatedFrame(prototype: PrototypeMeta) {
  const { upsertPrototype, requestFocusPrototype } = useCanvasStore.getState();
  upsertPrototype(prototype);
  requestFocusPrototype(prototype.id);
}
