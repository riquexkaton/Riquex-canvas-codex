import { useSideDrawerMotion } from "../hooks/useSideDrawerMotion";
import { MorphPill } from "./MorphPill";
import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowLeft,
  Bookmark,
  Check,
  ExternalLink,
  FileCode2,
  Globe,
  ImagePlus,
  Layers,
  LayoutGrid,
  Loader2,
  Pencil,
  Pin,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  X
} from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import type {
  DesignReferenceEntry,
  ExtractedSectionCandidate,
  ReferenceCategory,
  ReferenceDensity,
  ReferenceRegister,
  ReferenceTone,
  UrlExtractionResult
} from "@riquex/shared";
import { useCanvasStore } from "../store/canvasStore";
import { apiFetch, apiUrl } from "../lib/api";
import { M3_SPRING_FAST } from "../lib/motion";
import { CaelestiaSelect, type CaelestiaSelectOption } from "./CaelestiaSelect";
import { ConcaveCorner } from "./ConcaveCorner";
import { Tooltip } from "./Tooltip";

type CategoryGroup =
  | "all"
  | "pages"
  | "hero"
  | "editorial"
  | "sections"
  | "conversion"
  | "product"
  | "chrome";

type SubViewMode = "gallery" | "url" | "upload";

const CATEGORY_GROUPS: Array<{
  id: CategoryGroup;
  label: string;
  subtitle: string;
  matches: ReferenceCategory[];
}> = [
  { id: "all", label: "Todas", subtitle: "Biblioteca completa", matches: [] },
  { id: "pages", label: "Páginas", subtitle: "Sitios y páginas completas", matches: ["full-page"] },
  { id: "hero", label: "Portadas", subtitle: "Sección inicial de una página", matches: ["hero"] },
  {
    id: "editorial",
    label: "Editorial",
    subtitle: "Índices y bloques de texto",
    matches: ["editorial-index"]
  },
  {
    id: "sections",
    label: "Secciones y tarjetas",
    subtitle: "Funciones y cuadrículas",
    matches: ["feature-band", "bento", "card-system"]
  },
  {
    id: "conversion",
    label: "Ventas y precios",
    subtitle: "Planes, testimonios y ofertas",
    matches: ["pricing", "social-proof", "cta"]
  },
  {
    id: "product",
    label: "Aplicaciones",
    subtitle: "Paneles, tablas y controles",
    matches: ["dashboard-shell", "data-table", "interactive-widget"]
  },
  {
    id: "chrome",
    label: "Navegación y otros",
    subtitle: "Navegación y pies de página",
    matches: ["navbar", "footer", "other"]
  }
];

const CATEGORY_LABELS: Record<ReferenceCategory, string> = {
  "full-page": "Página completa",
  hero: "Portada",
  navbar: "Barra de navegación",
  "feature-band": "Funciones",
  bento: "Cuadrícula",
  "editorial-index": "Editorial",
  pricing: "Precios",
  "social-proof": "Testimonios",
  cta: "Llamada a la acción",
  footer: "Pie de página",
  "dashboard-shell": "Panel",
  "data-table": "Tabla",
  "card-system": "Tarjetas",
  "interactive-widget": "Control",
  other: "Otro"
};

const ALL_CATEGORIES = Object.keys(CATEGORY_LABELS) as ReferenceCategory[];

const CATEGORY_OPTIONS: Array<CaelestiaSelectOption<ReferenceCategory>> = ALL_CATEGORIES.map(
  (c) => ({ value: c, label: CATEGORY_LABELS[c] })
);

const SECTION_CATEGORY_OPTIONS: Array<CaelestiaSelectOption<ReferenceCategory>> =
  ALL_CATEGORIES.filter((c) => c !== "full-page").map((c) => ({
    value: c,
    label: CATEGORY_LABELS[c]
  }));

const TONE_OPTIONS: Array<CaelestiaSelectOption<ReferenceTone>> = [
  { value: "dark", label: "Oscuro" },
  { value: "light", label: "Claro" },
  { value: "tinted", label: "Tintado" }
];

const REGISTER_OPTIONS: Array<CaelestiaSelectOption<ReferenceRegister>> = [
  { value: "brand", label: "Marca o sitio web" },
  { value: "product", label: "Aplicación o producto" }
];

const DENSITY_OPTIONS: Array<CaelestiaSelectOption<ReferenceDensity>> = [
  { value: "airy", label: "Airy" },
  { value: "balanced", label: "Balanced" },
  { value: "dense", label: "Dense" }
];

function stagingImageUrl(extractionId: string, imagePath: string): string {
  const fileName = imagePath.split(/[\\/]/).pop() || "sec-01-desktop.jpg";
  return apiUrl(
    `api/references/staging/${encodeURIComponent(extractionId)}/${encodeURIComponent(fileName)}`
  );
}

function sectionImageUrl(refId: string, imgPath: string): string {
  const fileName = imgPath.split(/[\\/]/).pop() || "sec-01.jpg";
  return apiUrl(
    `api/references/${encodeURIComponent(refId)}/section-image/${encodeURIComponent(fileName)}`
  );
}

interface SectionDraftOverrides {
  title: string;
  category: ReferenceCategory;
  tone: ReferenceTone;
  note: string;
}

export function ReferencesDrawer() {
  const drawerMotion = useSideDrawerMotion();
  const [group, setGroup] = useState<CategoryGroup>("all");
  const [toneFilter, setToneFilter] = useState<"all" | ReferenceTone>("all");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const resetFilters = () => {
    setQuery("");
    setGroup("all");
    setToneFilter("all");
  };
  const [selectedRefId, setSelectedRefId] = useState<string | null>(null);
  const [activePreviewUrl, setActivePreviewUrl] = useState<string | null>(null);
  const [subView, setSubView] = useState<SubViewMode>("gallery");

  // URL Extractor state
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

  // Upload Screenshot state
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const [uploadDataUrl, setUploadDataUrl] = useState<string | null>(null);
  const [uploadTitle, setUploadTitle] = useState("");
  const [uploadSourceUrl, setUploadSourceUrl] = useState("");
  const [uploadCategory, setUploadCategory] = useState<ReferenceCategory>("hero");
  const [uploadTone, setUploadTone] = useState<ReferenceTone>("dark");
  const [uploadRegister, setUploadRegister] = useState<ReferenceRegister>("brand");
  const [uploadNote, setUploadNote] = useState("");
  const [uploading, setUploading] = useState(false);

  // Inline Edit state (Detail view)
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
  const [curatingId, setCuratingId] = useState<string | null>(null);

  const {
    referencesOpen,
    references,
    curatingReferenceIds,
    recentlyUpdatedReferenceIds,
    pinnedReferenceIds,
    useCuratedReferences,
    activeConversationId,
    setReferencesOpen,
    setReferences,
    setCuratingReferenceIds,
    applyReferencesUpdate,
    togglePinnedReference,
    setReferenceMode,
    setUseCuratedReferences,
    showToast
  } = useCanvasStore(
    useShallow((s) => ({
      referencesOpen: s.referencesOpen,
      references: s.references,
      curatingReferenceIds: s.curatingReferenceIds,
      recentlyUpdatedReferenceIds: s.recentlyUpdatedReferenceIds,
      pinnedReferenceIds: s.pinnedReferenceIds,
      useCuratedReferences: s.useCuratedReferences,
      activeConversationId: s.activeConversationId,
      setReferencesOpen: s.setReferencesOpen,
      setReferences: s.setReferences,
      setCuratingReferenceIds: s.setCuratingReferenceIds,
      applyReferencesUpdate: s.applyReferencesUpdate,
      togglePinnedReference: s.togglePinnedReference,
      setReferenceMode: s.setReferenceMode,
      setUseCuratedReferences: s.setUseCuratedReferences,
      showToast: s.showToast
    }))
  );

  // Live-derived selected reference from Zustand store so SSE/watcher updates appear instantly
  const selectedRef = useMemo(
    () => (selectedRefId ? references.find((r) => r.id === selectedRefId) ?? null : null),
    [references, selectedRefId]
  );

  const loadReferences = async () => {
    setLoading(true);
    setLoadFailed(false);
    try {
      const res = await apiFetch("api/references");
      if (!res.ok) throw new Error("references");
      const data = await res.json();
      if (!Array.isArray(data?.references)) throw new Error("references");
      applyReferencesUpdate({
        references: data.references,
        useCuratedReferences: typeof data.useCuratedReferences === "boolean" ? data.useCuratedReferences : undefined,
        curatingReferenceIds: Array.isArray(data.curatingReferenceIds) ? data.curatingReferenceIds : undefined
      });
    } catch {
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (referencesOpen) {
      void loadReferences();
    } else {
      setSubView("gallery");
      setSelectedRefId(null);
      setEditing(false);
      setActivePreviewUrl(null);
    }
  }, [referencesOpen]);

  // Clear stale selection if the open reference was removed externally
  useEffect(() => {
    if (selectedRefId && !selectedRef && !loading) {
      setSelectedRefId(null);
      setEditing(false);
      setActivePreviewUrl(null);
    }
  }, [selectedRefId, selectedRef, loading]);

  // Reset detail preview & edit mode when switching selectedRefId
  useEffect(() => {
    setActivePreviewUrl(null);
    setEditing(false);
  }, [selectedRefId]);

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

  // Paste image listener when in Upload subview
  useEffect(() => {
    if (!referencesOpen || subView !== "upload") return;
    const onPaste = (e: ClipboardEvent) => {
      const item = Array.from(e.clipboardData?.items ?? []).find((i) =>
        i.type.startsWith("image/")
      );
      const file = item?.getAsFile();
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === "string") {
          setUploadDataUrl(reader.result);
          if (!uploadTitle) setUploadTitle("Captura de referencia");
        }
      };
      reader.readAsDataURL(file);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [referencesOpen, subView, uploadTitle]);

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
    useCanvasStore.getState().setDialog({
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
          setReferences(references.filter((r) => r.id !== ref.id));
          if (selectedRefId === ref.id) setSelectedRefId(null);
          showToast("Referencia eliminada de la biblioteca", "info");
        }
      }
    });
  };

  const triggerAiCurate = async (referenceIds: string[]) => {
    if (referenceIds.length === 0) return;
    setCuratingId(referenceIds[0]);
    const prevCurating = useCanvasStore.getState().curatingReferenceIds;
    setCuratingReferenceIds(Array.from(new Set([...prevCurating, ...referenceIds])));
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
        const failedSet = new Set(referenceIds);
        setCuratingReferenceIds(
          useCanvasStore.getState().curatingReferenceIds.filter((id) => !failedSet.has(id))
        );
        showToast(data?.reason || "No se pudo enviar a curación con IA.", "warn");
      }
    } catch {
      const failedSet = new Set(referenceIds);
      setCuratingReferenceIds(
        useCanvasStore.getState().curatingReferenceIds.filter((id) => !failedSet.has(id))
      );
      showToast("Error de red al solicitar curación con IA.", "error");
    } finally {
      setCuratingId(null);
    }
  };

  const handleExtractUrl = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const raw = urlInput.trim();
    if (!raw || extracting) return;
    const normalized = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    setExtracting(true);
    setExtraction(null);
    setSavedSectionIds({});
    setSavedFullPage(false);
    setSectionDrafts({});
    try {
      const res = await apiFetch("api/references/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: normalized,
          includeMobile,
          maxSections: 14,
          selector: selectorInput.trim() || undefined,
          viewportMode: viewportBands ? "viewport-bands" : "auto"
        })
      });
      const data = await res.json();
      if (res.ok && data?.ok && data.extraction) {
        const ext = data.extraction as UrlExtractionResult;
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
      const res = await apiFetch("api/references/save-full-page", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          extractionId: extraction.extractionId,
          title: fullPageTitle.trim() || `${extraction.hostname} — Página completa`,
          register: "brand",
          tone: extraction.paletteSummary.tone,
          density: "balanced",
          userNotes: fullPageNote.trim(),
          curatedBy: curateWithAi ? "auto" : "user"
        })
      });
      const data = await res.json();
      if (res.ok && data?.ok && data.reference) {
        setSavedFullPage(true);
        void loadReferences();
        showToast("Página completa + design tokens + bandas guardadas", "success");
        if (curateWithAi) {
          void triggerAiCurate([data.reference.id]);
        }
      } else {
        showToast(data?.error || "No se pudo guardar la página completa.", "error");
      }
    } finally {
      setSavingFullPage(false);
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

      const res = await apiFetch("api/references/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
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
        })
      });
      const data = await res.json();
      if (res.ok && data?.ok && data.reference) {
        setSavedSectionIds((prev) => ({ ...prev, [sec.sectionId]: true }));
        void loadReferences();
        showToast("Sección guardada con blueprint en tu biblioteca", "success");
        if (curateWithAi) {
          void triggerAiCurate([data.reference.id]);
        }
      } else {
        showToast(data?.error || "No se pudo guardar la sección.", "error");
      }
    } finally {
      setSavingSectionIds((prev) => ({ ...prev, [sec.sectionId]: false }));
    }
  };

  const handleUploadFile = (file: File | undefined) => {
    if (!file || !file.type.startsWith("image/")) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setUploadDataUrl(reader.result);
        if (!uploadTitle) {
          setUploadTitle(file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " "));
        }
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveUpload = async (curateWithAi: boolean) => {
    if (!uploadDataUrl || !uploadTitle.trim() || uploading) return;
    setUploading(true);
    try {
      let host = "captura-local";
      if (uploadSourceUrl.trim()) {
        try {
          host = new URL(
            /^https?:\/\//i.test(uploadSourceUrl.trim())
              ? uploadSourceUrl.trim()
              : `https://${uploadSourceUrl.trim()}`
          ).hostname.replace(/^www\./i, "");
        } catch {
          host = "captura-local";
        }
      }
      const res = await apiFetch("api/references/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageDataUrl: uploadDataUrl,
          title: uploadTitle.trim(),
          sourceUrl: uploadSourceUrl.trim(),
          sourceHostname: host,
          category: uploadCategory,
          register: uploadRegister,
          tone: uploadTone,
          density: "balanced",
          curatedBy: curateWithAi ? "auto" : "user",
          userNotes: uploadNote.trim()
        })
      });
      const data = await res.json();
      if (res.ok && data?.ok && data.reference) {
        void loadReferences();
        setUploadDataUrl(null);
        setUploadTitle("");
        setUploadSourceUrl("");
        setUploadNote("");
        setSubView("gallery");
        showToast("Captura guardada en tu biblioteca global", "success");
        if (curateWithAi) {
          void triggerAiCurate([data.reference.id]);
        }
      } else {
        showToast(data?.error || "No se pudo guardar la captura.", "error");
      }
    } finally {
      setUploading(false);
    }
  };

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
        })
      });
      const data = await res.json();
      if (res.ok && data?.ok && data.reference) {
        const updatedRef = data.reference as DesignReferenceEntry;
        applyReferencesUpdate({
          references: references.map((r) => (r.id === updatedRef.id ? updatedRef : r)),
          updatedIds: [updatedRef.id]
        });
        setEditing(false);
        showToast("Ficha actualizada correctamente", "success");
      } else {
        showToast(data?.error || "No se pudo actualizar la ficha.", "error");
      }
    } finally {
      setSavingEdit(false);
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

  const isCuratingSelected = Boolean(
    selectedRef && (curatingId === selectedRef.id || curatingReferenceIds.includes(selectedRef.id))
  );
  const isRecentlyUpdatedSelected = Boolean(
    selectedRef && recentlyUpdatedReferenceIds[selectedRef.id]
  );

  const swatches = selectedRef
    ? [
        { label: "bg", hex: selectedRef.metrics.backgroundColor },
        { label: "ink", hex: selectedRef.metrics.textColor },
        { label: "muted", hex: selectedRef.metrics.mutedTextColor },
        { label: "accent", hex: selectedRef.metrics.accentColor },
        { label: "border", hex: selectedRef.metrics.borderColor }
      ].filter((s) => Boolean(s.hex))
    : [];

  return (
    <AnimatePresence>
      {referencesOpen && (
        <motion.aside
          key="references-drawer"
          {...drawerMotion}
          className="rq-side-drawer os-squircle pointer-events-auto absolute bottom-[48px] right-0 top-[48px] z-40 flex w-[min(960px,calc(100%-16px))] flex-col rounded-l-[38px] bg-[var(--cs-shell)] p-5"
        >
          <ConcaveCorner
            position="bottom-left"
            size={20}
            className="absolute -right-[1px] -top-[20px]"
          />
          <ConcaveCorner
            position="top-left"
            size={20}
            className="absolute -bottom-[20px] -right-[1px]"
          />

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
                      setEditing(false);
                    } else {
                      setSubView("gallery");
                    }
                  }}
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--cs-surface)] text-[var(--cs-ink-2)] transition-colors hover:bg-[var(--cs-surface-high)] hover:text-[var(--cs-ink)]"
                >
                  <ArrowLeft className="h-4 w-4" />
                </motion.button>
              ) : (
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--cs-secondary-container)] text-[var(--cs-on-secondary)]">
                  <Bookmark className="h-4 w-4" />
                </div>
              )}
              <div>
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
                className="absolute right-0 top-0 flex h-8 w-8 items-center justify-center rounded-full bg-[var(--cs-surface)] text-[var(--cs-ink-2)] transition-colors hover:bg-[var(--cs-surface-high)] hover:text-[var(--cs-ink)]"
              >
                <X className="h-4 w-4" />
              </motion.button>
            </div>
          </div>

          {/* MODE A: Single Reference Detail View */}
          {selectedRef ? (
            <div className="flex flex-1 flex-col gap-4 overflow-y-auto pr-1 md:flex-row">
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <div className="os-squircle overflow-hidden rounded-[20px] bg-[var(--cs-surface)]">
                  <img
                    src={
                      activePreviewUrl ||
                      apiUrl(
                        `api/references/${encodeURIComponent(selectedRef.id)}/image?v=${encodeURIComponent(selectedRef.updatedAt)}`
                      )
                    }
                    alt={selectedRef.title}
                    className="max-h-[430px] w-full bg-[var(--cs-canvas)] object-contain"
                  />
                </div>

                {/* Strip of Retina Section Crops for Full-Page entries */}
                {selectedRef.sectionImagePaths && selectedRef.sectionImagePaths.length > 0 && (
                  <div className="flex items-center gap-2 overflow-x-auto pb-1">
                    <button
                      type="button"
                      onClick={() => setActivePreviewUrl(null)}
                      className={`os-squircle shrink-0 rounded-[12px] px-3 py-1.5 text-[10.5px] font-medium transition-colors ${
                        !activePreviewUrl
                          ? "bg-[var(--cs-secondary-container)] text-[var(--cs-on-secondary)]"
                          : "bg-[var(--cs-surface)] text-[var(--cs-ink-2)] hover:bg-[var(--cs-surface-high)] hover:text-[var(--cs-ink)]"
                      }`}
                    >
                      Overview
                    </button>
                    {selectedRef.sectionImagePaths.map((imgPath, idx) => {
                      const url = sectionImageUrl(selectedRef.id, imgPath);
                      const active = activePreviewUrl === url;
                      return (
                        <button
                          key={imgPath}
                          type="button"
                          onClick={() => setActivePreviewUrl(url)}
                          className={`os-squircle relative h-12 w-20 shrink-0 overflow-hidden rounded-[12px] p-0.5 transition ${
                            active
                              ? "bg-[var(--cs-primary)]"
                              : "bg-[var(--cs-surface)] opacity-80 hover:opacity-100"
                          }`}
                        >
                          <img
                            src={url}
                            alt={`Banda ${idx + 1}`}
                            className="h-full w-full rounded-[10px] object-cover object-top"
                          />
                          <span className="absolute bottom-1 right-1 rounded-full bg-[var(--cs-shell)]/90 px-1.5 font-mono text-[9px] text-[var(--cs-ink)]">
                            {String(idx + 1).padStart(2, "0")}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Metrics + Color Swatches Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-[16px] bg-[var(--cs-surface)] px-4 py-2.5">
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--cs-ink-2)]">
                    <span className="font-mono text-[var(--cs-ink)]">
                      {selectedRef.metrics.width}×{selectedRef.metrics.height}px
                    </span>
                    <span>·</span>
                    <span>{selectedRef.metrics.layoutType}</span>
                    {selectedRef.metrics.fontFamilies[0] && (
                      <>
                        <span>·</span>
                        <span>{selectedRef.metrics.fontFamilies.slice(0, 2).join(" + ")}</span>
                      </>
                    )}
                    <span>·</span>
                    <span>radius {selectedRef.metrics.borderRadius}</span>
                    {selectedRef.skeletonHtmlPath && (
                      <>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1 text-[var(--cs-primary)]">
                          <FileCode2 className="h-3 w-3" />
                          skeleton
                        </span>
                      </>
                    )}
                  </div>
                  {selectedRef.sourceUrl && (
                    <a
                      href={selectedRef.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-1 text-[11px] font-medium text-[var(--cs-primary)] hover:underline"
                    >
                      <span>Abrir sitio</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>

                {swatches.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 rounded-[16px] bg-[var(--cs-surface)] px-4 py-2">
                    {swatches.map((sw) => (
                      <div key={sw.label} className="flex items-center gap-1.5 rounded-full bg-[var(--cs-shell)] px-2.5 py-1 text-[10.5px]">
                        <span
                          className="h-3 w-3 rounded-full"
                          style={{ backgroundColor: sw.hex }}
                        />
                        <span className="text-[var(--cs-ink-3)]">{sw.label}</span>
                        <code className="font-mono text-[var(--cs-ink)]">{sw.hex}</code>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Right Sidebar: View OR Inline Edit */}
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
          ) : subView === "upload" ? (
            <div className="flex flex-1 flex-col overflow-y-auto rounded-[20px] bg-[var(--cs-surface)] p-4">
              <div className="m-auto flex w-full flex-col items-center gap-5 md:flex-row">
              <div className="flex w-full min-w-0 flex-1 flex-col">
                <input
                  ref={uploadInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => { handleUploadFile(e.target.files?.[0]); e.target.value = ""; }}
                />
                <button type="button"
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    handleUploadFile(e.dataTransfer.files?.[0]);
                  }}
                  onClick={() => uploadInputRef.current?.click()}
                  className="mx-auto flex min-h-56 w-full max-w-lg flex-col items-center justify-center gap-3 rounded-[20px] border border-dashed border-[var(--cs-ink-3)] p-5 text-center hover:bg-[var(--cs-surface-high)]"
                >
                  {uploadDataUrl ? (
                    <>
                      <img src={uploadDataUrl} alt="Vista previa de la captura" className="max-h-[45vh] w-full rounded-xl object-contain" />
                      <span className="text-sm text-[var(--cs-primary)]">Cambiar imagen</span>
                    </>
                  ) : (
                    <>
                      <ImagePlus className="h-8 w-8 text-[var(--cs-primary)]" />
                      <span className="text-lg font-semibold text-[var(--cs-ink)]">Arrastra tu captura aquí</span>
                      <span className="text-sm text-[var(--cs-ink-2)]">También puedes pegarla con Ctrl + V</span>
                      <span className="mt-2 rounded-full bg-[var(--cs-primary)] px-5 py-3 text-sm font-semibold text-[var(--cs-on-primary)]">Elegir imagen</span>
                    </>
                  )}
                </button>
              </div>
              {uploadDataUrl && (
              <div className="flex w-full shrink-0 flex-col gap-3 text-xs text-[var(--cs-ink)] md:w-[340px]">
                <label htmlFor="capture-title" className="font-semibold">Nombre de la captura</label>
                <input id="capture-title" required
                  type="text"
                  value={uploadTitle}
                  onChange={(e) => setUploadTitle(e.target.value)}
                  placeholder="Título descriptivo…"
                  className="h-9 rounded-full bg-[var(--cs-shell)] px-3.5 text-[12px] text-[var(--cs-ink)] placeholder-[var(--cs-ink-3)] focus-visible:outline-[var(--cs-primary)]"
                />
                <details className="rounded-2xl bg-[var(--cs-surface-high)] p-3">
                  <summary className="cursor-pointer font-medium">Clasificación, enlace y notas</summary>
                  <div className="mt-3 flex flex-col gap-3">
                    <label htmlFor="capture-source">Enlace de origen (opcional)</label>
                    <input id="capture-source"
                  value={uploadSourceUrl}
                  onChange={(e) => setUploadSourceUrl(e.target.value)}
                  placeholder="URL de origen (opcional)…"
                  className="h-9 rounded-full bg-[var(--cs-shell)] px-3.5 text-[12px] text-[var(--cs-ink)] placeholder-[var(--cs-ink-3)] focus-visible:outline-[var(--cs-primary)]"
                />
                <div className="grid grid-cols-2 gap-2">
                  <span>Categoría</span><span>Tono</span>
                  <CaelestiaSelect
                    ariaLabel="Categoría"
                    value={uploadCategory}
                    options={CATEGORY_OPTIONS}
                    onChange={setUploadCategory}
                  />
                  <CaelestiaSelect
                    ariaLabel="Tono"
                    value={uploadTone}
                    options={TONE_OPTIONS}
                    onChange={setUploadTone}
                  />
                </div>
                <span>Tipo de diseño</span>
                <CaelestiaSelect
                  ariaLabel="Registro"
                  value={uploadRegister}
                  options={REGISTER_OPTIONS}
                  onChange={setUploadRegister}
                />
                <label htmlFor="capture-note">Notas (opcional)</label>
                <textarea id="capture-note"
                  value={uploadNote}
                  onChange={(e) => setUploadNote(e.target.value)}
                  placeholder="¿Qué te gusta de este diseño? (opcional)"
                  className="os-squircle rounded-[18px] bg-[var(--cs-shell)] p-3 text-[11.5px] text-[var(--cs-ink)] placeholder-[var(--cs-ink-3)] focus-visible:outline-[var(--cs-primary)]"
                />
                  </div>
                </details>
                <div className="mt-auto flex flex-col gap-2">
                  <button
                    type="button"
                    disabled={!uploadDataUrl || !uploadTitle.trim() || uploading}
                    onClick={() => void handleSaveUpload(false)}
                    className="flex h-9 items-center justify-center gap-1.5 rounded-full bg-[var(--cs-primary)] text-[12px] font-semibold text-[var(--cs-on-primary)] disabled:opacity-40"
                  >
                    {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Bookmark className="h-3.5 w-3.5" />}
                    <span>Guardar captura</span>
                  </button>
                  <button
                    type="button"
                    disabled={!uploadDataUrl || !uploadTitle.trim() || uploading}
                    onClick={() => void handleSaveUpload(true)}
                    className="flex h-9 items-center justify-center gap-1.5 rounded-full bg-[var(--cs-secondary-container)] text-[11.5px] font-semibold text-[var(--cs-on-secondary)] disabled:opacity-40"
                  >
                    <Wand2 className="h-3.5 w-3.5" />
                    <span>Guardar y analizar con IA</span>
                  </button>
                </div>
              </div>
              )}
              </div>
            </div>
          ) : subView === "url" ? (
            /* MODE B2: High-Fidelity URL Extractor View */
            <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto">
              <form onSubmit={handleExtractUrl} className={extraction ? "flex flex-col gap-2" : "flex flex-1 flex-col justify-center rounded-[20px] bg-[var(--cs-surface)] p-4"}>
                <div className={extraction ? "" : "mx-auto w-full max-w-xl"}>
                  {!extraction && <label htmlFor="reference-url" className="mb-3 block text-lg font-semibold text-[var(--cs-ink)]">Pega el enlace de la página</label>}
                <div className="flex flex-col gap-2 sm:flex-row">
                  <div className="flex h-11 min-w-0 items-center gap-2.5 rounded-full bg-[var(--cs-shell)] px-4 ring-1 ring-[var(--cs-ink-3)] focus-within:ring-[var(--cs-primary)] sm:flex-1">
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
                  <div className="flex flex-wrap items-center gap-3 rounded-[18px] bg-[var(--cs-surface)] px-4 py-2.5 text-[11px] text-[var(--cs-ink-2)]">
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
              <div className={extraction ? "flex-1 overflow-y-auto pr-1" : "hidden"}>

                {extraction && (
                  <div className="flex flex-col gap-4">
                    {/* Featured Full-Page Card */}
                    <div className="os-squircle flex flex-col gap-3 rounded-[22px] bg-[var(--cs-surface)] p-4 md:flex-row">
                      {extraction.fullPageImagePath && (
                        <div className="h-44 w-full shrink-0 overflow-hidden rounded-[14px] bg-[var(--cs-canvas)] md:w-56">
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
                          value={fullPageTitle}
                          onChange={(e) => setFullPageTitle(e.target.value)}
                          className="h-8 rounded-full bg-[var(--cs-surface-high)] px-3 text-[12px] font-medium text-[var(--cs-ink)] outline-none"
                        />
                        <input
                          type="text"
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
            </div>
          ) : references.length === 0 ? (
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
                    <span className="grid h-14 w-14 place-items-center rounded-[20px] bg-[var(--cs-secondary-container)] text-[var(--cs-on-secondary)]"><Layers className="h-7 w-7" /></span>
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
                <div className="flex items-center gap-1 rounded-full bg-[var(--cs-surface)] p-1">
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
                        className={`relative isolate flex-1 rounded-full py-1 text-[10.5px] font-medium transition-colors ${
                          active
                            ? "text-[var(--cs-on-primary)]"
                            : "text-[var(--cs-ink-2)] hover:text-[var(--cs-ink)]"
                        }`}
                      >
                        {active && <MorphPill id="reference-tone" />}
                        {t.label}
                      </button>
                    );
                  })}
                </div>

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
          )}
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
