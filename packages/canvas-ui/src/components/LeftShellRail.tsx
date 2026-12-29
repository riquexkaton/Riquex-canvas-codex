import { suggestTip } from "../hooks/useNekoFeedback";
import { WorkspaceRail } from "./WorkspaceRail";
import { MorphPill, PillGroup } from "./MorphPill";
import { motion } from "motion/react";
import { useReactFlow } from "@xyflow/react";
import {
  AppWindow,
  Bookmark,
  CircleHelp,
  Crosshair,
  Hand,
  Maximize2,
  MessageSquare,
  Paintbrush,
  Pin,
  SlidersHorizontal
} from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import type { CanvasMode } from "@riquex/shared";
import { useCanvasStore, type TopDrawerTab } from "../store/canvasStore";
import { M3_SPRING_FAST } from "../lib/motion";
import { Tooltip } from "./Tooltip";

const TOOLS: Array<{
  mode: CanvasMode;
  label: string;
  description: string;
  shortcut?: string;
  icon: typeof Hand;
}> = [
  {
    mode: "move",
    label: "Navegar y mover",
    description: "Arrastra frames o usa Mayús y arrastra sobre el lienzo para seleccionar varios. Supr elimina la selección.",
    shortcut: "V",
    icon: Hand
  },
  {
    mode: "pick",
    label: "Comentar elemento",
    description: "Haz clic en cualquier elemento del prototipo",
    shortcut: "C",
    icon: Crosshair
  },
  {
    mode: "format",
    label: "Editar formato",
    description: "Selecciona un elemento de cualquier frame para editarlo",
    icon: Paintbrush
  },
  {
    mode: "free-pin",
    label: "Pin libre",
    description: "Deja una nota en cualquier punto del canvas",
    shortcut: "N",
    icon: Pin
  }
];

export function LeftShellRail() {
  const { fitView } = useReactFlow();

  const {
    mode,
    topDrawerTab,
    helpOpen,
    settingsOpen,
    referencesOpen,
    playingPrototypeId,
    pinnedReferencesCount,
    curatingReferencesCount,
    activeConversationId,
    prototypes,
    comments,
    selectedPrototypeIds,
    setMode,
    setTopDrawerTab,
    setHelpOpen,
    setSettingsOpen,
    setReferencesOpen,
    requestFocusPrototype
  } = useCanvasStore(
    useShallow((s) => ({
      mode: s.mode,
      topDrawerTab: s.topDrawerTab,
      helpOpen: s.helpOpen,
      settingsOpen: s.settingsOpen,
      referencesOpen: s.referencesOpen,
      playingPrototypeId: s.playingPrototypeId,
      pinnedReferencesCount: s.pinnedReferenceIds.length,
      curatingReferencesCount: s.curatingReferenceIds.length,
      activeConversationId: s.activeConversationId,
      prototypes: s.prototypes,
      comments: s.comments,
      selectedPrototypeIds: s.selectedPrototypeIds,
      setMode: s.setMode,
      setTopDrawerTab: s.setTopDrawerTab,
      setHelpOpen: s.setHelpOpen,
      setSettingsOpen: s.setSettingsOpen,
      setReferencesOpen: s.setReferencesOpen,
      requestFocusPrototype: s.requestFocusPrototype
    }))
  );

  const isExtendedView = Boolean(playingPrototypeId);

  const visiblePrototypes = activeConversationId
    ? prototypes.filter((p) => p.linkedConversationId === activeConversationId)
    : [];

  const scopedProtoIds = new Set(visiblePrototypes.map((p) => p.id));
  const openCommentsCount = activeConversationId
    ? comments.filter(
        (c) =>
          c.status !== "resolved" &&
          (c.linkedConversationId === activeConversationId ||
            (c.prototypeId !== null && scopedProtoIds.has(c.prototypeId)))
      ).length
    : 0;

  const activeProto =
    selectedPrototypeIds.length === 1
      ? visiblePrototypes.find((p) => p.id === selectedPrototypeIds[0]) ?? visiblePrototypes[0]
      : visiblePrototypes[0];

  const toggleTab = (tab: TopDrawerTab) => {
    setTopDrawerTab(topDrawerTab === tab ? null : tab);
  };

  return (
    <aside className="rq-tool-rail relative isolate z-40 flex h-full w-[56px] shrink-0 flex-col items-center justify-between py-2.5 select-none">
      <div className="flex flex-col items-center gap-3">
        <svg
          role="img"
          aria-label="Riquex Canvas"
          viewBox="13 10 42 44"
          fill="currentColor"
          className="h-5 w-5 shrink-0 text-[var(--cs-primary)]"
        >
          <path d="M16 14H35C43.284 14 50 20.716 50 29C50 35.1 46.35 40.35 41.1 42.7L50 52H37.5L29.8 43.5H26V52H16V14ZM26 23V34.5H34.5C37.8 34.5 40 32.2 40 28.75C40 25.3 37.8 23 34.5 23H26Z" />
          <circle cx="48" cy="16" r="4.5" />
        </svg>
        <PillGroup label="Herramientas" value={mode} vertical className="flex flex-col items-center gap-1 rounded-full bg-[var(--rq-rail-group)] p-1">
          {TOOLS.map(({ mode: toolMode, label, description, shortcut, icon: Icon }) => {
            const active = mode === toolMode;
            return (
              <Tooltip
                key={toolMode}
                label={label}
                description={description}
                shortcut={shortcut}
                placement="right"
              >
                <motion.button
                  whileTap={{ scale: 0.88 }}
                  type="button"
                  aria-label={label}
                  aria-pressed={active}
                  onClick={() => {
                    if (!active && (toolMode === "pick" || toolMode === "free-pin" || toolMode === "move")) suggestTip(toolMode);
                    setMode(active && toolMode === "format" ? "move" : toolMode);
                  }}
                  className={`relative flex h-7 w-7 items-center justify-center rounded-full transition-colors ${
                    active
                      ? "text-[var(--cs-on-primary)]"
                      : "text-[var(--cs-ink-2)] hover:text-[var(--cs-ink)]"
                  }`}
                >
                  {active && (
                    <MorphPill />
                  )}
                  <Icon className="relative z-10 h-3.5 w-3.5" />
                </motion.button>
              </Tooltip>
            );
          })}
        </PillGroup>
      </div>

      {visiblePrototypes.length > 1 ? (
        <WorkspaceRail frames={visiblePrototypes} />
      ) : (
      <Tooltip
        label={activeProto ? activeProto.title : "Sin frames"}
        description={activeProto ? "Clic para centrar este frame" : "Crea un frame para empezar"}
        placement="right"
      >
        <button
          type="button"
          aria-label={activeProto?.title || "Canvas"}
          onClick={() => {
            if (activeProto) requestFocusPrototype(activeProto.id);
            else setSettingsOpen(true, "frames");
          }}
          className="group flex flex-col items-center gap-2 rounded-full bg-[var(--rq-rail-group)] px-1.5 py-2.5 text-[var(--cs-ink-2)] transition-colors hover:bg-[var(--cs-surface-high)] hover:text-[var(--cs-ink)]"
        >
          <AppWindow className="h-3.5 w-3.5 shrink-0 text-[var(--cs-primary)]" />
          <span className="cs-vertical-text max-h-[132px] truncate text-[10.5px] font-medium tracking-[0.02em]">
            {activeProto ? activeProto.title : "Canvas"}
          </span>
        </button>
      </Tooltip>
      )}

      <div className="flex flex-col items-center gap-1.5 rounded-full bg-[var(--rq-rail-group)] p-1">
        <Tooltip
          label="Comentarios"
          description={
            isExtendedView
              ? "Sal de la vista extendida para abrir comentarios"
              : openCommentsCount > 0
                ? `${openCommentsCount} abiertos`
                : "Ver hilos y lotes"
          }
          placement="right"
        >
          <motion.button
            whileTap={isExtendedView ? undefined : { scale: 0.88 }}
            transition={M3_SPRING_FAST}
            type="button"
            id="rq-comments-toggle"
            aria-label="Comentarios" aria-expanded={topDrawerTab === "comments"}
            disabled={isExtendedView}
            onClick={() => {
              if (!isExtendedView) toggleTab("comments");
            }}
            className={`relative flex h-8 w-8 items-center justify-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-35 ${
              !isExtendedView && topDrawerTab === "comments"
                ? "bg-[var(--cs-primary)] text-[var(--cs-on-primary)]"
                : "bg-transparent text-[var(--cs-ink-2)] hover:bg-[var(--cs-surface-high)] hover:text-[var(--cs-ink)] disabled:hover:bg-[var(--cs-surface)] disabled:hover:text-[var(--cs-ink-2)]"
            }`}
          >
            <MessageSquare className="h-3.5 w-3.5" />
            {openCommentsCount > 0 && (
              <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--cs-primary)] px-1 font-mono text-[9px] font-semibold text-[var(--cs-on-primary)]">
                {openCommentsCount}
              </span>
            )}
          </motion.button>
        </Tooltip>

        <Tooltip
          label="Centrar canvas"
          description={isExtendedView ? "Disponible en el lienzo principal" : undefined}
          placement="right"
        >
          <motion.button
            whileTap={isExtendedView ? undefined : { scale: 0.88 }}
            transition={M3_SPRING_FAST}
            type="button"
            aria-label="Centrar canvas"
            disabled={isExtendedView}
            onClick={() => {
              if (!isExtendedView) void fitView({ padding: { top: "110px", bottom: "108px", left: "84px", right: "50px" }, duration: 320 });
            }}
            className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--cs-ink-2)] transition-colors hover:bg-[var(--cs-surface-high)] hover:text-[var(--cs-ink)] disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-[var(--cs-ink-2)]"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </motion.button>
        </Tooltip>

        <Tooltip
          label="Biblioteca de Referencias"
          description={
            isExtendedView
              ? "Sal de la vista extendida para abrir referencias"
              : pinnedReferencesCount > 0
                ? `${pinnedReferencesCount} fijada${pinnedReferencesCount > 1 ? "s" : ""} para el próximo diseño`
                : "Explora tus referencias curadas o extrae secciones desde una URL"
          }
          placement="right"
        >
          <motion.button
            whileTap={isExtendedView ? undefined : { scale: 0.88 }}
            transition={M3_SPRING_FAST}
            type="button"
            aria-label="Biblioteca de referencias" aria-expanded={referencesOpen}
            disabled={isExtendedView}
            onClick={() => {
              if (!isExtendedView) setReferencesOpen(!referencesOpen);
            }}
            className={`relative flex h-8 w-8 items-center justify-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-35 ${
              !isExtendedView && referencesOpen
                ? "bg-[var(--cs-primary)] text-[var(--cs-on-primary)]"
                : "text-[var(--cs-ink-2)] hover:bg-[var(--cs-surface-high)] hover:text-[var(--cs-ink)] disabled:hover:bg-transparent disabled:hover:text-[var(--cs-ink-2)]"
            }`}
          >
            <Bookmark className="h-3.5 w-3.5" />
            {curatingReferencesCount > 0 ? (
              <span className="absolute -right-0.5 -top-0.5 flex h-2.5 w-2.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--cs-primary)] opacity-75" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[var(--cs-primary)]" />
              </span>
            ) : pinnedReferencesCount > 0 ? (
              <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--cs-primary)] px-1 font-mono text-[9px] font-semibold text-[var(--cs-on-primary)]">
                {pinnedReferencesCount}
              </span>
            ) : null}
          </motion.button>
        </Tooltip>

        <Tooltip
          label="Ajustes y color"
          description={
            isExtendedView
              ? "Sal de la vista extendida para abrir ajustes"
              : "Color OKLCH personalizado, frames y preferencias"
          }
          placement="right"
        >
          <motion.button
            whileTap={isExtendedView ? undefined : { scale: 0.88 }}
            transition={M3_SPRING_FAST}
            type="button"
            aria-label="Ajustes y color" aria-expanded={settingsOpen}
            disabled={isExtendedView}
            onClick={() => {
              if (!isExtendedView) setSettingsOpen(!settingsOpen);
            }}
            className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-35 ${
              !isExtendedView && settingsOpen
                ? "bg-[var(--cs-primary)] text-[var(--cs-on-primary)]"
                : "text-[var(--cs-ink-2)] hover:bg-[var(--cs-surface-high)] hover:text-[var(--cs-ink)] disabled:hover:bg-transparent disabled:hover:text-[var(--cs-ink-2)]"
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
          </motion.button>
        </Tooltip>

        <Tooltip
          label="Ayudas de Impeccable"
          description={
            isExtendedView
              ? "Sal de la vista extendida para abrir Impeccable"
              : "Comandos opcionales (/polish, /audit, /bolder, /distill…) bajo demanda"
          }
          placement="right"
        >
          <motion.button
            whileTap={isExtendedView ? undefined : { scale: 0.88 }}
            transition={M3_SPRING_FAST}
            type="button"
            aria-label="Ayudas de Impeccable" aria-expanded={helpOpen}
            disabled={isExtendedView}
            onClick={() => {
              if (!isExtendedView) setHelpOpen(!helpOpen);
            }}
            className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-35 ${
              !isExtendedView && helpOpen
                ? "bg-[var(--cs-primary)] text-[var(--cs-on-primary)]"
                : "text-[var(--cs-ink-2)] hover:bg-[var(--cs-surface-high)] hover:text-[var(--cs-ink)] disabled:hover:bg-transparent disabled:hover:text-[var(--cs-ink-2)]"
            }`}
          >
            <CircleHelp className="h-3.5 w-3.5" />
          </motion.button>
        </Tooltip>
      </div>
    </aside>
  );
}

