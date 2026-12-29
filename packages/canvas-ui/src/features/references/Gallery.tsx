import { useMemo, useState } from "react";
import { Layers, Globe, ImagePlus, RefreshCw, Search, X, LayoutGrid, Loader2, Pin, Trash2 } from "lucide-react";
import { motion } from "motion/react";
import { M3_SPRING_FAST } from "../../lib/motion";
import { MorphPill, PillGroup } from "../../components/MorphPill";
import { apiUrl } from "../../lib/api";
import type { Library } from "./useLibrary";
import type { ReferenceTone } from "@riquex/shared";
import { CATEGORY_GROUPS, CATEGORY_LABELS, type CategoryGroup } from "./options";

type Filters = ReturnType<typeof useGalleryFilters>;

export function useGalleryFilters(references: Library["references"]) {
  const [group, setGroup] = useState<CategoryGroup>("all");
  const [toneFilter, setToneFilter] = useState<"all" | ReferenceTone>("all");
  const [query, setQuery] = useState("");
  const resetFilters = () => {
    setQuery("");
    setGroup("all");
    setToneFilter("all");
  };
  const normalizeSearch = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const filteredReferences = useMemo(() => {
    const activeGroup = CATEGORY_GROUPS.find((g) => g.id === group);
    const q = normalizeSearch(query.trim());
    return references.filter((ref) => {
      if (activeGroup && activeGroup.matches.length > 0 && !activeGroup.matches.includes(ref.category)) {
        return false;
      }
      if (toneFilter !== "all" && ref.tone !== toneFilter) return false;
      if (!q) return true;
      const blob = [
        ref.title,
        ref.sourceHostname,
        ref.category,
        CATEGORY_LABELS[ref.category],
        CATEGORY_GROUPS.find(g => g.matches.includes(ref.category))?.label,
        ref.layoutAnatomy,
        ref.industries.join(" "),
        ref.tags.join(" "),
        ref.userNotes
      ]
        .join(" ");
      return normalizeSearch(blob).includes(q);
    });
  }, [references, group, toneFilter, query]);

  return { query, setQuery, toneFilter, setToneFilter, group, setGroup, resetFilters, filteredReferences };
}

export function Gallery({ library, filters }: { library: Library; filters: Filters }) {
  const {
    references, loading, loadFailed, loadReferences, setSubView, pinnedReferenceIds,
    curatingReferenceIds, recentlyUpdatedReferenceIds, setSelectedRefId, togglePinnedReference, showToast, confirmDelete
  } = library;
  const { query, setQuery, toneFilter, setToneFilter, group, setGroup, resetFilters, filteredReferences } = filters;

  return references.length === 0 ? (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <div className="mx-auto my-auto flex w-full max-w-[480px] flex-col items-center px-4 py-8 text-center">
        {loading ? (
          <p role="status">Cargando referencias…</p>
        ) : loadFailed ? (
          <>
            <p role="alert">No se pudo cargar la biblioteca.</p>
            <button type="button" className="mt-4 rounded-full bg-[var(--cs-primary)] px-5 py-2 text-[var(--cs-on-primary)]" onClick={() => void loadReferences()}>Reintentar</button>
          </>
        ) : (
          <>
            <span className="grid h-14 w-14 place-items-center os-squircle rounded-[20px] bg-[var(--cs-secondary-container)] text-[var(--cs-on-secondary)]"><Layers className="h-7 w-7" /></span>
            <h3 className="mt-5 text-xl font-semibold text-[var(--cs-ink)]">Añade tu primera referencia</h3>
            <p className="mt-2 max-w-[370px] text-sm leading-relaxed text-[var(--cs-ink-2)]">Guarda una página, una sección o una captura. Después podrás fijarla para guiar tu próximo diseño.</p>
            <div className="mt-6 flex w-full flex-col justify-center gap-2 sm:flex-row">
              <button type="button" onClick={() => setSubView("url")} className="flex h-11 items-center justify-center gap-2 rounded-full bg-[var(--cs-primary)] px-5 text-sm font-semibold text-[var(--cs-on-primary)] hover:brightness-110">
                <Globe className="h-4 w-4" />Añadir desde una web
              </button>
              <button type="button" onClick={() => setSubView("upload")} className="flex h-11 items-center justify-center gap-2 rounded-full bg-[var(--cs-surface-high)] px-5 text-sm font-medium text-[var(--cs-ink)] hover:bg-[var(--cs-surface-highest)]">
                <ImagePlus className="h-4 w-4" />Subir captura
              </button>
            </div>
            <button type="button" onClick={() => void loadReferences()} className="mt-6 flex items-center gap-2 text-xs text-[var(--cs-ink-2)] hover:underline"><RefreshCw className="h-3 w-3" />Actualizar biblioteca</button>
          </>
        )}
      </div>
    </div>
  ) : (
    <div className="flex flex-1 flex-col gap-4 overflow-hidden md:flex-row">
      {/* Left Category Sidebar */}
      <div className="flex w-full shrink-0 flex-col gap-2 md:w-[226px]">
        <div className="flex h-10 items-center gap-2 rounded-full bg-[var(--cs-surface)] px-3.5">
          <Search className="h-3.5 w-3.5 shrink-0 text-[var(--cs-ink-2)]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar por nombre o sitio…"
            className="w-full bg-transparent text-[12.5px] text-[var(--cs-ink)] placeholder-[var(--cs-ink-3)] outline-none"
          />
          {query && (
            <button
              type="button"
              aria-label="Borrar búsqueda"
              onClick={() => setQuery("")}
              className="text-[var(--cs-ink-3)] hover:text-[var(--cs-ink)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Tone quick filter */}
        <PillGroup label="Tono de referencia" value={toneFilter} className="flex items-center gap-1 rounded-full bg-[var(--cs-surface)] p-1">
          {(
            [
              { id: "all", label: "Todos" },
              { id: "dark", label: "Oscuro" },
              { id: "light", label: "Claro" },
              { id: "tinted", label: "Tintado" }
            ] as const
          ).map((t) => {
            const active = toneFilter === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setToneFilter(t.id)}
                aria-pressed={active}
                className={`relative flex-1 rounded-full py-1 text-[10.5px] font-medium transition-colors ${
                  active
                    ? "text-[var(--cs-on-primary)]"
                    : "text-[var(--cs-ink-2)] hover:text-[var(--cs-ink)]"
                }`}
              >
                {active && <MorphPill />}
                {t.label}
              </button>
            );
          })}
        </PillGroup>

        {/* Segmented Category Stack */}
        <div className="flex flex-row gap-1 overflow-x-auto md:flex-1 md:flex-col md:overflow-y-auto">
          {CATEGORY_GROUPS.map(g => {
            const active = group === g.id;
            const count =
              g.id === "all"
                ? references.length
                : references.filter((r) => g.matches.includes(r.category)).length;
            if (!count && !active) return null;

            return (
              <button
                key={g.id}
                type="button"
                onClick={() => setGroup(g.id)}
                aria-pressed={active}
                className={`rq-category os-squircle flex shrink-0 items-center justify-between gap-2 px-3.5 py-2.5 text-left transition-colors rounded-[20px] ${
                  active
                    ? "bg-[var(--cs-secondary-container)] text-[var(--cs-on-secondary)]"
                    : "bg-[var(--cs-surface)] text-[var(--cs-ink)] hover:bg-[var(--cs-surface-high)]"
                }`}
              >
                <div className="min-w-0">
                  <div className="truncate text-[12px] font-medium">{g.label}</div>
                  <div
                    className={`rq-category-caption hidden truncate text-[11px] md:block ${
                      active ? "opacity-80" : "text-[var(--cs-ink-2)]"
                    }`}
                  >
                    {g.subtitle}
                  </div>
                </div>
                <span
                  className={`shrink-0 rounded-full px-1.5 py-0.5 font-mono text-[10px] ${
                    active
                      ? "bg-[var(--cs-on-secondary)]/15 text-[var(--cs-on-secondary)]"
                      : "bg-[var(--cs-surface-high)] text-[var(--cs-ink-2)]"
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Right Gallery Grid */}
      <div className="flex flex-1 flex-col gap-2 overflow-hidden">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-[11px] text-[var(--cs-ink-2)]">
            <LayoutGrid className="h-3.5 w-3.5 text-[var(--cs-primary)]" />
            <span>
              {filteredReferences.length}{" "}
              {filteredReferences.length === 1 ? "referencia" : "referencias"}
            </span>
            {pinnedReferenceIds.length > 0 && (
              <span className="rounded-full bg-[var(--cs-secondary-container)] px-2 py-0.5 text-[10px] font-medium text-[var(--cs-on-secondary)]">
                {pinnedReferenceIds.length}/3 fijada
                {pinnedReferenceIds.length > 1 ? "s" : ""}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => void loadReferences()}
            className="flex items-center gap-1 rounded-full bg-[var(--cs-surface)] px-2.5 py-1 text-[10.5px] text-[var(--cs-ink-2)] transition-colors hover:bg-[var(--cs-surface-high)] hover:text-[var(--cs-ink)]"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} />
            <span>Actualizar</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto pr-1">
          {filteredReferences.length === 0 ? (
            <div className="os-squircle flex h-full min-h-[260px] flex-col items-center justify-center gap-2.5 rounded-[24px] bg-[var(--cs-surface)] p-8 text-center">
              <Layers className="h-7 w-7 text-[var(--cs-ink-3)]" />
              <p className="text-sm font-semibold text-[var(--cs-ink)]">No hay referencias que coincidan</p>
              <button type="button" onClick={resetFilters} className="rounded-full bg-[var(--cs-primary)] px-4 py-2 text-sm text-[var(--cs-on-primary)]">Limpiar filtros</button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {filteredReferences.map((ref) => {
                const isPinned = pinnedReferenceIds.includes(ref.id);
                const isCuratingCard = curatingReferenceIds.includes(ref.id);
                const isJustUpdated = Boolean(recentlyUpdatedReferenceIds[ref.id]);
                return (
                  <div
                    key={ref.id}
                    className={`os-squircle group flex flex-col overflow-hidden rounded-[20px] bg-[var(--cs-surface)] transition hover:bg-[var(--cs-surface-high)] ${
                      isCuratingCard || isJustUpdated
                        ? "ring-1 ring-[var(--cs-primary)]/55"
                        : ""
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedRefId(ref.id)}
                      className="relative aspect-[16/10] w-full overflow-hidden bg-[var(--cs-canvas)] text-left"
                    >
                      <img
                        src={apiUrl(
                          `api/references/${encodeURIComponent(ref.id)}/image?v=${encodeURIComponent(ref.updatedAt)}`
                        )}
                        alt={ref.title}
                        loading="lazy"
                        className="h-full w-full object-cover object-top transition-transform duration-300 group-hover:scale-[1.02]"
                      />
                      <div className="absolute left-2.5 top-2.5 flex flex-wrap items-center gap-1.5">
                        <span className="rounded-full bg-[var(--cs-shell)]/90 px-2.5 py-0.5 text-[10px] font-semibold text-[var(--cs-ink)]">
                          {CATEGORY_LABELS[ref.category]}
                        </span>
                        <span className="rounded-full bg-[var(--cs-shell)]/80 px-2 py-0.5 font-mono text-[9.5px] text-[var(--cs-ink-2)]">
                          {ref.sourceHostname}
                        </span>
                        {ref.sectionImagePaths && ref.sectionImagePaths.length > 0 && (
                          <span className="rounded-full bg-[var(--cs-primary)]/90 px-2 py-0.5 font-mono text-[9px] font-semibold text-[var(--cs-on-primary)]">
                            {ref.sectionImagePaths.length} bandas
                          </span>
                        )}
                        {isCuratingCard ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--cs-primary)] px-2 py-0.5 font-mono text-[9px] font-semibold text-[var(--cs-on-primary)]">
                            <Loader2 className="h-2.5 w-2.5 animate-spin" />
                            <span>Curando IA…</span>
                          </span>
                        ) : ref.curatedBy === "ai" ? (
                          <span className="rounded-full bg-[var(--cs-secondary-container)]/95 px-2 py-0.5 font-mono text-[9px] font-semibold text-[var(--cs-on-secondary)]">
                            IA
                          </span>
                        ) : null}
                      </div>
                    </button>

                    <div className="flex flex-1 flex-col gap-2 p-3.5">
                      <button
                        type="button"
                        onClick={() => setSelectedRefId(ref.id)}
                        className="text-left"
                      >
                        <h3 className="line-clamp-1 text-[12.5px] font-semibold text-[var(--cs-ink)]">
                          {ref.title}
                        </h3>
                        <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-[var(--cs-ink-2)]">
                          {ref.layoutAnatomy}
                        </p>
                      </button>

                      <div className="mt-auto flex items-center justify-between gap-2 pt-1.5">
                        <motion.button
                          whileTap={{ scale: 0.94 }}
                          transition={M3_SPRING_FAST}
                          type="button"
                          onClick={() => {
                            if (isPinned) {
                              togglePinnedReference(ref.id);
                              showToast("Referencia quitada del prompt", "info");
                            } else {
                              if (pinnedReferenceIds.length >= 3) {
                                showToast(
                                  "Máximo 3 referencias fijadas (se reemplazó la más antigua)",
                                  "info"
                                );
                              }
                              togglePinnedReference(ref.id);
                              showToast("Fijada para tu próximo diseño", "success");
                            }
                          }}
                          className={`flex h-7 items-center gap-1.5 rounded-full px-3 text-[11px] font-medium transition-colors ${
                            isPinned
                              ? "bg-[var(--cs-secondary-container)] text-[var(--cs-on-secondary)]"
                              : "bg-[var(--cs-surface-high)] text-[var(--cs-ink-2)] hover:bg-[var(--cs-surface-highest)] hover:text-[var(--cs-ink)]"
                          }`}
                        >
                          <Pin className="h-3 w-3" />
                          <span>{isPinned ? "Fijada" : "Fijar"}</span>
                        </motion.button>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setSelectedRefId(ref.id)}
                            className="rounded-full px-2.5 py-1 text-[10.5px] font-medium text-[var(--cs-ink-2)] transition-colors hover:bg-[var(--cs-surface-highest)] hover:text-[var(--cs-ink)]"
                          >
                            Ver ficha
                          </button>
                          <button
                            type="button"
                            onClick={() => confirmDelete(ref)}
                            className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--cs-ink-3)] transition-colors hover:bg-[var(--cs-surface-highest)] hover:text-[var(--cs-coral)]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
