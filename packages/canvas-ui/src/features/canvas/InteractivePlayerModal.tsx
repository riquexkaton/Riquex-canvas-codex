import { useFormatSession } from "../format/useFormatSession";
import { usePlayback } from "./selectors";
import { useFrameComments } from "../comments/selectors";
import { syncInspector } from "../comments/inspector";
import { DockSurface } from "./CanvasBackground";
import { MorphPill, PillGroup } from "../../components/MorphPill";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  AppWindow,
  Check,
  ChevronUp,
  Code2,
  Download,
  Laptop,
  Maximize2,
  Monitor,
  RefreshCw,
  Smartphone,
  Tablet,
  X
} from "lucide-react";
import { apiFetch } from "../../lib/api";
import { usePreviewDocument } from "./usePreview";
import { downloadPrototypeHtml } from "./exportHtml";
import { M3_EASE_EFFECTS } from "../../lib/motion";
import { Tooltip } from "../../components/Tooltip";

type PlayerViewport = "full" | "desktop" | "laptop720" | "tablet" | "mobile";

const PLAYER_VIEWPORTS: Array<{
  id: PlayerViewport;
  label: string;
  width: string;
  height?: string;
  icon: typeof Maximize2;
}> = [
  { id: "full", label: "Pantalla completa", width: "100%", icon: Maximize2 },
  { id: "desktop", label: "Desktop (1200px)", width: "1200px", icon: Monitor },
  { id: "laptop720", label: "Laptop 720p (1280×720)", width: "1280px", height: "720px", icon: Laptop },
  { id: "tablet", label: "Tablet (768px)", width: "768px", icon: Tablet },
  { id: "mobile", label: "Mobile (390×844)", width: "390px", height: "844px", icon: Smartphone }
];

import { FormatEditor } from "../format/FormatEditor";
import { formatPreview } from "../format/preview";

export function InteractivePlayerModal() {
  const [playerFrame, setPlayerFrame] = useState<HTMLIFrameElement | null>(null);
  const [selectedViewport, setViewport] = useState<PlayerViewport | null>(null);
  const [notchHidden, setNotchHidden] = useState(false);
  const [notchPeeking, setNotchPeeking] = useState(false);
  const [copiedHtml, setCopiedHtml] = useState(false);

  const {
    playingPrototypeId,
    prototypes,
    mode,
    reloadTokens,
    setMode,
    setPlayingPrototypeId,
    bumpReload,
    showToast
  } = usePlayback();
  const closeFormat = useCallback(() => setMode("interact"), [setMode]);

  const prototype = useMemo(
    () =>
      playingPrototypeId
        ? prototypes.find((p) => p.id === playingPrototypeId) ?? null
        : null,
    [playingPrototypeId, prototypes]
  );

  const viewport = selectedViewport ?? (
    prototype?.viewport === "mobile" || prototype?.viewport === "tablet" ? prototype.viewport : "full"
  );
  const latest = prototype ? reloadTokens[prototype.id] ?? 0 : 0;
  const { reloadToken, trackEditing } = useFormatSession(prototype?.id, latest);
  const preview = usePreviewDocument(prototype?.id, reloadToken, { freeze: false });
  // Replace the iframe only with the response that belongs to its key. Starting
  // a stale srcdoc and superseding it mid-load can leave Chromium with no layout.
  // An explicit restart still resets the interactive state for identical HTML.
  const displayedToken = preview?.token ?? reloadToken;

  const comments = useFrameComments(prototype?.id);

  // Reset default viewport & notch visibility when switching which prototype is playing
  useEffect(() => {
    setViewport(null);
    setNotchHidden(false);
    setNotchPeeking(false);
  }, [prototype?.id]);

  // Unhide notch automatically whenever leaving fullscreen mode
  useEffect(() => {
    if (viewport !== "full") {
      setNotchHidden(false);
      setNotchPeeking(false);
    }
  }, [viewport]);

  // Sync bridge mode (interact vs DOM pick) with the live interactive iframe
  useEffect(() => {
    if (!prototype) return;
    const win = playerFrame?.contentWindow;
    if (!win) return;
    syncInspector(win, prototype.id, mode, comments, true);
  }, [playerFrame, mode, comments, prototype, displayedToken]);

  const handleCopyHtml = async () => {
    if (!prototype) return;
    try {
      const res = await apiFetch(`api/prototypes/${encodeURIComponent(prototype.id)}/html`);
      if (!res.ok) throw new Error("read error");
      const html = await res.text();
      await navigator.clipboard.writeText(html);
      setCopiedHtml(true);
      showToast(`HTML de "${prototype.title}" copiado`, "success");
      window.setTimeout(() => setCopiedHtml(false), 1800);
    } catch {
      showToast("No se pudo copiar el código HTML.", "warn");
    }
  };

  const handleDownloadHtml = async () => {
    if (!prototype) return;
    await downloadPrototypeHtml(prototype, showToast);
  };

  const activeVp = PLAYER_VIEWPORTS.find((v) => v.id === viewport) || PLAYER_VIEWPORTS[0];
  const isNotchVisible = !notchHidden || notchPeeking;

  return (
    <AnimatePresence>
      {prototype && (
        <motion.div
          key={`player-${prototype.id}`}
          initial={{ opacity: 0, scale: 0.985 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.985 }}
          transition={M3_EASE_EFFECTS}
          className="@container absolute inset-0 z-40 flex flex-col overflow-hidden bg-[var(--cs-canvas)]"
        >
          {/* Hover sensor strip to peek the notch back when folded in fullscreen */}
          {viewport === "full" && notchHidden && !notchPeeking && (
            <div
              onPointerEnter={event => event.pointerType === "touch" ? setNotchHidden(false) : setNotchPeeking(true)}
              className="absolute left-1/2 top-0 z-50 flex h-2 w-44 -translate-x-1/2 cursor-pointer items-center justify-center"
            >
              <span className="h-1 w-12 rounded-full bg-[var(--cs-ink-2)] transition-colors hover:bg-[var(--cs-primary)]" />
            </div>
          )}

          {/* Reserve the actual toolbar height, including the folded handle, above the page's links. */}
          <div className={`pointer-events-none relative z-50 flex shrink-0 items-start justify-center ${isNotchVisible ? "" : "h-2"}`}>
            <motion.div
              initial={{ y: "-100%", opacity: 0 }}
              animate={{
                y: isNotchVisible ? "0%" : "-100%",
                opacity: isNotchVisible ? 1 : 0
              }}
              exit={{ y: "-100%", opacity: 0 }}
              transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
              onFocusCapture={() => { if (notchHidden) setNotchPeeking(true); }}
              onBlurCapture={event => {
                if (!event.currentTarget.contains(event.relatedTarget)) setNotchPeeking(false);
              }}
              onMouseLeave={event => {
                if (!event.currentTarget.querySelector(":focus-visible")) setNotchPeeking(false);
              }}
              className={`${isNotchVisible ? "pointer-events-auto" : "pointer-events-none"} relative -mt-[1px]`}
            >
              <div className="os-squircle relative flex h-[41px] items-center gap-2 rq-dock rq-dock-top rq-player-controls px-3 pt-px @max-[440px]:h-[72px] @max-[440px]:flex-col @max-[440px]:justify-center @max-[440px]:gap-1">
                <DockSurface />
                {/* Frame Title */}
                <div className="hidden max-w-[180px] items-center gap-2 pr-1 @min-[640px]:flex">
                  <AppWindow className="h-3.5 w-3.5 shrink-0 text-[var(--cs-primary)]" />
                  <span className="truncate text-[11.5px] font-medium text-[var(--cs-ink)]">
                    {prototype.title}
                  </span>
                </div>

                <span className="hidden h-4 w-px bg-[var(--cs-outline)] @min-[640px]:block" />

                {/* Responsive Viewport Switcher */}
                <PillGroup label="Viewport del reproductor" value={viewport} className="flex items-center gap-0.5 rounded-full bg-[var(--cs-surface)] p-0.5">
                  {PLAYER_VIEWPORTS.map(({ id, label, icon: Icon }) => {
                    const active = viewport === id;
                    return (
                      <Tooltip key={id} label={label} placement="bottom">
                        <button
                          type="button"
                          aria-label={label} aria-pressed={active}
                          onClick={() => setViewport(id)}
                          className={`relative flex h-6 w-7 items-center justify-center rounded-full transition-colors ${
                            active
                              ? "text-[var(--cs-on-primary)]"
                              : "text-[var(--cs-ink-2)] hover:text-[var(--cs-ink)]"
                          }`}
                        >
                          {active && (
                            <MorphPill />
                          )}
                          <Icon className="relative z-10 h-3 w-3" />
                        </button>
                      </Tooltip>
                    );
                  })}
                </PillGroup>

                <span className="hidden h-4 w-px bg-[var(--cs-outline)] @min-[440px]:block" />

                <div className="flex items-center gap-2 @max-[440px]:gap-1">
                  {/* Copy / Download Artifact HTML */}
                  <Tooltip label={copiedHtml ? "Copiado" : "Copiar código HTML"} placement="bottom">
                    <button
                      type="button"
                      aria-label={copiedHtml ? "Copiado" : "Copiar código HTML"}
                      onClick={() => void handleCopyHtml()}
                      className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--cs-ink-2)] transition-colors hover:bg-[var(--cs-surface-high)] hover:text-[var(--cs-ink)]"
                    >
                      {copiedHtml ? (
                        <Check className="h-3.5 w-3.5 text-[var(--cs-primary)]" />
                      ) : (
                        <Code2 className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </Tooltip>

                  <Tooltip label="Descargar .html" placement="bottom">
                    <button
                      type="button"
                      aria-label="Descargar .html"
                      onClick={() => void handleDownloadHtml()}
                      className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--cs-ink-2)] transition-colors hover:bg-[var(--cs-surface-high)] hover:text-[var(--cs-ink)]"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </button>
                  </Tooltip>

                  {/* Reload Interactive State */}
                  <Tooltip label="Reiniciar vista" placement="bottom">
                    <button
                      type="button"
                      aria-label="Reiniciar vista"
                      onClick={() => bumpReload(prototype.id)}
                      className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--cs-ink-2)] transition-colors hover:bg-[var(--cs-surface-high)] hover:text-[var(--cs-ink)]"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                    </button>
                  </Tooltip>

                  {/* Fold notch in fullscreen so top-center navigation is never obstructed */}
                  {viewport === "full" && (
                    <Tooltip
                      label={notchHidden ? "Fijar barra superior" : "Ocultar barra superior"}
                      description="Deja libre el borde superior (pasa el cursor arriba para mostrarla)"
                      placement="bottom"
                    >
                      <button
                        type="button"
                        aria-label={notchHidden ? "Fijar barra superior" : "Ocultar barra superior"}
                        onClick={() => {
                          if (notchHidden) {
                            setNotchHidden(false);
                            setNotchPeeking(false);
                          } else {
                            setNotchHidden(true);
                            setNotchPeeking(false);
                          }
                        }}
                        className={`flex h-7 w-7 items-center justify-center rounded-full transition-colors ${
                          notchHidden
                            ? "bg-[var(--cs-secondary-container)] text-[var(--cs-on-secondary)]"
                            : "text-[var(--cs-ink-2)] hover:bg-[var(--cs-surface-high)] hover:text-[var(--cs-ink)]"
                        }`}
                      >
                        <ChevronUp
                          className={`h-3.5 w-3.5 transition-transform ${notchHidden ? "rotate-180" : ""}`}
                        />
                      </button>
                    </Tooltip>
                  )}

                  {/* Exit Back to Canvas */}
                  <Tooltip label="Volver al canvas" shortcut="ESC" placement="bottom">
                    <button
                      type="button"
                      onClick={() => setPlayingPrototypeId(null)}
                      className="flex h-7 items-center gap-1 rounded-full bg-[var(--cs-surface-high)] px-2.5 text-[11px] font-medium text-[var(--cs-ink)] transition hover:bg-[var(--cs-surface-highest)]"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>Salir</span>
                    </button>
                  </Tooltip>
                </div>
              </div>
            </motion.div>
          </div>

          {/* Interactive Live Webpage Stage */}
          <div
            className={`rq-stage flex flex-1 items-center justify-center overflow-hidden ${
              viewport === "full" ? "p-0" : "px-6 pb-6 pt-4"
            }`}
          >
            <motion.div
              style={{
                width: viewport === "full" ? "100%" : "min(100%, " + activeVp.width + ")",
                maxWidth: "100%",
                height: activeVp.height ? "min(100%, " + activeVp.height + ")" : "100%",
                maxHeight: "100%"
              }}
              className={`rq-device relative overflow-hidden bg-[var(--cs-shell)] ${
                viewport === "full"
                  ? "rounded-none"
                  : viewport === "mobile" ? "os-squircle rounded-[36px]" : "os-squircle rounded-[18px]"
              }`}
            >
              <iframe
                ref={setPlayerFrame}
                data-player-prototype-id={prototype.id}
                key={`player-${prototype.id}-${displayedToken}`}
                srcDoc={preview && preview.html + formatPreview}
                title={`${prototype.title} — Interactivo`}
                className="h-full w-full border-0 bg-[var(--cs-canvas)]"
                sandbox="allow-scripts allow-forms allow-modals"
              />
              {mode === "format" && playerFrame && preview?.kind === "design" && preview.token === reloadToken && (
                <FormatEditor frame={playerFrame} id={prototype.id} close={closeFormat} onEditing={trackEditing} />
              )}
            </motion.div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
