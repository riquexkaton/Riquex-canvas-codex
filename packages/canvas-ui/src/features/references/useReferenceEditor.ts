import { useEffect, useState } from "react";
import type { Library } from "./useLibrary";
import type { DesignReferenceEntry, ReferenceCategory, ReferenceTone, ReferenceRegister, ReferenceDensity, UpdateReferenceInput } from "@riquex/shared";
import { replaceReference } from "./refresh";
import { apiFetch } from "../../lib/api";

export function useReferenceEditor(selectedRef: DesignReferenceEntry, { showToast }: Library) {
  const [editing, setEditing] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [editCategory, setEditCategory] = useState<ReferenceCategory>("hero");
  const [editTone, setEditTone] = useState<ReferenceTone>("dark");
  const [editRegister, setEditRegister] = useState<ReferenceRegister>("brand");
  const [editDensity, setEditDensity] = useState<ReferenceDensity>("balanced");
  const [editIndustries, setEditIndustries] = useState("");
  const [editTags, setEditTags] = useState("");
  const [editAnatomy, setEditAnatomy] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  // Keep inline edit fields hydrated with live updates whenever not actively editing
  useEffect(() => {
    if (!selectedRef || editing) return;
    setEditTitle(selectedRef.title);
    setEditCategory(selectedRef.category);
    setEditTone(selectedRef.tone);
    setEditRegister(selectedRef.register);
    setEditDensity(selectedRef.density);
    setEditIndustries(selectedRef.industries.join(", "));
    setEditTags(selectedRef.tags.join(", "));
    setEditAnatomy(selectedRef.layoutAnatomy);
    setEditNotes(selectedRef.userNotes);
  }, [selectedRef, editing]);

  const handleSaveEdit = async () => {
    if (!selectedRef || savingEdit) return;
    setSavingEdit(true);
    try {
      const res = await apiFetch(`api/references/${encodeURIComponent(selectedRef.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: editTitle.trim() || selectedRef.title,
          category: editCategory,
          tone: editTone,
          register: editRegister,
          density: editDensity,
          industries: editIndustries
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          tags: editTags
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          layoutAnatomy: editAnatomy.trim() || selectedRef.layoutAnatomy,
          userNotes: editNotes.trim(),
          curatedBy: "user"
        } satisfies UpdateReferenceInput)
      });
      const data = await res.json();
      if (res.ok && data?.ok && data.reference) {
        replaceReference(data.reference as DesignReferenceEntry);
        setEditing(false);
        showToast("Ficha actualizada correctamente", "success");
      } else {
        showToast(data?.error || "No se pudo actualizar la ficha.", "error");
      }
    } finally {
      setSavingEdit(false);
    }
  };

  return {
    editing, setEditing, editTitle, setEditTitle, editCategory, setEditCategory, editTone, setEditTone,
    editRegister, setEditRegister, editDensity, setEditDensity, editIndustries, setEditIndustries,
    editTags, setEditTags, editAnatomy, setEditAnatomy, editNotes, setEditNotes, savingEdit, handleSaveEdit
  };
}
