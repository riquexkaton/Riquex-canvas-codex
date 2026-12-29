import { Check, Loader2, Bookmark, Wand2 } from "lucide-react";
import { motion } from "motion/react";
import { M3_SPRING_FAST } from "../../lib/motion";
import { CaelestiaSelect } from "../../components/CaelestiaSelect";
import { SECTION_CATEGORY_OPTIONS, TONE_OPTIONS } from "./options";
import { Tooltip } from "../../components/Tooltip";
import { apiUrl } from "../../lib/api";
import type { Extraction, SectionDraftOverrides } from "./useExtraction";

function stagingImageUrl(extractionId: string, imagePath: string): string {
  const fileName = imagePath.split(/[\\/]/).pop() || "sec-01-desktop.jpg";
  return apiUrl(
    `api/references/staging/${encodeURIComponent(extractionId)}/${encodeURIComponent(fileName)}`
  );
}

export function CapturedSections({ capture }: { capture: Extraction }) {
  const {
    extraction, fullPageTitle, setFullPageTitle, fullPageNote, setFullPageNote, savingFullPage, savedFullPage,
    handleSaveFullPage, savedSectionIds, savingSectionIds, sectionDrafts, setSectionDrafts, handleSaveSection
  } = capture;
  return (
    <div className={extraction ? "flex-1 overflow-y-auto pr-1" : "hidden"}>

      {extraction && (
        <div className="flex flex-col gap-4">
          {/* Featured Full-Page Card */}
          <div className="os-squircle flex flex-col gap-3 rounded-[22px] bg-[var(--cs-surface)] p-4 md:flex-row">
            {extraction.fullPageImagePath && (
              <div className="h-44 w-full shrink-0 overflow-hidden os-squircle rounded-[14px] bg-[var(--cs-canvas)] md:w-56">
                <img
                  src={stagingImageUrl(
                    extraction.extractionId,
                    extraction.fullPageImagePath
                  )}
                  alt="Full page preview"
                  className="h-full w-full object-cover object-top"
                />
              </div>
            )}
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-[var(--cs-primary)] px-2.5 py-0.5 text-[10px] font-semibold text-[var(--cs-on-primary)]">
                  Página completa
                </span>
                <span className="font-mono text-[10.5px] text-[var(--cs-ink-2)]">
                  {extraction.sections.length} bandas · {extraction.paletteSummary.tone} ·{" "}
                  {extraction.fontFamilies.slice(0, 2).join(" + ") || "Sans"}
                </span>
                {extraction.googleFontsUrls.length > 0 && (
                  <span className="rounded-full bg-[var(--cs-secondary-container)] px-2 py-0.5 text-[9.5px] font-medium text-[var(--cs-on-secondary)]">
                    Google Fonts detectadas
                  </span>
                )}
              </div>
              <input
                type="text"
                aria-label="Título de la página"
                value={fullPageTitle}
                onChange={(e) => setFullPageTitle(e.target.value)}
                className="h-8 rounded-full bg-[var(--cs-surface-high)] px-3 text-[12px] font-medium text-[var(--cs-ink)] outline-none"
              />
              <input
                type="text"
                aria-label="Nota de la página"
                value={fullPageNote}
                onChange={(e) => setFullPageNote(e.target.value)}
                placeholder="Nota opcional sobre el sistema visual de la página…"
                className="h-8 rounded-full bg-[var(--cs-surface-high)] px-3 text-[11px] text-[var(--cs-ink)] placeholder-[var(--cs-ink-3)] outline-none"
              />
              <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={savingFullPage || savedFullPage}
                  onClick={() => void handleSaveFullPage(false)}
                  className={`flex h-8 items-center gap-1.5 rounded-full px-3.5 text-[11.5px] font-semibold transition ${
                    savedFullPage
                      ? "bg-[var(--cs-secondary-container)] text-[var(--cs-on-secondary)]"
                      : "bg-[var(--cs-primary)] text-[var(--cs-on-primary)]"
                  }`}
                >
                  {savedFullPage ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      <span>Página guardada</span>
                    </>
                  ) : savingFullPage ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Guardando…</span>
                    </>
                  ) : (
                    <>
                      <Bookmark className="h-3.5 w-3.5" />
                      <span>Guardar página completa</span>
                    </>
                  )}
                </button>
                {!savedFullPage && (
                  <button
                    type="button"
                    disabled={savingFullPage}
                    onClick={() => void handleSaveFullPage(true)}
                    className="flex h-8 items-center gap-1.5 rounded-full bg-[var(--cs-secondary-container)] px-3.5 text-[11.5px] font-semibold text-[var(--cs-on-secondary)]"
                  >
                    <Wand2 className="h-3.5 w-3.5" />
                    <span>Guardar + Curar IA</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Individual Section Cards */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {extraction.sections.map((sec) => {
              const isSaved = Boolean(savedSectionIds[sec.sectionId]);
              const isSaving = Boolean(savingSectionIds[sec.sectionId]);
              const draft = sectionDrafts[sec.sectionId] ?? {
                title: `${extraction.hostname} — ${sec.suggestedTitle}`,
                category: sec.suggestedCategory,
                tone: sec.sectionTone ?? extraction.paletteSummary.tone,
                note: ""
              };
              const patchDraft = (patch: Partial<SectionDraftOverrides>) =>
                setSectionDrafts((prev) => ({
                  ...prev,
                  [sec.sectionId]: { ...draft, ...patch }
                }));

              return (
                <div
                  key={sec.sectionId}
                  className="os-squircle flex flex-col overflow-hidden rounded-[20px] bg-[var(--cs-surface)]"
                >
                  <div className="relative aspect-[16/10] w-full overflow-hidden bg-[var(--cs-canvas)]">
                    <img
                      src={stagingImageUrl(extraction.extractionId, sec.desktopImagePath)}
                      alt={draft.title}
                      className="h-full w-full object-cover object-top"
                    />
                    <span className="absolute left-2.5 top-2.5 rounded-full bg-[var(--cs-shell)]/90 px-2.5 py-0.5 font-mono text-[10px] font-medium text-[var(--cs-ink)]">
                      {sec.bbox.width}×{sec.bbox.height}
                      {sec.metrics.truncated ? " (recortada)" : ""}
                    </span>
                  </div>
                  <div className="flex flex-1 flex-col gap-2 p-3.5">
                    <input
                      type="text"
                      aria-label="Título de la sección"
                      value={draft.title}
                      onChange={(e) => patchDraft({ title: e.target.value })}
                      className="h-7 w-full rounded-full bg-[var(--cs-shell)] px-3 text-[11.5px] font-semibold text-[var(--cs-ink)] outline-none"
                    />
                    <div className="grid grid-cols-2 gap-1.5">
                      <CaelestiaSelect
                        compact
                        ariaLabel="Categoría de sección"
                        value={draft.category}
                        options={SECTION_CATEGORY_OPTIONS}
                        onChange={(cat) => patchDraft({ category: cat })}
                      />
                      <CaelestiaSelect
                        compact
                        ariaLabel="Tono de sección"
                        value={draft.tone}
                        options={TONE_OPTIONS}
                        onChange={(t) => patchDraft({ tone: t })}
                      />
                    </div>
                    <p className="truncate font-mono text-[9.5px] text-[var(--cs-ink-3)]">
                      {sec.metrics.layoutType} · {sec.metrics.fontFamilies[0] || "sans"} ·
                      H:{sec.metrics.headingPx ?? "?"}px · {sec.metrics.backgroundColor || "auto"}
                    </p>
                    <input
                      type="text"
                      aria-label="Nota de la sección"
                      value={draft.note}
                      onChange={(e) => patchDraft({ note: e.target.value })}
                      placeholder="Nota opcional (qué te gustó)…"
                      className="h-7 w-full rounded-full bg-[var(--cs-shell)] px-3 text-[10.5px] text-[var(--cs-ink)] placeholder-[var(--cs-ink-3)] outline-none"
                    />
                    <div className="mt-auto flex items-center gap-1.5 pt-1">
                      <motion.button
                        whileTap={{ scale: 0.96 }}
                        transition={M3_SPRING_FAST}
                        type="button"
                        aria-label={isSaving ? "Guardando sección" : undefined}
                        disabled={isSaved || isSaving}
                        onClick={() => void handleSaveSection(sec, false)}
                        className={`flex h-8 flex-1 items-center justify-center gap-1.5 rounded-full text-[11px] font-semibold transition-colors ${
                          isSaved
                            ? "bg-[var(--cs-secondary-container)] text-[var(--cs-on-secondary)]"
                            : "bg-[var(--cs-primary)] text-[var(--cs-on-primary)] hover:opacity-92"
                        }`}
                      >
                        {isSaved ? (
                          <>
                            <Check className="h-3.5 w-3.5" />
                            <span>Guardada</span>
                          </>
                        ) : isSaving ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <>
                            <Bookmark className="h-3.5 w-3.5" />
                            <span>Guardar</span>
                          </>
                        )}
                      </motion.button>
                      {!isSaved && (
                        <Tooltip label="Guardar y curar dirección de arte con IA" placement="top">
                          <button
                            type="button"
                            disabled={isSaving}
                            onClick={() => void handleSaveSection(sec, true)}
                            className="flex h-8 items-center gap-1 rounded-full bg-[var(--cs-secondary-container)] px-3 text-[11px] font-semibold text-[var(--cs-on-secondary)]"
                          >
                            <Wand2 className="h-3 w-3" />
                            <span>+ IA</span>
                          </button>
                        </Tooltip>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
