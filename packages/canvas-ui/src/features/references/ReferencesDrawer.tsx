import { DockSurface } from "../canvas/CanvasBackground";
import { useSideDrawerMotion } from "../../hooks/useSideDrawerMotion";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, Bookmark, Sparkles, Check, Upload, Plus, X } from "lucide-react";
import { M3_SPRING_FAST } from "../../lib/motion";
import { Tooltip } from "../../components/Tooltip";
import { CATEGORY_LABELS } from "./options";
import { Gallery, useGalleryFilters } from "./Gallery";
import { ReferenceDetail } from "./ReferenceDetail";
import { ExtractUrl } from "./ExtractUrl";
import { UploadImage } from "./UploadImage";
import { useLibrary } from "./useLibrary";
import { useExtraction } from "./useExtraction";
import { useUpload } from "./useUpload";

export function ReferencesDrawer() {
  const drawerMotion = useSideDrawerMotion();
  const library = useLibrary();
  const {
    referencesOpen, subView, selectedRef, setSelectedRefId, setSubView, references,
    useCuratedReferences, handleToggleAutoUse, setReferencesOpen
  } = library;
  // Keep unfinished captures, uploads and filters while switching between views.
  const filters = useGalleryFilters(references);
  const capture = useExtraction(library);
  const upload = useUpload(library);

  return (
    <AnimatePresence>
      {referencesOpen && (
        <motion.aside
          key="references-drawer"
          {...drawerMotion}
          className="rq-side-drawer os-squircle pointer-events-auto absolute bottom-[48px] right-0 top-[48px] z-40 flex w-[min(960px,calc(100%-16px))] flex-col rounded-l-[38px] p-5"
        >
          <DockSurface />
          {/* Top Bar */}
          <div className="relative mb-2 flex flex-wrap items-center justify-between gap-2.5 md:pr-10">
            <div className="flex min-w-0 items-center gap-2.5 pr-10 md:pr-0">
              {subView !== "gallery" || selectedRef ? (
                <motion.button
                  whileTap={{ scale: 0.92 }}
                  transition={M3_SPRING_FAST}
                  type="button"
                  aria-label="Volver a la biblioteca"
                  onClick={() => {
                    if (selectedRef) {
                      setSelectedRefId(null);
                    } else {
                      setSubView("gallery");
                    }
                  }}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--cs-surface)] text-[var(--cs-ink-2)] transition-colors hover:bg-[var(--cs-surface-high)] hover:text-[var(--cs-ink)]"
                >
                  <ArrowLeft className="h-4 w-4" />
                </motion.button>
              ) : (
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--cs-secondary-container)] text-[var(--cs-on-secondary)]">
                  <Bookmark className="h-4 w-4" />
                </div>
              )}
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="break-words text-[18px] font-semibold tracking-[-0.01em] text-[var(--cs-ink)]">
                    {selectedRef
                      ? selectedRef.title
                      : subView === "url"
                        ? "Añadir desde una web"
                        : subView === "upload"
                          ? "Añadir captura"
                          : "Biblioteca de referencias"}
                  </h2>

                </div>
                <p className="text-xs text-[var(--cs-ink-2)]">
                  {subView === "url"
                    ? "Después del análisis podrás guardar la página completa o elegir secciones."
                    : subView === "upload"
                      ? "Puedes editar el nombre y los detalles antes de guardar."
                      : selectedRef
                        ? `${selectedRef.sourceHostname} · ${CATEGORY_LABELS[selectedRef.category]} · ${selectedRef.tone} · ${selectedRef.register}`
                        : references.length ? "Fija hasta 3 referencias para tu próximo diseño." : "Tus referencias están disponibles en todas las conversaciones."}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 md:ml-auto">
              {subView === "gallery" && !selectedRef && references.length > 0 && (
                <>
                  <Tooltip
                    label={
                      useCuratedReferences
                        ? "Selección automática activada"
                        : "Selección automática desactivada"
                    }
                    description={
                      useCuratedReferences
                        ? "Sugiere referencias que coincidan con el estilo y la categoría del diseño."
                        : "Solo usará las referencias que fijes manualmente."
                    }
                    placement="bottom"
                  >
                    <motion.button
                      whileTap={{ scale: 0.94 }}
                      transition={M3_SPRING_FAST}
                      type="button"
                      aria-pressed={useCuratedReferences}
                      onClick={() => void handleToggleAutoUse()}
                      className={`flex h-8 items-center gap-1.5 rounded-full px-3 text-[11.5px] font-medium transition-colors ${
                        useCuratedReferences
                          ? "bg-[var(--cs-secondary-container)] text-[var(--cs-on-secondary)]"
                          : "bg-[var(--cs-surface)] text-[var(--cs-ink-2)] hover:bg-[var(--cs-surface-high)] hover:text-[var(--cs-ink)]"
                      }`}
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>Sugerencias<span className="hidden md:inline"> {useCuratedReferences ? "activadas" : "desactivadas"}</span></span>
                      {useCuratedReferences && <Check className="h-3 w-3 md:hidden" />}
                    </motion.button>
                  </Tooltip>

                  <motion.button
                    whileTap={{ scale: 0.94 }}
                    transition={M3_SPRING_FAST}
                    type="button"
                    onClick={() => setSubView("upload")}
                    className="flex h-8 items-center gap-1.5 rounded-full bg-[var(--cs-surface)] px-3 text-[11.5px] font-medium text-[var(--cs-ink-2)] transition-colors hover:bg-[var(--cs-surface-high)] hover:text-[var(--cs-ink)]"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span><span className="hidden md:inline">Subir captura</span><span className="md:hidden">Captura</span></span>
                  </motion.button>

                  <motion.button
                    whileTap={{ scale: 0.94 }}
                    transition={M3_SPRING_FAST}
                    type="button"
                    onClick={() => setSubView("url")}
                    className="flex h-8 items-center gap-1.5 rounded-full bg-[var(--cs-primary)] px-3.5 text-[11.5px] font-semibold text-[var(--cs-on-primary)] transition-opacity hover:opacity-92"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span><span className="hidden md:inline">Añadir web</span><span className="md:hidden">Web</span></span>
                  </motion.button>
                </>
              )}

              <motion.button
                whileTap={{ scale: 0.9 }}
                transition={M3_SPRING_FAST}
                type="button"
                aria-label="Cerrar biblioteca"
                onClick={() => setReferencesOpen(false)}
                className="absolute right-0 top-0 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--cs-surface)] text-[var(--cs-ink-2)] transition-colors hover:bg-[var(--cs-surface-high)] hover:text-[var(--cs-ink)]"
              >
                <X className="h-4 w-4" />
              </motion.button>
            </div>
          </div>

          {selectedRef ? (
            <ReferenceDetail key={selectedRef.id} library={library} selectedRef={selectedRef} />
          ) : subView === "upload" ? (
            <UploadImage upload={upload} />
          ) : subView === "url" ? (
            <ExtractUrl capture={capture} />
          ) : (
            <Gallery library={library} filters={filters} />
          )}
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
