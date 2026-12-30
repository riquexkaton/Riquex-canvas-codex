/// <reference types="vite/client" />
import { DockSurface } from "../canvas/CanvasBackground";
import { dismissCue, useNekoFeedback } from "../../hooks/useNekoFeedback";
import { Neko } from "../../components/Neko";
import { useSyncExternalStore, useEffect, useLayoutEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Bookmark, MessageSquareText } from "lucide-react";
import { focusReviewTarget, usePromptMascot } from "./selectors";
import { PromptFields } from "./PromptFields";
import { PromptActions } from "./PromptActions";
import { usePrompt } from "./usePrompt";

const COLLAPSED_HEIGHT = 36;
const EXPANDED_WIDTH = 620;

function subscribeLayout(update: () => void) {
  window.addEventListener("rq:prompt-layout", update);
  return () => window.removeEventListener("rq:prompt-layout", update);
}

const floatingComposer = () => document.documentElement.hasAttribute("data-rq-floating");

export function BottomPromptBar() {
  const containerRef = useRef<HTMLDivElement>(null);
  const collapsedMeasureRef = useRef<HTMLDivElement>(null);
  const expandedMeasureRef = useRef<HTMLFormElement>(null);

  const prompt = usePrompt();
  const {
    launcherOpen, linkedPrototypes, text, attachments, intentMode,
    pinnedReferenceIds, setManualTargetId, setIntentMode, setText, setLauncherOpen, playingPrototypeId,
    pinnedRefObjects, referenceMode, sending, result, handleSubmit, setIsDraggingFile, addImageFiles,
    isDraggingFile, textareaRef, explicitEditProto, targetMenuOpen, matchingCommands
  } = prompt;

  const [collapsedWidth, setCollapsedWidth] = useState(218);
  const [expandedHeight, setExpandedHeight] = useState(118);
  const [viewportWidth, setViewportWidth] = useState(() => window.innerWidth);

  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useEffect(() => {
    if (!launcherOpen) return;
    const onDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setLauncherOpen(false);
      }
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [launcherOpen, setLauncherOpen]);

  useEffect(() => {
    if (!launcherOpen) return;
    const timer = window.setTimeout(() => textareaRef.current?.focus(), 60);
    return () => clearTimeout(timer);
  }, [launcherOpen]);

  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(240, Math.max(60, el.scrollHeight))}px`;
  }, [text, launcherOpen]);

  const floating = useSyncExternalStore(subscribeLayout, floatingComposer);
  useLayoutEffect(() => {
    const el = collapsedMeasureRef.current;
    if (!el) return;
    const measure = () => {
      const w = Math.ceil(el.getBoundingClientRect().width);
      if (w > 120) setCollapsedWidth(Math.max(218, w));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [floating, text, pinnedRefObjects.length, referenceMode]);

  useEffect(() => {
    if (!launcherOpen) return;
    const el = expandedMeasureRef.current;
    if (!el) return;
    const measure = () => {
      const h = Math.ceil(el.getBoundingClientRect().height);
      if (h > COLLAPSED_HEIGHT) setExpandedHeight(h);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [
    launcherOpen,
    text,
    attachments.length,
    intentMode,
    explicitEditProto?.id,
    targetMenuOpen,
    linkedPrototypes.length,
    pinnedRefObjects.length,
    matchingCommands.length
  ]);

  const shellTransition = launcherOpen
    ? {
        height: { type: "spring" as const, stiffness: 330, damping: 27, mass: 0.9 },
        width: { type: "spring" as const, stiffness: 360, damping: 29, mass: 0.88 },
        "--rq-radius": { type: "spring" as const, stiffness: 360, damping: 30 }
      }
    : {
        height: { type: "spring" as const, stiffness: 420, damping: 33, mass: 0.82 },
        width: { type: "spring" as const, stiffness: 330, damping: 30, mass: 0.9, delay: 0.045 },
        "--rq-radius": { type: "spring" as const, stiffness: 380, damping: 32 }
      };

  const availableWidth = Math.max(0, viewportWidth - 108);
  const targetWidth = Math.min(EXPANDED_WIDTH, availableWidth);
  const showNeko = usePromptMascot();
  const feedback = useNekoFeedback(linkedPrototypes);
  const canPrepare = !text && !attachments.length && intentMode === "auto" && !pinnedReferenceIds.length;
  const handleAdvice = () => {
    const fix = feedback?.fix;
    if (!fix) return;
    dismissCue();
    const frame = focusReviewTarget(fix.id);
    if (!frame || !canPrepare) return;
    setManualTargetId(frame.id);
    setIntentMode("edit");
    setText(fix.prompt);
    setLauncherOpen(true);
  };
  const collapsedPreview = prompt.directMode ? `Directo · ${text.trim() || "Escribir…"}` : text.trim() || "Escribir a Codex…";


  if (playingPrototypeId) return null;

  // The centered Codex composer occupies the lower edge on narrow windows.
  const lift = floating && (launcherOpen || viewportWidth < 880);
  return (
    <div
      className="pointer-events-none absolute left-0 z-[60] flex motion-safe:transition-[bottom] motion-safe:duration-200 motion-safe:ease-out"
      style={{
        bottom: floating ? (lift ? 68 : 16) : 0,
        right: floating ? 16 : 0,
        justifyContent: floating ? "flex-end" : "center",
      }}
    >
      <div
        ref={collapsedMeasureRef}
        aria-hidden="true"
        className="pointer-events-none invisible fixed -bottom-40 left-0 flex h-[36px] items-center gap-2 whitespace-nowrap px-4 text-[11.5px] font-medium"
      >
        <MessageSquareText className="h-3.5 w-3.5 shrink-0" />
        <span className="max-w-[200px] truncate">{collapsedPreview}</span>
        {pinnedRefObjects.length > 0 && (
          <span className="inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 font-mono text-[9.5px]">
            <Bookmark className="h-2.5 w-2.5" />
            <span>
              {pinnedRefObjects.length}·{referenceMode === "faithful" ? "Fiel" : "Insp"}
            </span>
          </span>
        )}
        <kbd className="os-squircle rounded-[5px] px-1.5 py-0.5 font-mono text-[9.5px]">/</kbd>
      </div>

      <div ref={containerRef} className="pointer-events-none relative">
        {showNeko && (
          <Neko open={launcherOpen} text={text} sending={sending} result={result}
            feedback={feedback} onAdvice={handleAdvice} canPrepare={canPrepare} />
        )}
        <motion.div
          initial={false}
          animate={{
            width: launcherOpen ? targetWidth : floating ? 96 : collapsedWidth,
            height: launcherOpen ? expandedHeight : floating ? 42 : COLLAPSED_HEIGHT,
            "--rq-radius": launcherOpen ? "26px" : "18px"
          }}
          transition={shellTransition}
          style={{ maxWidth: "calc(100vw - 108px)", borderBottomLeftRadius: floating ? 18 : 0, borderBottomRightRadius: floating ? 18 : 0 }}
          className={`os-squircle pointer-events-auto relative ${floating ? "rq-panel rq-floating-chat" : "rq-dock rq-dock-bottom"}`}
        >
          {!floating && <DockSurface />}
          <div className="os-squircle relative h-full w-full overflow-hidden rounded-[inherit]">
            <AnimatePresence initial={false}>
              {floating && !launcherOpen && (
                <motion.button
                  key="corner-chat"
                  type="button"
                  aria-label="Abrir chat de Riquex Canvas"
                  onClick={() => setLauncherOpen(true)}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.12 }}
                  className="absolute inset-0 flex items-center justify-center gap-2 bg-[var(--cs-primary)] text-[12px] font-semibold text-[var(--cs-on-primary)] transition-colors hover:bg-[var(--cs-primary-strong)]"
                >
                  <MessageSquareText className="size-4" />
                  Chat
                </motion.button>
              )}
              {!floating && !launcherOpen && (
                <motion.button
                  key="bottom-pill-content"
                  type="button"
                  onClick={() => setLauncherOpen(true)}
                  initial={{ opacity: 0, y: 3 }}
                  animate={{
                    opacity: 1,
                    y: 0,
                    transition: { duration: 0.16, delay: 0.13, ease: [0.2, 0, 0, 1] }
                  }}
                  exit={{ opacity: 0, y: 3, transition: { duration: 0.08, ease: "easeOut" } }}
                  style={{ width: Math.min(collapsedWidth, availableWidth), x: "-50%" }}
                  className="absolute bottom-0 left-1/2 flex h-[36px] items-center justify-center gap-2 whitespace-nowrap px-4 text-[11.5px] font-medium text-[var(--cs-ink-2)] transition-colors hover:text-[var(--cs-ink)]"
                >
                  <MessageSquareText className="h-3.5 w-3.5 shrink-0 text-[var(--cs-primary)]" />
                  <span className="max-w-[200px] truncate">{collapsedPreview}</span>
                  {pinnedRefObjects.length > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--cs-secondary-container)] px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-[var(--cs-on-secondary)]">
                      <Bookmark className="h-2.5 w-2.5" />
                      <span>
                        {pinnedRefObjects.length}·{referenceMode === "faithful" ? "Fiel" : "Insp"}
                      </span>
                    </span>
                  )}
                  <kbd className="os-squircle rounded-[5px] bg-[var(--cs-surface)] px-1.5 py-0.5 font-mono text-[9.5px] text-[var(--cs-ink-3)]">
                    /
                  </kbd>
                </motion.button>
              )}

              {launcherOpen && (
                <motion.form
                  ref={expandedMeasureRef}
                  key="bottom-expanded-content"
                  onSubmit={handleSubmit}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDraggingFile(true);
                  }}
                  onDragLeave={() => setIsDraggingFile(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDraggingFile(false);
                    if (e.dataTransfer.files?.length) {
                      void addImageFiles(e.dataTransfer.files);
                    }
                  }}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{
                    opacity: 1,
                    y: 0,
                    transition: { duration: 0.16, delay: 0.09, ease: [0.2, 0, 0, 1] }
                  }}
                  exit={{ opacity: 0, y: 4, transition: { duration: 0.08, ease: "easeOut" } }}
                  style={{ width: targetWidth, x: "-50%" }}
                  className={`absolute bottom-0 left-1/2 flex max-h-[70dvh] flex-col gap-2 overflow-y-auto px-4 pb-3 pt-3.5 max-[428px]:px-2.5 ${
                    isDraggingFile ? "ring-2 ring-inset ring-[var(--cs-primary)]" : ""
                  }`}
                >
                  <PromptFields prompt={prompt} />
                  <PromptActions prompt={prompt} />
                </motion.form>
              )}
            </AnimatePresence>
          </div>
        </motion.div>
      </div>
    </div>
  );
}
