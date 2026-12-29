import type { PrototypeMeta } from "@riquex/shared";
import { apiFetch } from "../../lib/api";
import { useCanvasStore } from "../../store/canvasStore";

// The store owns the visible progress. A local token identifies the request
// that may update it, even if another review starts after a cancellation.
const requests = new Map<string, symbol>();

export function cancelReview(id: string) {
  requests.delete(id);
  useCanvasStore.getState().setReviewing(id, false);
}

export function useReviewing(id: string) {
  return useCanvasStore(s => s.reviewingIds.includes(id));
}

export async function requestReview(frame: PrototypeMeta, mode: "report" | "fix", origin: "board" | "menu") {
  const { id } = frame;
  const { activeConversationId, reviewingIds, setReviewing, showToast } = useCanvasStore.getState();
  const menu = origin === "menu";
  if (reviewingIds.includes(id)) {
    if (menu) showToast("Este frame ya se está revisando.", "info");
    return "busy";
  }
  const conversationId = frame.linkedConversationId ?? activeConversationId;
  if (!conversationId) {
    showToast("Vincula primero este frame a una conversación para revisarlo.", "warn");
    return "unlinked";
  }
  const token = Symbol();
  requests.set(id, token);
  const current = () => requests.get(id) === token && useCanvasStore.getState().reviewingIds.includes(id);
  setReviewing(id, true);
  if (menu) {
    const intent = mode === "fix" ? "para revisión y corrección visual" : "(solo diagnóstico visual)";
    showToast(`Auditando "${frame.title}" ${intent}…`, "info");
  }
  try {
    const res = await apiFetch(`api/prototypes/${encodeURIComponent(id)}/visual-review`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ conversationId, mode })
    });
    const data = await res.json().catch(() => ({}));
    if (!current()) return "cancelled";
    if (res.ok && data?.dispatched) {
      if (data.prototype?.id === id) useCanvasStore.getState().upsertPrototype(data.prototype);
      const count = Number(data.findingsCount ?? 0);
      const shots = Number(data.screenshotsCount ?? 1);
      const time = menu ? "" : ` · ${((Number(data.durationMs) || 0) / 1000).toFixed(1)}s`;
      const label = menu ? "Revisión visual enviada" : "Revisión enviada";
      showToast(`${label} (${count} alerta${count === 1 ? "" : "s"} DOM · ${shots} captura${shots === 1 ? "" : "s"}${time})`, "success");
      return "sent";
    }
    if (data?.cancelled) {
      showToast("Revisión cancelada", "info");
      return "cancelled";
    }
    const warning = menu ? "No se pudo iniciar la revisión visual." : "No se pudo iniciar la revisión. Pulsa Reintentar.";
    showToast(data?.reason || warning, "warn");
    return "failed";
  } catch {
    if (!current()) return "cancelled";
    showToast(menu ? "Error de red al iniciar la revisión visual." : "Comprueba la conexión y pulsa Reintentar.", "error");
    return "failed";
  } finally {
    if (requests.get(id) === token) cancelReview(id);
  }
}
