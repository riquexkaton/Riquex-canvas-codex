import { useEffect, useMemo, useRef, useState } from "react";
import type { DesignReferenceEntry } from "@riquex/shared";
import { forgetReference, startCuration } from "./refresh";
import { apiFetch } from "../../lib/api";
import type { SubViewMode } from "./options";
import { useReferenceSelection } from "./selectors";

export type Library = ReturnType<typeof useLibrary>;

export function useLibrary() {
  const selection = useReferenceSelection();
  const {
    referencesOpen, references, useCuratedReferences, activeConversationId, setDialog, setCuratingReferenceIds,
    applyReferencesUpdate, togglePinnedReference, setReferenceMode, setUseCuratedReferences, showToast, pinnedReferenceIds
  } = selection;
  const [loading, setLoading] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [selectedRefId, setSelectedRefId] = useState<string | null>(null);
  const [subView, setSubView] = useState<SubViewMode>("gallery");
  const [curatingId, setCuratingId] = useState<string | null>(null);

  const selectedRef = useMemo(
    () => (selectedRefId ? references.find((r) => r.id === selectedRefId) ?? null : null),
    [references, selectedRefId]
  );

  const latestRead = useRef(0);
  const loadReferences = async () => {
    const serial = ++latestRead.current;
    setLoading(true);
    setLoadFailed(false);
    try {
      const res = await apiFetch("api/references");
      if (!res.ok) throw new Error("references");
      const data = await res.json();
      if (serial !== latestRead.current) return;
      if (!Array.isArray(data?.references)) throw new Error("references");
      applyReferencesUpdate({
        references: data.references,
        useCuratedReferences: typeof data.useCuratedReferences === "boolean" ? data.useCuratedReferences : undefined,
        curatingReferenceIds: Array.isArray(data.curatingReferenceIds) ? data.curatingReferenceIds : undefined
      });
    } catch {
      if (serial === latestRead.current) setLoadFailed(true);
    } finally {
      if (serial === latestRead.current) setLoading(false);
    }
  };

  useEffect(() => {
    if (referencesOpen) {
      void loadReferences();
    } else {
      setSubView("gallery");
      setSelectedRefId(null);
    }
  }, [referencesOpen]);

  // Clear stale selection if the open reference was removed externally
  useEffect(() => {
    if (selectedRefId && !selectedRef && !loading) {
      setSelectedRefId(null);
    }
  }, [selectedRefId, selectedRef, loading]);

  const handleToggleAutoUse = async () => {
    const next = !useCuratedReferences;
    setUseCuratedReferences(next);
    showToast(
      next
        ? "Auto-inspiración con tu biblioteca activada"
        : "Auto-inspiración desactivada (solo usará las referencias que fijes)",
      "info"
    );
    await apiFetch("api/references/config", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ useCuratedReferences: next })
    }).catch(() => {});
  };

  const confirmDelete = (ref: DesignReferenceEntry) => {
    setDialog({
      kind: "confirm",
      title: "Eliminar referencia",
      message: `¿Seguro que quieres eliminar "${ref.title}" de tu biblioteca global? Esta acción borra las capturas del disco.`,
      confirmLabel: "Eliminar",
      danger: true,
      onConfirm: async () => {
        const res = await apiFetch(`api/references/${encodeURIComponent(ref.id)}`, {
          method: "DELETE"
        });
        if (res.ok) {
          forgetReference(ref.id);
          if (selectedRefId === ref.id) setSelectedRefId(null);
          showToast("Referencia eliminada de la biblioteca", "info");
        }
      }
    });
  };

  const triggerAiCurate = async (referenceIds: string[]) => {
    if (referenceIds.length === 0) return;
    setCuratingId(referenceIds[0]);
    const rollback = startCuration(referenceIds);
    try {
      const res = await apiFetch("api/references/curate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          referenceIds,
          conversationId: activeConversationId
        })
      });
      const data = await res.json().catch(() => ({}));
      if (Array.isArray(data?.curatingReferenceIds)) {
        setCuratingReferenceIds(data.curatingReferenceIds);
      }
      if (res.ok && data?.dispatched) {
        showToast(
          "Curando con IA… los cambios aparecerán aquí en tiempo real",
          "success"
        );
      } else {
        rollback();
        showToast(data?.reason || "No se pudo enviar a curación con IA.", "warn");
      }
    } catch {
      rollback();
      showToast("Error de red al solicitar curación con IA.", "error");
    } finally {
      setCuratingId(null);
    }
  };

  const pinReferenceWithMode = (refId: string, mode: "faithful" | "inspire") => {
    const alreadyPinned = pinnedReferenceIds.includes(refId);
    setReferenceMode(mode);
    if (!alreadyPinned) {
      if (pinnedReferenceIds.length >= 3) {
        showToast("Máximo 3 referencias fijadas (se reemplazó la más antigua)", "info");
      }
      togglePinnedReference(refId);
    }
    showToast(
      mode === "faithful"
        ? "Fijada en MODO FIEL (leerá captura + tokens + estructura)"
        : "Fijada como Inspiración estructural",
      "success"
    );
  };

  return {
    ...selection, loading, loadFailed, loadReferences, subView, setSubView, selectedRef, setSelectedRefId,
    curatingId, handleToggleAutoUse, pinReferenceWithMode, triggerAiCurate, confirmDelete
  };
}
