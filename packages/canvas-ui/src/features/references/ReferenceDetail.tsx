import { Loader2, Wand2, Pencil, Check, Pin, Trash2 } from "lucide-react";
import { motion } from "motion/react";
import { M3_SPRING_FAST } from "../../lib/motion";
import { CaelestiaSelect } from "../../components/CaelestiaSelect";
import { CATEGORY_OPTIONS, TONE_OPTIONS, REGISTER_OPTIONS, DENSITY_OPTIONS } from "./options";
import type { Library } from "./useLibrary";
import type { DesignReferenceEntry } from "@riquex/shared";
import { ReferencePreview } from "./ReferencePreview";
import { useReferenceEditor } from "./useReferenceEditor";

export function ReferenceDetail({ library, selectedRef }: { library: Library; selectedRef: DesignReferenceEntry }) {
  const {
    curatingId, curatingReferenceIds, recentlyUpdatedReferenceIds, triggerAiCurate, pinnedReferenceIds,
    togglePinnedReference, showToast, pinReferenceWithMode, confirmDelete
  } = library;
  const {
    editing, setEditing, editTitle, setEditTitle, editCategory, setEditCategory, editTone, setEditTone,
    editRegister, setEditRegister, editDensity, setEditDensity, editIndustries, setEditIndustries,
    editTags, setEditTags, editAnatomy, setEditAnatomy, editNotes, setEditNotes, savingEdit, handleSaveEdit
  } = useReferenceEditor(selectedRef, library);
  const isCuratingSelected = Boolean(
    selectedRef && (curatingId === selectedRef.id || curatingReferenceIds.includes(selectedRef.id))
  );
  const isRecentlyUpdatedSelected = Boolean(
    selectedRef && recentlyUpdatedReferenceIds[selectedRef.id]
  );

  return (
    <div className="flex flex-1 flex-col gap-4 overflow-y-auto pr-1 md:flex-row">
      <ReferencePreview selectedRef={selectedRef} />
      <div className="flex w-full shrink-0 flex-col gap-2 md:w-[330px]">
        <div className="flex items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
            {isCuratingSelected ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--cs-secondary-container)] px-2.5 py-0.5 font-mono font-semibold text-[var(--cs-on-secondary)]">
                <Loader2 className="h-2.5 w-2.5 animate-spin" />
                <span>Curando IA…</span>
              </span>
            ) : (
              <span
                className={`rounded-full px-2.5 py-0.5 font-mono ${
                  selectedRef.curatedBy === "ai"
                    ? "bg-[var(--cs-secondary-container)] text-[var(--cs-on-secondary)]"
                    : "bg-[var(--cs-surface)] text-[var(--cs-ink-2)]"
                }`}
              >
                {selectedRef.curatedBy === "ai"
                  ? "Curada por IA"
                  : selectedRef.curatedBy === "user"
                    ? "Manual"
                    : "Auto"}
              </span>
            )}
            <span className="rounded-full bg-[var(--cs-surface)] px-2.5 py-0.5 font-mono text-[var(--cs-ink-3)]">
              usos: {selectedRef.usageCount}
            </span>
            {isRecentlyUpdatedSelected && !isCuratingSelected && (
              <span className="rounded-full bg-[var(--cs-primary)]/18 px-2 py-0.5 font-mono font-medium text-[var(--cs-primary)]">
                Actualizado
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={isCuratingSelected}
              onClick={() => void triggerAiCurate([selectedRef.id])}
              className="flex h-7 items-center gap-1 rounded-full bg-[var(--cs-surface)] px-2.5 text-[10.5px] font-medium text-[var(--cs-primary)] transition hover:bg-[var(--cs-surface-high)] disabled:cursor-wait disabled:opacity-75"
            >
              {isCuratingSelected ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Wand2 className="h-3 w-3" />
              )}
              <span>{isCuratingSelected ? "Curando…" : "Curar IA"}</span>
            </button>
            <button
              type="button"
              onClick={() => setEditing((v) => !v)}
              className={`flex h-7 items-center gap-1 rounded-full px-2.5 text-[10.5px] font-medium transition ${
                editing
                  ? "bg-[var(--cs-secondary-container)] text-[var(--cs-on-secondary)]"
                  : "bg-[var(--cs-surface)] text-[var(--cs-ink-2)] hover:bg-[var(--cs-surface-high)] hover:text-[var(--cs-ink)]"
              }`}
            >
              <Pencil className="h-3 w-3" />
              <span>{editing ? "Cancelar" : "Editar"}</span>
            </button>
          </div>
        </div>

        {isCuratingSelected && !editing && (
          <div className="os-squircle flex items-center gap-2 rounded-[16px] bg-[var(--cs-secondary-container)]/55 px-3.5 py-2.5 text-[11px] leading-snug text-[var(--cs-on-secondary)]">
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[var(--cs-primary)]" />
            <span>
              Codex está analizando la captura… esta ficha se actualizará en vivo al terminar.
            </span>
          </div>
        )}

        {editing ? (
          <div className="os-squircle flex flex-col gap-2.5 rounded-[20px] bg-[var(--cs-surface)] p-4 text-[11.5px]">
            <input
              type="text"
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              placeholder="Título"
              className="h-8 rounded-full bg-[var(--cs-shell)] px-3.5 text-[var(--cs-ink)] placeholder-[var(--cs-ink-3)] outline-none"
            />
            <div className="grid grid-cols-2 gap-2">
              <CaelestiaSelect
                compact
                ariaLabel="Categoría"
                value={editCategory}
                options={CATEGORY_OPTIONS}
                onChange={setEditCategory}
              />
              <CaelestiaSelect
                compact
                ariaLabel="Tono"
                value={editTone}
                options={TONE_OPTIONS}
                onChange={setEditTone}
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <CaelestiaSelect
                compact
                ariaLabel="Registro"
                value={editRegister}
                options={REGISTER_OPTIONS}
                onChange={setEditRegister}
              />
              <CaelestiaSelect
                compact
                ariaLabel="Densidad"
                value={editDensity}
                options={DENSITY_OPTIONS}
                onChange={setEditDensity}
              />
            </div>
            <input
              type="text"
              value={editIndustries}
              onChange={(e) => setEditIndustries(e.target.value)}
              placeholder="Industrias (separadas por coma)"
              className="h-8 rounded-full bg-[var(--cs-shell)] px-3.5 text-[var(--cs-ink)] placeholder-[var(--cs-ink-3)] outline-none"
            />
            <input
              type="text"
              value={editTags}
              onChange={(e) => setEditTags(e.target.value)}
              placeholder="Tags (separados por coma)"
              className="h-8 rounded-full bg-[var(--cs-shell)] px-3.5 text-[var(--cs-ink)] placeholder-[var(--cs-ink-3)] outline-none"
            />
            <textarea
              rows={3}
              value={editAnatomy}
              onChange={(e) => setEditAnatomy(e.target.value)}
              placeholder="Anatomía estructural"
              className="os-squircle rounded-[16px] bg-[var(--cs-shell)] p-3 text-[var(--cs-ink)] placeholder-[var(--cs-ink-3)] outline-none"
            />
            <textarea
              rows={2}
              value={editNotes}
              onChange={(e) => setEditNotes(e.target.value)}
              placeholder="Notas del curador"
              className="os-squircle rounded-[16px] bg-[var(--cs-shell)] p-3 text-[var(--cs-ink)] placeholder-[var(--cs-ink-3)] outline-none"
            />
            <button
              type="button"
              disabled={savingEdit}
              onClick={() => void handleSaveEdit()}
              className="flex h-8 items-center justify-center gap-1.5 rounded-full bg-[var(--cs-primary)] font-semibold text-[var(--cs-on-primary)]"
            >
              {savingEdit ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
              <span>Guardar cambios</span>
            </button>
          </div>
        ) : (
          <>
            <div
              className={`os-squircle flex flex-col gap-2 rounded-[20px] bg-[var(--cs-surface)] p-4 transition-shadow ${
                isRecentlyUpdatedSelected ? "ring-1 ring-[var(--cs-primary)]/55" : ""
              }`}
            >
              <span className="text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--cs-ink-3)]">
                Anatomía estructural
              </span>
              <p className="text-[12px] leading-relaxed text-[var(--cs-ink)]">
                {selectedRef.layoutAnatomy}
              </p>
              {(selectedRef.tags.length > 0 || selectedRef.industries.length > 0) && (
                <div className="mt-1 flex flex-wrap gap-1">
                  {selectedRef.industries.map((ind) => (
                    <span
                      key={`ind-${ind}`}
                      className="rounded-full bg-[var(--cs-secondary-container)]/60 px-2 py-0.5 text-[9.5px] text-[var(--cs-on-secondary)]"
                    >
                      {ind}
                    </span>
                  ))}
                  {selectedRef.tags.map((tag) => (
                    <span
                      key={`tag-${tag}`}
                      className="rounded-full bg-[var(--cs-surface-high)] px-2 py-0.5 font-mono text-[9.5px] text-[var(--cs-ink-2)]"
                    >
                      #{tag}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {selectedRef.whyItWorks.length > 0 && (
              <div
                className={`os-squircle flex flex-col gap-2 rounded-[20px] bg-[var(--cs-surface)] p-4 transition-shadow ${
                  isRecentlyUpdatedSelected ? "ring-1 ring-[var(--cs-primary)]/55" : ""
                }`}
              >
                <span className="text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--cs-ink-3)]">
                  Por qué funciona
                </span>
                <ul className="flex flex-col gap-1.5 text-[11.5px] leading-snug text-[var(--cs-ink-2)]">
                  {selectedRef.whyItWorks.map((w, i) => (
                    <li key={i} className="flex gap-2">
                      <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--cs-primary)]" />
                      <span>{w}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {selectedRef.avoidCopying.length > 0 && (
              <div className="os-squircle flex flex-col gap-2 rounded-[20px] bg-[var(--cs-surface)] p-4">
                <span className="text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--cs-ink-3)]">
                  Qué no copiar
                </span>
                <ul className="flex flex-col gap-1.5 text-[11.5px] leading-snug text-[var(--cs-ink-2)]">
                  {selectedRef.avoidCopying.map((item, i) => (
                    <li key={i} className="flex gap-2">
                      <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--cs-coral)]/75" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {selectedRef.userNotes && (
              <div className="os-squircle flex flex-col gap-1.5 rounded-[20px] bg-[var(--cs-surface)] p-3.5">
                <span className="text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--cs-ink-3)]">
                  Notas
                </span>
                <p className="text-[11.5px] text-[var(--cs-ink-2)]">{selectedRef.userNotes}</p>
              </div>
            )}
          </>
        )}

        <div className="mt-auto flex items-center gap-2 pt-1">
          {pinnedReferenceIds.includes(selectedRef.id) ? (
            <motion.button
              whileTap={{ scale: 0.95 }}
              transition={M3_SPRING_FAST}
              type="button"
              onClick={() => {
                togglePinnedReference(selectedRef.id);
                showToast("Referencia desfijada", "info");
              }}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-[var(--cs-secondary-container)] py-2.5 text-[12px] font-semibold text-[var(--cs-on-secondary)]"
            >
              <Pin className="h-3.5 w-3.5" />
              <span>Quitar del prompt</span>
            </motion.button>
          ) : (
            <>
              <motion.button
                whileTap={{ scale: 0.95 }}
                transition={M3_SPRING_FAST}
                type="button"
                onClick={() => pinReferenceWithMode(selectedRef.id, "faithful")}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-[var(--cs-primary)] py-2.5 text-[11.5px] font-semibold text-[var(--cs-on-primary)]"
              >
                <Pin className="h-3.5 w-3.5" />
                <span>Fijar Fiel</span>
              </motion.button>
              <motion.button
                whileTap={{ scale: 0.95 }}
                transition={M3_SPRING_FAST}
                type="button"
                onClick={() => pinReferenceWithMode(selectedRef.id, "inspire")}
                className="flex items-center justify-center gap-1 rounded-full bg-[var(--cs-surface)] px-3.5 py-2.5 text-[11.5px] font-medium text-[var(--cs-ink)] hover:bg-[var(--cs-surface-high)]"
              >
                <span>Inspiración</span>
              </motion.button>
            </>
          )}

          <motion.button
            whileTap={{ scale: 0.92 }}
            transition={M3_SPRING_FAST}
            type="button"
            onClick={() => confirmDelete(selectedRef)}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--cs-surface)] text-[var(--cs-ink-2)] transition-colors hover:bg-[var(--cs-surface-high)] hover:text-[var(--cs-coral)]"
          >
            <Trash2 className="h-4 w-4" />
          </motion.button>
        </div>
      </div>
    </div>
  );
}
