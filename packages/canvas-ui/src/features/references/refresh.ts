import type { DesignReferenceEntry } from "@riquex/shared";
import { useCanvasStore } from "../../store/canvasStore";
import { apiFetch } from "../../lib/api";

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

// Merge a delayed operation into the current catalog. A snapshot taken when
// opening the editor could discard a newer upload from another panel.
export function replaceReference(updated: DesignReferenceEntry) {
  const state = useCanvasStore.getState();
  state.applyReferencesUpdate({
    references: state.references.map(r => r.id === updated.id ? updated : r),
    updatedIds: [updated.id]
  });
}

export function forgetReference(id: string) {
  const state = useCanvasStore.getState();
  state.setReferences(state.references.filter(r => r.id !== id));
}

export function startCuration(ids: string[]) {
  const { curatingReferenceIds, setCuratingReferenceIds } = useCanvasStore.getState();
  const added = new Set(ids.filter(id => !curatingReferenceIds.includes(id)));
  setCuratingReferenceIds([...curatingReferenceIds, ...added]);
  return function rollback() {
    setCuratingReferenceIds(useCanvasStore.getState().curatingReferenceIds.filter(id => !added.has(id)));
  };
}
