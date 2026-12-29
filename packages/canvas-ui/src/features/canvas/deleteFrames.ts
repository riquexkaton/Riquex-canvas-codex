import { useCanvasStore } from "../../store/canvasStore";
import { apiFetch } from "../../lib/api";

export function confirmDeleteFrames(ids: string[], neko = false) {
  const state = useCanvasStore.getState();
  const selected = new Set(ids);
  const frames = state.prototypes.filter(p =>
    p.linkedConversationId === state.activeConversationId && selected.has(p.id)
  );
  if (!frames.length || state.dialog) return;
  if (frames.some(p => p.generationStatus === "generating" || state.reviewingIds.includes(p.id))) {
    state.showToast("Espera a que termine la operación o cancélala antes de eliminar.", "warn");
    return;
  }
  // Freeze the exact selection shown in the confirmation, even if the panel syncs.
  const targets = frames.map(p => p.id);
  const count = targets.length;
  const single = count === 1;
  const title = frames[0].title;
  state.setDialog({
    kind: "confirm",
    title: single ? "Eliminar frame" : `Eliminar ${count} frames`,
    message: single
      ? `¿Quieres eliminar «${title}» y sus comentarios?`
      : `¿Quieres eliminar los ${count} frames seleccionados y sus comentarios? Esta acción no se puede deshacer.`,
    confirmLabel: single ? "Eliminar" : `Eliminar ${count}`,
    danger: true,
    neko,
    onConfirm: async () => {
      const response = await apiFetch(single ? "api/prototypes/" + targets[0] : "api/prototypes", {
        method: "DELETE",
        body: JSON.stringify({ ids: targets })
      });
      const result = await response.json();
      if (!response.ok || !result.deleted?.length) {
        state.showToast(result.error || "No se pudo eliminar la selección.", "error");
        return;
      }
      state.removePrototypes(result.deleted);
      if (result.failed.length) {
        state.showToast(`Se eliminaron ${result.deleted.length} de ${count} frames. Vuelve a intentarlo con los restantes.`, "warn");
      } else if (result.commentsPending) {
        state.showToast("Se eliminaron los frames, pero no sus comentarios.", "warn");
      } else {
        state.showToast(single ? `Frame «${title}» eliminado` : `${count} frames eliminados`, "info");
      }
    }
  });
}
