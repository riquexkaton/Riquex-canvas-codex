import { Globe, X, Loader2, SlidersHorizontal } from "lucide-react";
import { motion } from "motion/react";
import { M3_SPRING_FAST } from "../../lib/motion";
import type { Extraction } from "./useExtraction";
import { CapturedSections } from "./CapturedSections";

export function ExtractUrl({ capture }: { capture: Extraction }) {
  const {
    handleExtractUrl, extraction, urlInput, setUrlInput, extracting, showAdvancedExtract, setShowAdvancedExtract,
    selectorInput, setSelectorInput, includeMobile, setIncludeMobile, viewportBands, setViewportBands
  } = capture;
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto">
      <form onSubmit={handleExtractUrl} className={extraction ? "flex flex-col gap-2" : "flex flex-1 flex-col justify-center os-squircle rounded-[20px] bg-[var(--cs-surface)] p-4"}>
        <div className={extraction ? "" : "mx-auto w-full max-w-xl"}>
          {!extraction && <label htmlFor="reference-url" className="mb-3 block text-lg font-semibold text-[var(--cs-ink)]">Pega el enlace de la página</label>}
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="rq-field flex h-11 min-w-0 items-center gap-2.5 rounded-full bg-[var(--cs-shell)] px-4 sm:flex-1">
            <Globe className="h-4 w-4 shrink-0 text-[var(--cs-ink-2)]" />
            <input id="reference-url" aria-label="Enlace de la página" inputMode="url"
              type="text"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://ejemplo.com"
              className="min-w-0 flex-1 bg-transparent text-[13px] text-[var(--cs-ink)] placeholder-[var(--cs-ink-3)] focus-visible:outline-[var(--cs-primary)]"
            />
            {urlInput && (
              <button aria-label="Borrar enlace"
                type="button"
                onClick={() => setUrlInput("")}
                className="text-[var(--cs-ink-3)] hover:text-[var(--cs-ink)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <motion.button
            whileTap={{ scale: 0.95 }}
            transition={M3_SPRING_FAST}
            type="submit"
            disabled={extracting || !urlInput.trim()}
            className="flex h-11 items-center justify-center gap-2 rounded-full bg-[var(--cs-primary)] px-5 text-[12.5px] font-semibold text-[var(--cs-on-primary)] transition-opacity disabled:opacity-45"
          >
            {extracting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Analizando…</span>
              </>
            ) : (
              <span>Analizar página</span>
            )}
          </motion.button>
        </div>
        <button type="button" aria-expanded={showAdvancedExtract} onClick={() => setShowAdvancedExtract(v => !v)} className="mt-2 flex items-center gap-2 py-2 text-xs text-[var(--cs-ink-2)] hover:text-[var(--cs-primary)]">
          <SlidersHorizontal className="h-4 w-4" />{showAdvancedExtract ? "Ocultar opciones" : "Opciones de captura"}
        </button>
        {showAdvancedExtract && (
          <div className="flex flex-wrap items-center gap-3 os-squircle rounded-[18px] bg-[var(--cs-surface)] px-4 py-2.5 text-[11px] text-[var(--cs-ink-2)]">
            <input
              type="text" aria-label="Selector CSS"
              value={selectorInput}
              onChange={(e) => setSelectorInput(e.target.value)}
              placeholder="Selector CSS (opcional) · #pricing"
              className="h-7 min-w-0 basis-full flex-1 rounded-full bg-[var(--cs-surface-high)] px-3 text-[11px] text-[var(--cs-ink)] focus-visible:outline-[var(--cs-primary)]"
            />
            <label className="flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={includeMobile}
                onChange={(e) => setIncludeMobile(e.target.checked)}
              />
              <span>Capturar móvil (390px)</span>
            </label>
            <label className="flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={viewportBands}
                onChange={(e) => setViewportBands(e.target.checked)}
              />
              <span>Modo WebGL (bandas)</span>
            </label>
          </div>
        )}
        </div>
      </form>
      <CapturedSections capture={capture} />
    </div>
  );
}
