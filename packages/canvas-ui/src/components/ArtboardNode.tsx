import { useJelly } from "../hooks/useJelly";
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useBoardDetail } from "../hooks/useBoardViewport";
import { useThumbnail } from "../lib/previewQueue";
import { FormatEditor } from "./format/FormatEditor";
import { formatPreview } from "./format/preview";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { NodeResizer, useViewportStore, type Node, type NodeProps } from "@xyflow/react";
import { AppWindow, Layers, Loader2, MoreHorizontal, RotateCw, ScanEye } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import type { CanvasComment, PrototypeMeta } from "@riquex/shared";
import { useCanvasStore } from "../store/canvasStore";
import { apiFetch, usePreviewDocument } from "../lib/api";
import { LiquidIslands } from "./LiquidIslands";
import { M3_SPRING_FAST } from "../lib/motion";
import { CommentPins } from "./CommentPinsLayer";
import { MORPH_SHAPES, MORPH_VALUES } from "./CommentPinMorphLoader";
import { Tooltip } from "./Tooltip";

export type ArtboardNodeData = {
  prototype: PrototypeMeta;
  active: boolean;
  isAnyGenerating: boolean;
};

export type ArtboardFlowNode = Node<ArtboardNodeData, "artboard">;

const commentsByFrame = new WeakMap<CanvasComment[], Map<string, CanvasComment[]>>();
function commentsFor(all: CanvasComment[], id: string) {
  let groups = commentsByFrame.get(all);
  if (!groups) {
    groups = new Map();
    for (const comment of all) {
      if (!comment.prototypeId) continue;
      const list = groups.get(comment.prototypeId) ?? [];
      list.push(comment);
      groups.set(comment.prototypeId, list);
    }
    commentsByFrame.set(all, groups);
  }
  return groups.get(id) ?? [];
}

export const ArtboardNode = memo(function ArtboardNode({
  data, selected, positionAbsoluteX, positionAbsoluteY, dragging
}: NodeProps<ArtboardFlowNode>) {
  const id = data.prototype.id;
  const detail = useBoardDetail(id);
  const [editing, setEditing] = useState(false);
  const [focused, setFocused] = useState(false);
  const reviewing = useCanvasStore(s => s.reviewingIds.includes(id));
  // An unsaved format selection, focused control or review must survive a pan.
  const pinned = editing || focused || reviewing || dragging || data.prototype.generationStatus === "generating";
  if (!detail && !pinned) return null;
  return <MountedBoard x={positionAbsoluteX} y={positionAbsoluteY} data={data} selected={selected}
    detail={pinned ? "live" : detail!} reviewing={reviewing} setEditing={setEditing} setFocused={setFocused} />;
});

type BoardProps = {
  data: ArtboardNodeData;
  selected: boolean;
  detail: NonNullable<ReturnType<typeof useBoardDetail>>;
  reviewing: boolean;
  setEditing: (value: boolean) => void;
  setFocused: (value: boolean) => void;
};

function MountedBoard({ x, y, ...props }: BoardProps & { x: number; y: number }) {
  const board = useJelly(x, y);
  return <Board {...props} board={board} />;
}

const Board = memo(function Board({
  data, selected, board, detail, reviewing, setEditing, setFocused
}: BoardProps & { board: RefObject<HTMLDivElement | null> }) {
  const { prototype, active, isAnyGenerating } = data;
  const reduced = useReducedMotion();
  const playerOpen = useCanvasStore((s) => Boolean(s.playingPrototypeId));
  const comments = useCanvasStore(useShallow(s => commentsFor(s.comments, prototype.id)));
  const headerSize = useViewportStore(({ transform: [, , zoom] }) => {
    // Only re-render at a breakpoint. CSS tracks the exact zoom between them.
    const width = (prototype.width + 16) * Math.min(zoom, 1);
    if (width < 66) return "menu";
    if (width < 116) return "pair";
    if (width < 224) return "actions";
    return width < 370 ? "compact" : "normal";
  });
  const [retry, setRetry] = useState(false);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const setReviewing = (busy: boolean) => useCanvasStore.getState().setReviewing(prototype.id, busy);
  const [cancelling, setCancelling] = useState(false);
  const {
    mode,
    draggingNode,
    showPins,
    activeConversationId,
    reloadToken,
    contentHeight,
    livePositions,
    setMode,
    setContextMenu,
    setPlayingPrototypeId,
    upsertPrototype,
    removePrototypes,
    showToast
  } = useCanvasStore(
    useShallow((s) => ({
      mode: s.mode,
      draggingNode: s.draggingNode,
      showPins: s.showPins,
      activeConversationId: s.activeConversationId,
      reloadToken: s.reloadTokens[prototype.id] ?? 0,
      contentHeight: s.contentHeights[prototype.id],
      livePositions: s.livePinPositions[prototype.id],
      setMode: s.setMode,
      setContextMenu: s.setContextMenu,
      setPlayingPrototypeId: s.setPlayingPrototypeId,
      upsertPrototype: s.upsertPrototype,
      removePrototypes: s.removePrototypes,
      showToast: s.showToast
    }))
  );

  const [hovered, setHovered] = useState(false);
  const [pendingPick, setPendingPick] = useState<{ token: number; x: number; y: number } | null>(null);
  const toolsActive = mode === "format" || mode === "pick" || mode === "free-pin";
  const isStatic = prototype.interactive === false;
  // Keep real DOM anchors and any viewport outside the capture limits accurate.
  const needsDocument = detail === "live" || (detail === "image" && (
    hovered || pendingPick !== null || mode === "format" || prototype.width > 3840 || (!isStatic && prototype.height > 2160) ||
    prototype.generationStatus !== "ready" || comments.some(c => c.anchorType === "dom")
  ));
  const shot = useThumbnail(prototype, reloadToken,
    needsDocument ? undefined : detail === "near" ? 3 : 1, isStatic);
  const keepUntilShot = useRef(false);
  const live = needsDocument || (detail === "image" && (shot.failed || (keepUntilShot.current && !shot.src)))
    || (isStatic && !contentHeight && shot.failed);
  const preview = usePreviewDocument(live ? prototype.id : undefined, reloadToken, {
    freeze: true, artboard: true, priority: active || reviewing || toolsActive ? 0 : 1
  });
  useLayoutEffect(() => {
    if (!live && shot.height) useCanvasStore.getState().setContentHeight(prototype.id, shot.height);
  }, [live, prototype.id, shot.height]);
  useLayoutEffect(() => {
    keepUntilShot.current = preview?.kind === "design";
  }, [preview]);
  const srcDoc = useMemo(() => preview && preview.html + formatPreview, [preview]);
  const navigation = preview?.navigation;
  const [painted, setPainted] = useState<number>();
  const [stalled, setStalled] = useState<number>();
  const holdLoaderForReloadRef = useRef(false);
  const lastLoaderKindRef = useRef<"create" | "edit">("create");

  // A load event from about:blank, a placeholder or a previous navigation is not a paint.
  useLayoutEffect(() => {
    const frame = iframeRef.current;
    if (!frame || navigation === undefined || preview?.kind !== "design") {
      setPainted(undefined);
      setStalled(undefined);
      return;
    }
    let settle: number, raf: number;
    // A blocked asset must not hide the page indefinitely. A timeout never starts a review.
    const safety = window.setTimeout(() => setStalled(navigation), 8000);
    const onLoad = () => {
      window.clearTimeout(safety);
      // Allow the injected styles and icons to settle, then cross a browser paint boundary.
      settle = window.setTimeout(() => {
        raf = requestAnimationFrame(() => {
          raf = requestAnimationFrame(() => setPainted(navigation));
        });
      }, 150);
    };
    frame.addEventListener("load", onLoad, { once: true });
    return () => {
      frame.removeEventListener("load", onLoad);
      window.clearTimeout(safety);
      window.clearTimeout(settle);
      cancelAnimationFrame(raf);
    };
  }, [navigation, preview?.kind]);

  useEffect(() => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    const bridgeMode = mode === "move" || mode === "format" ? "interact" : mode;
    win.postMessage({ type: "rq:set-mode", mode: bridgeMode, prototypeId: prototype.id }, "*");
    const selectors = comments
      .filter((c) => c.anchorType === "dom" && c.dom?.selector)
      .map((c) => ({ commentId: c.id, selector: c.dom!.selector }));
    win.postMessage({ type: "rq:track-selectors", selectors }, "*");
  }, [mode, comments, prototype.id, navigation]);

  const patchPrototype = async (patch: Partial<PrototypeMeta>) => {
    const resized = { ...prototype, ...patch };
    upsertPrototype(resized);
    const res = await apiFetch(`api/prototypes/${prototype.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch)
    });
    if (!res.ok) {
      if (useCanvasStore.getState().prototypes.includes(resized)) upsertPrototype(prototype);
      showToast("No se pudo guardar el tamaño del frame", "error");
    }
  };

  const openMenuAt = (screenX: number, screenY: number) => {
    if (isAnyGenerating) return;
    setContextMenu({ kind: "node", prototypeId: prototype.id, screenX, screenY });
  };

  const runVisualReview = async () => {
    if (reviewing || isAnyGenerating || !previewReady) return;
    const convId = prototype.linkedConversationId ?? activeConversationId;
    if (!convId) {
      showToast("Vincula primero este frame a una conversación para revisarlo.", "warn");
      return;
    }
    setRetry(false);
    setReviewing(true);
    try {
      const res = await apiFetch(`api/prototypes/${encodeURIComponent(prototype.id)}/visual-review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId: convId, mode: "fix" })
      });
      const payload = await res.json().catch(() => ({}));
      if (res.ok && payload?.dispatched) {
        if (payload.prototype && useCanvasStore.getState().reviewingIds.includes(prototype.id)) upsertPrototype(payload.prototype);
        const domCount = Number(payload.findingsCount ?? 0);
        const shots = Number(payload.screenshotsCount ?? 1);
        const sec = ((Number(payload.durationMs ?? 0) || 0) / 1000).toFixed(1);
        showToast(
          `Revisión enviada (${domCount} alerta${domCount === 1 ? "" : "s"} DOM · ${shots} captura${shots === 1 ? "" : "s"} · ${sec}s)`,
          "success"
        );
      } else if (payload?.cancelled) {
        showToast("Revisión cancelada", "info");
      } else {
        setRetry(true);
        showToast(payload?.reason || "No se pudo iniciar la revisión. Pulsa Reintentar.", "warn");
      }
    } catch {
      setRetry(true);
      showToast("Comprueba la conexión y pulsa Reintentar.", "error");
    } finally {
      setReviewing(false);
    }
  };

  const cancelGenerationOrReview = async () => {
    if (cancelling) return;
    setCancelling(true);
    try {
      const res = await apiFetch(`api/prototypes/${encodeURIComponent(prototype.id)}/cancel`, {
        method: "POST"
      });
      const payload = await res.json().catch(() => ({}));
      if (res.ok && payload?.ok) {
        if (payload.action === "deleted") {
          removePrototypes([prototype.id]);
          if (payload.abortedBeforeDispatch) {
            showToast(`Creación cancelada antes de enviar (0 tokens)`, "info");
          } else {
            showToast(
              `Frame cancelado en el canvas · pulsa Stop en el chat si el agente sigue respondiendo`,
              "warn"
            );
          }
        } else {
          if (payload.prototype) upsertPrototype(payload.prototype as PrototypeMeta);
          if (payload.abortedBeforeDispatch || reviewing) {
            showToast(`Proceso detenido antes de enviar (0 tokens)`, "info");
          } else {
            showToast(
              `Detenido en el canvas · pulsa Stop en el chat si el agente sigue respondiendo`,
              "warn"
            );
          }
        }
      } else {
        showToast(payload?.error || "No se pudo detener el proceso.", "warn");
      }
    } catch {
      showToast("Error de red al detener.", "error");
    } finally {
      setCancelling(false);
      setReviewing(false);
    }
  };

  const isGenerating = prototype.generationStatus === "generating";
  const genLabel = prototype.generationLabel || "";
  const isReviewing = reviewing || (isGenerating && genLabel === "Revisando…");
  const isFidelityCheck = isGenerating && genLabel.startsWith("Verificando fidelidad");
  const isScanningOp = isReviewing || isFidelityCheck || (isGenerating && prototype.generationKind === "scan");
  const previewReady = preview?.kind === "design" && preview.token === reloadToken && painted === navigation;
  const showReview = isScanningOp && previewReady;

  const activeOperation = useMemo<null | {
    kind: "scan" | "edit" | "create";
    badge: string;
    detail: string;
  }>(() => {
    if (isScanningOp && !previewReady) {
      return {
        kind: prototype.generationKind === "create" ? "create" : "edit",
        badge: "Cargando…",
        detail: preview?.kind === "error" ? "No se pudo cargar la vista previa." : "Preparando la vista previa…"
      };
    }
    if (reviewing) {
      return {
        kind: "scan",
        badge: "Revisando…",
        detail: "Revisando el diseño…"
      };
    }
    if (isGenerating) {
      if (genLabel === "Corrigiendo…") return { kind: "scan", badge: genLabel, detail: "Ajustando el diseño…" };
      if (genLabel === "Revisando…") {
        return {
          kind: "scan",
          badge: "Revisando…",
          detail: "Comprobando el diseño renderizado…"
        };
      }
      if (prototype.generationKind === "scan") {
        const isFidelity = genLabel.startsWith("Verificando fidelidad");
        return {
          kind: "scan",
          badge: isFidelity ? "Fidelidad…" : genLabel || "Revisando…",
          detail: isFidelity
            ? "IA verificando fidelidad visual…"
            : "IA escaneando vista y auditando fallos…"
        };
      }
      if (prototype.generationKind === "edit") {
        const badge = genLabel || "Editando…";
        const detail =
          badge === "Editando…"
            ? "IA editando este frame…"
            : badge.startsWith("Impeccable") || badge.startsWith("Auditando")
              ? `IA ejecutando ${badge}`
              : badge;
        return {
          kind: "edit",
          badge,
          detail
        };
      }
      if (prototype.generationKind === "create") {
        if (genLabel === "Enviando…") {
          return {
            kind: "create",
            badge: "Enviando…",
            detail: "Enviando solicitud a la IA…"
          };
        }
        return {
          kind: "create",
          badge: genLabel || "Generando…",
          detail: "IA generando diseño del frame…"
        };
      }
      if (genLabel.startsWith("Verificando fidelidad")) {
        return {
          kind: "scan",
          badge: "Fidelidad…",
          detail: "IA verificando fidelidad visual…"
        };
      }
      if (genLabel === "Enviando…") {
        return {
          kind: "create",
          badge: "Enviando…",
          detail: "Enviando solicitud a la IA…"
        };
      }
      if (genLabel === "Editando…") {
        return {
          kind: "edit",
          badge: "Editando…",
          detail: "IA editando este frame…"
        };
      }
      if (genLabel.startsWith("Impeccable") || genLabel.startsWith("Auditando")) {
        return {
          kind: "edit",
          badge: genLabel,
          detail: `IA ejecutando ${genLabel}`
        };
      }
      return {
        kind: "create",
        badge: genLabel || "Generando…",
        detail: "IA generando diseño del frame…"
      };
    }
    return null;
  }, [reviewing, isGenerating, genLabel, prototype.generationKind, isScanningOp, previewReady, preview?.kind]);

  const preparing = isGenerating && !showReview;
  const isHoldingLoaderForPaint = !previewReady && holdLoaderForReloadRef.current;
  const showMorphLoader = preview?.kind !== "error" && (navigation === undefined || stalled !== navigation)
    && (preparing || isHoldingLoaderForPaint);
  const morphKind = isGenerating ? (prototype.generationKind === "create" ? "create" : "edit") : lastLoaderKindRef.current;

  useLayoutEffect(() => {
    if (preparing) {
      holdLoaderForReloadRef.current = true;
      lastLoaderKindRef.current = morphKind;
    } else if (previewReady || preview?.kind === "error") {
      holdLoaderForReloadRef.current = false;
    }
  }, [preparing, morphKind, previewReady, preview?.kind]);

  const effectiveHeight =
    isStatic && !isGenerating && !isHoldingLoaderForPaint && contentHeight
      ? Math.max(320, contentHeight)
      : prototype.height;

  useEffect(() => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage(
      {
        type: "rq:set-full-height",
        enabled: isStatic && !isGenerating,
        baseViewportHeight: prototype.height
      },
      "*"
    );
  }, [isStatic, isGenerating, prototype.height, navigation]);

  const handleIframeLoad = () => {
    const win = iframeRef.current?.contentWindow;
    if (win) {
      const bridgeMode = mode === "move" || mode === "format" ? "interact" : mode;
      win.postMessage({ type: "rq:set-mode", mode: bridgeMode, prototypeId: prototype.id }, "*");
      const selectors = comments
        .filter((c) => c.anchorType === "dom" && c.dom?.selector)
        .map((c) => ({ commentId: c.id, selector: c.dom!.selector }));
      win.postMessage({ type: "rq:track-selectors", selectors }, "*");
      win.postMessage(
        {
          type: "rq:set-full-height",
          enabled: isStatic && !isGenerating,
          baseViewportHeight: prototype.height
        },
        "*"
      );
    }
  };
  const closeFormat = useCallback(() => setMode("move"), [setMode]);
  const isMoveMode = mode === "move";
  const blockIframePointer = (mode !== "pick" && mode !== "free-pin") || draggingNode || !previewReady;

  // A quick tap can precede the document requested by pointerenter. Resolve it
  // once in the correct frame, unless the user has moved on while it loaded.
  useEffect(() => {
    if (!pendingPick) return;
    const cancel = () => setPendingPick(null);
    if (mode !== "pick" || pendingPick.token !== reloadToken || playerOpen || activeOperation ||
        preview?.kind === "error" || stalled !== undefined) {
      cancel();
      return;
    }
    const win = iframeRef.current?.contentWindow;
    const stop = useCanvasStore.subscribe(s => {
      if (s.draftComment || s.selectedCommentId) cancel();
    });
    const timeout = window.setTimeout(() => {
      cancel();
      showToast("No se pudo seleccionar el elemento. Inténtalo de nuevo.", "warn");
    }, 8000);
    document.addEventListener("pointerdown", cancel, true);
    if (previewReady && win) {
      win.postMessage({ type: "rq:pick-at", prototypeId: prototype.id, x: pendingPick.x, y: pendingPick.y }, "*");
    }
    return () => {
      stop();
      window.clearTimeout(timeout);
      document.removeEventListener("pointerdown", cancel, true);
    };
  }, [pendingPick, mode, reloadToken, playerOpen, activeOperation, preview?.kind, stalled, previewReady, prototype.id, showToast]);

  function pickThumbnail(e: React.MouseEvent<HTMLDivElement>) {
    if (e.target !== e.currentTarget || (mode !== "pick" && mode !== "free-pin") || activeOperation) return;
    e.stopPropagation();
    const box = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - box.left) * e.currentTarget.offsetWidth / box.width - e.currentTarget.clientLeft;
    const y = (e.clientY - box.top) * e.currentTarget.offsetHeight / box.height - e.currentTarget.clientTop;
    if (mode === "pick") {
      setPendingPick({ token: reloadToken, x, y });
    } else {
      useCanvasStore.getState().setDraftComment({
        anchorType: "artboard", prototypeId: prototype.id, x: Math.round(x), y: Math.round(y),
        screenX: e.clientX, screenY: e.clientY
      });
    }
  }

  return (
    <div
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        openMenuAt(e.clientX, e.clientY);
      }}
      ref={board}
      onAnimationEnd={event => {
        if (event.animationName === "rq-board-enter") event.currentTarget.closest(".react-flow__node")?.setAttribute("data-rq-entered", "");
      }}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onFocusCapture={() => setFocused(true)}
      onBlurCapture={event => {
        if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setFocused(false);
      }}
      className="rq-board relative"
      data-emphasis={Boolean(selected || activeOperation)}
      data-narrow={prototype.width <= 460}
      data-viewport={prototype.viewport}
      data-static={isStatic}
      style={{
        width: prototype.width + 16,
        height: effectiveHeight + 46
      }}
    >
      <NodeResizer
        isVisible={selected}
        minWidth={336}
        minHeight={390}
        color="var(--cs-primary)"
        lineStyle={{ borderColor: "var(--cs-outline-strong)" }}
        handleStyle={{
          width: 9,
          height: 9,
          borderRadius: 4,
          backgroundColor: "var(--cs-primary)",
          borderColor: "var(--cs-shell)"
        }}
        onResizeStart={() => useCanvasStore.getState().setDraggingNode(true)}
        onResizeEnd={(_evt, params) => {
          useCanvasStore.getState().setDraggingNode(false);
          void patchPrototype({
            x: Math.round(params.x), y: Math.round(params.y),
            viewport: "custom",
            width: Math.max(320, Math.round(params.width - 16)),
            height: isStatic ? prototype.height : Math.max(320, Math.round(params.height - 46))
          });
        }}
      />

      <div aria-hidden="true" className="rq-frame-skin rq-bezel os-squircle pointer-events-none rounded-[40px] bg-current" />

      <div className="rq-frame-header os-squircle absolute z-20 cursor-grab active:cursor-grabbing"
        data-active={active || !!activeOperation || retry} data-busy={!!activeOperation}
        data-size={headerSize}
        data-tiny={headerSize === "menu" || headerSize === "pair" || headerSize === "actions"}
        data-compact={headerSize !== "normal"}>
        <div title={prototype.title} className="flex min-w-0 items-center gap-2 px-3">
          {activeOperation && !isScanningOp ? (
            <Loader2 className="h-3.5 w-3.5 shrink-0 motion-safe:animate-spin text-[var(--cs-primary)]" />
          ) : (
            <AppWindow className="h-3.5 w-3.5 shrink-0 text-[var(--cs-primary)]" />
          )}
          <span title={prototype.title} className="rq-tab-title min-w-0 truncate text-xs font-medium tracking-[-0.01em] text-[var(--cs-ink)]">
            {prototype.title}
          </span>
          <span role="status" aria-hidden={!activeOperation} className="rq-tab-status inline-flex h-[18px] min-w-0 max-w-[160px] items-center rounded-full bg-[var(--cs-primary)] px-2.5 pt-[1.5px] text-[9.5px] font-semibold leading-none text-[var(--cs-on-primary)]">
              <span className="truncate">{activeOperation?.badge ?? "Revisando…"}</span>
          </span>
        </div>

        <div className="rq-tab-actions nodrag flex items-center gap-1 pr-2">
          <div className="rq-tab-wing" inert={!!activeOperation}>
          {isStatic ? (
            <Tooltip
              label="Frame estático"
              description="Diseño completo visible en el lienzo (solo visualización y comentarios)"
              placement="top"
            >
              <span className="grid size-6 place-items-center os-squircle rounded-[10px] bg-[var(--cs-surface-highest)] text-[10.5px] font-medium text-[var(--cs-ink-2)]">
                <Layers className="h-2.5 w-2.5 text-[var(--cs-primary)]" />
                <span className="sr-only">Estático</span>
              </span>
            </Tooltip>
          ) : (
            <Tooltip
              label="Probar prototipo"
              description="Interactúa con este frame a pantalla completa"
              placement="top"
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setPlayingPrototypeId(prototype.id);
                }}
                className="flex h-5 items-center gap-1 rounded-full bg-[var(--cs-primary)] px-2.5 text-[10.5px] font-medium text-[var(--cs-on-primary)] transition hover:brightness-105"
              >
                <svg viewBox="0 0 16 16" aria-hidden="true" fill="currentColor">
                  <motion.path initial={false} animate={{ d: playerOpen
                    ? "M3 5 Q3 3 3 3 L13 3 Q13 3 13 3 L13 13 Q13 13 13 13 L3 13 Q3 13 3 11 Z"
                    : "M4 4 Q4 1.6 6.1 2.8 L12.7 6.6 Q13.9 7.3 13.9 8 L13.9 8 Q13.9 8.7 12.7 9.4 L6.1 13.2 Q4 14.4 4 12 Z" }}
                    transition={{ duration: reduced ? 0 : .16, ease: "easeOut" }} />
                </svg>
                <span className="sr-only">Probar prototipo</span>
              </button>
            </Tooltip>
          )}
          </div>

          {activeOperation ? (
            <Tooltip
              label={isScanningOp ? "Detener revisión" : "Detener operación"}
              description={
                isScanningOp
                  ? "Detiene la revisión visual y desbloquea este frame"
                  : "Detiene y cancela la operación actual de la IA sobre este frame"
              }
              placement="top"
            >
              <button
                type="button"
                disabled={cancelling}
                onClick={(e) => {
                  e.stopPropagation();
                  void cancelGenerationOrReview();
                }}
                className="flex h-5 items-center gap-1 rounded-full bg-[var(--cs-coral)]/20 px-2.5 text-[10.5px] font-semibold text-[var(--cs-coral)] transition hover:bg-[var(--cs-coral)] hover:text-white disabled:opacity-50"
              >
                <svg viewBox="0 0 24 24" aria-hidden="true" className="rq-progress-eye">
                  <motion.path fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"
                    initial={reduced ? false : { d: "M2 12 C7 2 17 2 22 12 C17 22 7 22 2 12" }}
                    animate={{ d: "M2 12 C2 -1 22 -1 22 12 C22 25 2 25 2 12" }}
                    transition={{ duration: reduced ? 0 : .24 }} />
                  <rect x="8" y="8" width="8" height="8" rx="1.5" fill="currentColor" />
                </svg>
                <span className="sr-only">{cancelling ? "Deteniendo…" : isScanningOp ? "Detener revisión" : "Detener operación"}</span>
              </button>
            </Tooltip>
          ) : (
            <Tooltip
              label={retry ? "Reintentar revisión" : "Revisar y corregir"}
              description={`Analiza la vista actual de ${prototype.width} × ${prototype.height} px y solicita correcciones a Codex.`}
              placement="top"
            >
              <button
                type="button"
                disabled={isAnyGenerating || !previewReady}
                onClick={(e) => {
                  e.stopPropagation();
                  void runVisualReview();
                }}
                className="flex h-5 items-center gap-1 rounded-full bg-[var(--cs-surface-highest)] px-2 text-[10.5px] font-medium text-[var(--cs-ink)] transition hover:bg-[var(--cs-secondary-container)] hover:text-[var(--cs-on-secondary)] disabled:cursor-not-allowed disabled:opacity-40"
              >
                {retry ? <RotateCw /> : <ScanEye className="text-[var(--cs-primary)]" />}
                <span className="sr-only">{retry ? "Reintentar revisión" : "Revisar y corregir"}</span>
              </button>
            </Tooltip>
          )}

          <div className="rq-tab-wing" inert={!!activeOperation}>
          <Tooltip
            label={isAnyGenerating ? "Menú bloqueado durante la generación" : "Acciones del frame"}
            description={headerSize === "normal" ? undefined : prototype.title}
            placement="top"
          >
            <button
              type="button"
              disabled={isAnyGenerating}
              onClick={(e) => {
                e.stopPropagation();
                if (isAnyGenerating) return;
                const rect = e.currentTarget.getBoundingClientRect();
                openMenuAt(rect.right - 220, rect.bottom + 8);
              }}
              className="flex h-5 w-5 items-center justify-center rounded-full text-[var(--cs-ink-2)] transition-colors hover:bg-[var(--cs-shell)]/60 hover:text-[var(--cs-ink)] disabled:cursor-not-allowed disabled:opacity-35"
            >
              <span className="sr-only">Acciones del frame</span><MoreHorizontal className="h-3.5 w-3.5" />
            </button>
          </Tooltip>
          </div>
        </div>
      </div>

      <div
        className="rq-frame-shell os-squircle relative z-10 flex overflow-hidden rounded-[40px] p-[8px]"
      >
        <div
          className={`os-squircle relative z-10 flex-1 overflow-hidden rounded-[32px] border bg-[var(--cs-canvas)] transition-colors ${
            activeOperation
              ? "border-[var(--cs-primary)] ring-2 ring-[var(--cs-primary)]/35"
              : selected
                ? "border-[var(--cs-primary)]/50"
                : "border-[var(--cs-outline)]"
          } ${mode !== "pick" && mode !== "free-pin" ? "cursor-grab active:cursor-grabbing" : "nodrag nowheel nopan"}`}
          onPointerDown={e => {
            if (e.target === e.currentTarget && e.button === 0 && (mode === "pick" || mode === "free-pin")) {
              e.currentTarget.setPointerCapture(e.pointerId);
            }
          }}
          onClick={pickThumbnail}
          onDoubleClick={() => {
            if (!isStatic && isMoveMode) {
              setPlayingPrototypeId(prototype.id);
            }
          }}
        >
          {preview && preview.kind !== "loader" && <iframe
            ref={iframeRef}
            data-revealed={!showMorphLoader}
            data-prototype-id={prototype.id}
            key={navigation}
            srcDoc={srcDoc}
            onLoad={handleIframeLoad}
            title={prototype.title}
            scrolling="no"
            className={`h-full w-full border-0 bg-[var(--cs-canvas)] ${
              blockIframePointer ? "pointer-events-none select-none" : ""
            }`}
            sandbox="allow-scripts allow-forms allow-modals"
          />}

          {shot.src && !previewReady && preview?.kind !== "error" && stalled === undefined && (
            <img src={shot.src} alt="" draggable={false} onError={shot.onError}
              className="pointer-events-none absolute inset-0 h-full w-full select-none" />
          )}
          {!playerOpen && mode === "format" && !activeOperation && previewReady && iframeRef.current && (
            <FormatEditor frame={iframeRef.current} id={prototype.id} close={closeFormat} onEditing={setEditing} />
          )}
          <AnimatePresence mode="wait">
            {showReview && (
              <LiquidIslands key="review" width={prototype.width} height={effectiveHeight} />
            )}
            {showMorphLoader && (
              <motion.div
                key="morph-loader"
                initial={{ opacity: morphKind === "create" ? 1 : 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2, ease: "easeOut" }}
                className={`pointer-events-none absolute inset-0 z-20 flex items-center justify-center ${
                  morphKind === "create"
                    ? "bg-[var(--cs-canvas)]"
                    : "bg-[var(--cs-canvas)]/50 backdrop-blur-[2.5px]"
                }`}
              >
                <motion.svg
                  animate={{ rotate: 360 }}
                  transition={{ duration: 4.5, repeat: Infinity, ease: "linear" }}
                  viewBox="0 0 100 100"
                  className={
                    morphKind === "create" && prototype.viewport !== "mobile"
                      ? "h-28 w-28 overflow-visible"
                      : "h-24 w-24 overflow-visible"
                  }
                  aria-hidden="true"
                >
                  <path fill="var(--cs-primary)" d={MORPH_SHAPES[0]}>
                    <animate
                      attributeName="d"
                      dur="4.5s"
                      repeatCount="indefinite"
                      calcMode="spline"
                      keyTimes="0;0.2;0.4;0.6;0.8;1"
                      keySplines="0.45 0 0.2 1;0.45 0 0.2 1;0.45 0 0.2 1;0.45 0 0.2 1;0.45 0 0.2 1"
                      values={MORPH_VALUES}
                    />
                  </path>
                </motion.svg>
              </motion.div>
            )}
          </AnimatePresence>

          <AnimatePresence>
            {activeOperation && (
              <motion.div
                initial={{ opacity: 0, y: -8, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6, scale: 0.96 }}
                transition={M3_SPRING_FAST}
                className="pointer-events-none absolute left-1/2 top-4 z-30 flex max-w-[calc(100%-32px)] -translate-x-1/2 items-center gap-2 rounded-full bg-[var(--cs-surface-high)] px-3.5 py-1.5 text-[11px] font-medium text-[var(--cs-ink)]"
              >
                {activeOperation.kind === "scan" ? (
                  <ScanEye className="h-3.5 w-3.5 shrink-0 animate-pulse text-[var(--cs-primary)]" />
                ) : (
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[var(--cs-primary)]" />
                )}
                <span className="truncate">{activeOperation.detail}</span>
              </motion.div>
            )}
          </AnimatePresence>

          {showPins && comments.length > 0 && (
            <div className="pointer-events-none absolute inset-0 overflow-hidden">
              <CommentPins comments={comments} positions={livePositions}
                bounds={{ width: prototype.width, height: effectiveHeight }} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
});
