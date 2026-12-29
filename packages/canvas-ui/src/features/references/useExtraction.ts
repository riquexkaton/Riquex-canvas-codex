import { useRef, useState } from "react";
import type { UrlExtractionResult, ExtractedSectionCandidate, ReferenceCategory, ReferenceTone } from "@riquex/shared";
import type { Library } from "./useLibrary";
import { postReference } from "./client";

export interface SectionDraftOverrides {
  title: string;
  category: ReferenceCategory;
  tone: ReferenceTone;
  note: string;
}

export type Extraction = ReturnType<typeof useExtraction>;

export function useExtraction({ loadReferences, triggerAiCurate, showToast }: Library) {
  // Different captures may reuse the same section IDs. Never mark a newer
  // section as saved when an older request finishes out of order.
  const active = useRef<string | null>(null);
  const [urlInput, setUrlInput] = useState("");
  const [showAdvancedExtract, setShowAdvancedExtract] = useState(false);
  const [selectorInput, setSelectorInput] = useState("");
  const [includeMobile, setIncludeMobile] = useState(false);
  const [viewportBands, setViewportBands] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [extraction, setExtraction] = useState<UrlExtractionResult | null>(null);
  const [savingSectionIds, setSavingSectionIds] = useState<Record<string, boolean>>({});
  const [savedSectionIds, setSavedSectionIds] = useState<Record<string, boolean>>({});
  const [sectionDrafts, setSectionDrafts] = useState<Record<string, SectionDraftOverrides>>({});
  const [fullPageTitle, setFullPageTitle] = useState("");
  const [fullPageNote, setFullPageNote] = useState("");
  const [savingFullPage, setSavingFullPage] = useState(false);
  const [savedFullPage, setSavedFullPage] = useState(false);

  const handleExtractUrl = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const raw = urlInput.trim();
    if (!raw || extracting) return;
    const normalized = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    active.current = null;
    setSavingSectionIds({});
    setSavingFullPage(false);
    setExtracting(true);
    setExtraction(null);
    setSavedSectionIds({});
    setSavedFullPage(false);
    setSectionDrafts({});
    try {
      const data = await postReference("extract", {
        url: normalized,
        includeMobile,
        maxSections: 14,
        selector: selectorInput.trim() || undefined,
        viewportMode: viewportBands ? "viewport-bands" : "auto"
      });
      if (data.ok && data.extraction) {
        const ext = data.extraction;
        active.current = ext.extractionId;
        setExtraction(ext);
        setFullPageTitle(`${ext.hostname} — ${ext.pageTitle ? ext.pageTitle.slice(0, 42) : "Página completa"}`);
        setFullPageNote("");
        const drafts: Record<string, SectionDraftOverrides> = {};
        for (const sec of ext.sections) {
          drafts[sec.sectionId] = {
            title: `${ext.hostname} — ${sec.suggestedTitle}`,
            category: sec.suggestedCategory,
            tone: sec.sectionTone ?? ext.paletteSummary.tone ?? "light",
            note: ""
          };
        }
        setSectionDrafts(drafts);
        showToast(
          `${ext.sections.length} secciones Retina capturadas en ${ext.hostname}`,
          "success"
        );
      } else {
        showToast(data?.error || "No se pudo extraer esa URL.", "error");
      }
    } catch {
      showToast("Error de red al analizar la URL.", "error");
    } finally {
      setExtracting(false);
    }
  };

  const handleSaveFullPage = async (curateWithAi: boolean) => {
    if (!extraction || savingFullPage) return;
    setSavingFullPage(true);
    try {
      const data = await postReference("save-full-page", {
        extractionId: extraction.extractionId,
        title: fullPageTitle.trim() || `${extraction.hostname} — Página completa`,
        register: "brand",
        tone: extraction.paletteSummary.tone,
        density: "balanced",
        userNotes: fullPageNote.trim(),
        curatedBy: curateWithAi ? "auto" : "user"
      });
      if (data.ok && data.reference) {
        if (active.current === extraction.extractionId) setSavedFullPage(true);
        void loadReferences();
        showToast("Página completa + design tokens + bandas guardadas", "success");
        if (curateWithAi) {
          void triggerAiCurate([data.reference.id]);
        }
      } else {
        showToast(data?.error || "No se pudo guardar la página completa.", "error");
      }
    } finally {
      if (active.current === extraction.extractionId) setSavingFullPage(false);
    }
  };

  const handleSaveSection = async (sec: ExtractedSectionCandidate, curateWithAi: boolean) => {
    if (!extraction || savingSectionIds[sec.sectionId]) return;
    setSavingSectionIds((prev) => ({ ...prev, [sec.sectionId]: true }));
    try {
      const draft = sectionDrafts[sec.sectionId] ?? {
        title: `${extraction.hostname} — ${sec.suggestedTitle}`,
        category: sec.suggestedCategory,
        tone: sec.sectionTone ?? extraction.paletteSummary.tone,
        note: ""
      };
      const fonts = sec.metrics.fontFamilies.slice(0, 2).join(" + ") || "Sans";
      const layoutAnatomy = `Bloque ${sec.metrics.layoutType} de ${sec.metrics.width}×${sec.metrics.height}px${sec.metrics.gridColumns ? ` (grid: ${sec.metrics.gridColumns})` : ""}, tipografía ${fonts} (H:${sec.metrics.headingPx ?? "auto"}px / body:${sec.metrics.bodyPx ?? "auto"}px), paddingY ${sec.metrics.paddingY}px, radio ${sec.metrics.borderRadius}.`;
      const whyItWorks = [
        draft.note.trim() ||
          `Composición ${sec.metrics.layoutType} en tono ${draft.tone} capturada desde ${extraction.hostname}`,
        `Incluye captura Retina 2x y blueprint estructural (skeleton.html) para reconstrucción fiel`
      ];

      const data = await postReference("save", {
        extractionId: extraction.extractionId,
        sectionId: sec.sectionId,
        title: draft.title.trim() || `${extraction.hostname} — ${sec.suggestedTitle}`,
        category: draft.category,
        register: ["dashboard-shell", "data-table", "interactive-widget"].includes(draft.category)
          ? "product"
          : "brand",
        tone: draft.tone,
        density:
          sec.metrics.paddingY >= 96 ? "airy" : sec.metrics.paddingY <= 32 ? "dense" : "balanced",
        curatedBy: curateWithAi ? "auto" : "user",
        industries: [],
        tags: [sec.metrics.layoutType, draft.tone, draft.category],
        layoutAnatomy,
        whyItWorks,
        avoidCopying: [`No copiar marca ni textos literales de ${extraction.hostname}`],
        userNotes: draft.note.trim()
      });
      if (data.ok && data.reference) {
        if (active.current === extraction.extractionId) {
          setSavedSectionIds((prev) => ({ ...prev, [sec.sectionId]: true }));
        }
        void loadReferences();
        showToast("Sección guardada con blueprint en tu biblioteca", "success");
        if (curateWithAi) {
          void triggerAiCurate([data.reference.id]);
        }
      } else {
        showToast(data?.error || "No se pudo guardar la sección.", "error");
      }
    } finally {
      if (active.current === extraction.extractionId) {
        setSavingSectionIds((prev) => ({ ...prev, [sec.sectionId]: false }));
      }
    }
  };

  return {
    handleExtractUrl, extraction, urlInput, setUrlInput, extracting, showAdvancedExtract, setShowAdvancedExtract,
    selectorInput, setSelectorInput, includeMobile, setIncludeMobile, viewportBands, setViewportBands,
    fullPageTitle, setFullPageTitle, fullPageNote, setFullPageNote, savingFullPage, savedFullPage,
    handleSaveFullPage, savedSectionIds, savingSectionIds, sectionDrafts, setSectionDrafts, handleSaveSection
  };
}
