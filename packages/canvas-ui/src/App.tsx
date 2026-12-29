import { learnedTip, suggestTip } from "./hooks/useNekoFeedback";
import { CanvasBackground } from "./components/CanvasBackground";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { BoardViewport } from "./hooks/useBoardViewport";
import { PositionedFlow, savePositions } from "./components/PositionedFlow";
import { CanvasClock } from "./components/CanvasClock";
import {
  Background,
  BackgroundVariant,
  useReactFlow,
  type NodeTypes
} from "@xyflow/react";
import { useShallow } from "zustand/react/shallow";
import { useCanvasSocket } from "./hooks/useCanvasSocket";
import { useCanvasStore } from "./store/canvasStore";
import { ArtboardNode, type ArtboardFlowNode } from "./components/ArtboardNode";
import { CommentPinsLayer } from "./components/CommentPinsLayer";
import { CommentPopover } from "./components/CommentPopover";
import { CommentThreadPopover } from "./components/CommentThreadPopover";
import { ContextMenu } from "./components/ContextMenu";
import { DialogModal } from "./components/DialogModal";
import { LeftShellRail } from "./components/LeftShellRail";
import { TopShellDrawer } from "./components/TopShellDrawer";
import { BottomPromptBar } from "./components/BottomPromptBar";
import { RightHelpDrawer } from "./components/RightHelpDrawer";
import { SettingsDrawer } from "./components/SettingsDrawer";
import { ReferencesDrawer } from "./components/ReferencesDrawer";
import { InteractivePlayerModal } from "./components/InteractivePlayerModal";
import { NewPrototypeModal } from "./components/NewPrototypeModal";
import { confirmDeleteFrames } from "./lib/deleteFrames";
import { applyAccentToRoot } from "./lib/color";

const nodeTypes: NodeTypes = {
  artboard: ArtboardNode
};

function canSelectFrames(state: ReturnType<typeof useCanvasStore.getState>) {
  return state.mode === "move" && state.activeConversationId && !state.draggingNode &&
    !state.playingPrototypeId && !state.draftComment && !state.selectedCommentId &&
    !state.settingsOpen && !state.referencesOpen && !state.helpOpen && !state.topDrawerTab && !state.launcherOpen;
}

export default function App() {
  useCanvasSocket();
  const { screenToFlowPosition, fitView, getViewport } = useReactFlow();
  useEffect(() => {
    if (window.rqDev.enabled && !window.rqView) window.rqView = getViewport();
  }, [getViewport]);
  const [newModalOpen, setNewModalOpen] = useState(false);
  const [newModalPos, setNewModalPos] = useState<{ x: number; y: number } | null>(null);

  const {
    prototypes,
    contentHeights,
    mode,
    accentHue,
    accentIntensity,
    selectedPrototypeIds,
    activeConversationId,
    focusRequestId,
    setMode,
    setDraftComment,
    setDraggingNode,
    setContextMenu,
    setTopDrawerTab,
    setLauncherOpen,
    setHelpOpen,
    setZoom,
    requestFocusPrototype
  } = useCanvasStore(
    useShallow((s) => ({
      prototypes: s.prototypes,
      contentHeights: s.contentHeights,
      mode: s.mode,
      accentHue: s.accentHue,
      accentIntensity: s.accentIntensity,
      selectedPrototypeIds: s.selectedPrototypeIds,
      activeConversationId: s.activeConversationId,
      focusRequestId: s.focusRequestId,
      setMode: s.setMode,
      setDraftComment: s.setDraftComment,
      setDraggingNode: s.setDraggingNode,
      setContextMenu: s.setContextMenu,
      setTopDrawerTab: s.setTopDrawerTab,
      setLauncherOpen: s.setLauncherOpen,
      setHelpOpen: s.setHelpOpen,
      setZoom: s.setZoom,
      requestFocusPrototype: s.requestFocusPrototype
    }))
  );

  useEffect(() => {
    applyAccentToRoot(accentHue, accentIntensity);
    const iframes = document.querySelectorAll<HTMLIFrameElement>(
      "iframe[data-prototype-id], iframe[data-player-prototype-id]"
    );
    iframes.forEach((iframe) => {
      iframe.contentWindow?.postMessage(
        { type: "rq:set-theme", hue: accentHue, intensity: accentIntensity },
        "*"
      );
    });
  }, [accentHue, accentIntensity]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // A modal with disabled actions can temporarily leave focus on the body.
      if (e.defaultPrevented || document.querySelector("dialog:modal") || useCanvasStore.getState().dialog) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable)
      ) {
        return;
      }
      const key = e.key.toLowerCase();
      if (e.ctrlKey || e.metaKey) {
        if (key === "a" && !e.shiftKey && !e.altKey) {
          const state = useCanvasStore.getState();
          if (!canSelectFrames(state) || window.getSelection()?.toString()) return;
          const ids = state.prototypes.filter(p => p.linkedConversationId === state.activeConversationId).map(p => p.id);
          if (ids.length) {
            e.preventDefault();
            state.setSelectedPrototypeIds(ids);
          }
        }
        return;
      }
      if (key === "v") { learnedTip("move"); setMode("move"); }
      else if (key === "i") {
        const state = useCanvasStore.getState();
        if (state.playingPrototypeId) {
          setMode("interact");
        } else if (state.selectedPrototypeIds.length === 1) {
          const selected = state.prototypes.find((p) => p.id === state.selectedPrototypeIds[0]);
          if (selected && selected.interactive !== false) {
            state.setPlayingPrototypeId(selected.id);
          }
        }
      }
      else if (key === "c") { learnedTip("pick"); setMode("pick"); }
      else if (key === "n") { learnedTip("free-pin"); setMode("free-pin"); }
      else if (e.key === "/" && !document.documentElement.hasAttribute("data-rq-floating")) {
        if (!useCanvasStore.getState().playingPrototypeId) {
          e.preventDefault();
          setLauncherOpen(true);
        }
      } else if (e.key === "Escape") {
        const state = useCanvasStore.getState();
        if (state.draftComment) {
          setDraftComment(null);
          return;
        }
        if (state.selectedCommentId) {
          state.setSelectedCommentId(null);
          return;
        }
        if (state.playingPrototypeId) {
          if (state.mode === "pick") {
            setMode("interact");
          } else {
            state.setPlayingPrototypeId(null);
          }
          return;
        }
        setContextMenu(null);
        setTopDrawerTab(null);
        setLauncherOpen(false);
        setHelpOpen(false);
        useCanvasStore.getState().setSettingsOpen(false);
        useCanvasStore.getState().setReferencesOpen(false);
        setMode("move");
      } else if (e.key === "Delete" || e.key === "Backspace") {
        const state = useCanvasStore.getState();
        if (!e.repeat && canSelectFrames(state) && state.selectedPrototypeIds.length) {
          e.preventDefault();
          state.setContextMenu(null);
          confirmDeleteFrames(state.selectedPrototypeIds);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    setMode,
    setDraftComment,
    setContextMenu,
    setTopDrawerTab,
    setLauncherOpen,
    setHelpOpen
  ]);

  useEffect(() => {
    if (!focusRequestId) return;
    const timer = window.setTimeout(() => {
      void fitView({ nodes: [{ id: focusRequestId }], padding: { top: "110px", bottom: "108px", left: "84px", right: "50px" }, duration: 420 });
      requestFocusPrototype(null);
    }, 80);
    return () => clearTimeout(timer);
  }, [focusRequestId, fitView, requestFocusPrototype]);

  const visiblePrototypes = useMemo(() => {
    if (!activeConversationId) return [];
    return prototypes.filter((p) => p.linkedConversationId === activeConversationId);
  }, [prototypes, activeConversationId]);

  const lastActiveId = useCanvasStore(s => s.lastActiveId);
  const previousNodes = useRef(new Map<string, ArtboardFlowNode>());
  const nodes = useMemo(() => {
    const selectedIds = new Set(selectedPrototypeIds);
    const target = selectedPrototypeIds.length === 1 ? selectedPrototypeIds[0] : lastActiveId;
    const activeId = (visiblePrototypes.find(p => p.id === target) ?? visiblePrototypes[0])?.id;
    const isAnyGenerating = prototypes.some(p => p.generationStatus === "generating");
    return visiblePrototypes.map((proto): ArtboardFlowNode => {
      const measured = contentHeights[proto.id];
      const height = proto.interactive === false && proto.generationStatus !== "generating" && measured
        ? Math.max(320, measured) : proto.height;
      const selected = selectedIds.has(proto.id);
      const active = proto.id === activeId;
      const prev = previousNodes.current.get(proto.id);
      if (prev && prev.data.prototype === proto && prev.selected === selected &&
          prev.style?.height === height + 46 && prev.data.active === active &&
          prev.data.isAnyGenerating === isAnyGenerating) return prev;
      // React Flow hides a replaced node until it has dimensions. Carry the
      // known outer size through position updates, including every drag step.
      const size = { width: proto.width + 16, height: height + 46 };
      return {
        id: proto.id, type: "artboard", position: { x: proto.x, y: proto.y }, selected,
        data: { prototype: proto, active, isAnyGenerating },
        style: size,
        measured: size
      };
    });
  }, [visiblePrototypes, prototypes, selectedPrototypeIds, lastActiveId, contentHeights]);
  useLayoutEffect(() => {
    previousNodes.current = new Map(nodes.map(n => [n.id, n]));
  }, [nodes]);

  const arrangeFrames = async () => {
    learnedTip("arrange");
    if (nodes.length < 2) return;
    const columns = Math.ceil(Math.sqrt(nodes.length));
    const left = Math.min(...nodes.map(n => n.position.x));
    let y = Math.min(...nodes.map(n => n.position.y));
    let x = left, rowHeight = 0;
    const moves = nodes.map((node, i) => {
      if (i && i % columns === 0) {
        x = left;
        y += rowHeight + 80;
        rowHeight = 0;
      }
      const position = { x, y };
      x += Number(node.style!.width) + 80;
      rowHeight = Math.max(rowHeight, Number(node.style!.height));
      return { node, position };
    });
    await savePositions(new Map(moves.map(({ node, position }) => [node.id, position])));
    if (useCanvasStore.getState().activeConversationId === activeConversationId) {
      requestAnimationFrame(() => void fitView({
        padding: { top: "110px", bottom: "108px", left: "84px", right: "50px" },
        duration: matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 320
      }));
    }
  };

  const handlePaneClick = useCallback(
    (event: React.MouseEvent) => {
      setContextMenu(null);
      setTopDrawerTab(null);
      setLauncherOpen(false);
      setHelpOpen(false);
      useCanvasStore.getState().setSettingsOpen(false);
      useCanvasStore.getState().setReferencesOpen(false);
      if (mode !== "free-pin") return;
      const flowPos = screenToFlowPosition({ x: event.clientX, y: event.clientY });
      setDraftComment({
        anchorType: "canvas",
        prototypeId: null,
        x: Math.round(flowPos.x),
        y: Math.round(flowPos.y),
        screenX: event.clientX,
        screenY: event.clientY
      });
    },
    [
      mode,
      screenToFlowPosition,
      setDraftComment,
      setContextMenu,
      setTopDrawerTab,
      setLauncherOpen,
      setHelpOpen
    ]
  );

  const handlePaneContextMenu = useCallback(
    (event: React.MouseEvent | MouseEvent) => {
      event.preventDefault();
      const isGeneratingAny = useCanvasStore
        .getState()
        .prototypes.some((p) => p.generationStatus === "generating");
      if (isGeneratingAny) return;
      const flowPos = screenToFlowPosition({ x: event.clientX, y: event.clientY });
      setContextMenu({
        kind: "pane",
        screenX: event.clientX,
        screenY: event.clientY,
        flowX: flowPos.x,
        flowY: flowPos.y
      });
    },
    [screenToFlowPosition, setContextMenu]
  );

  const handleNodeContextMenu = useCallback(
    (event: React.MouseEvent, node: ArtboardFlowNode) => {
      event.preventDefault();
      const isGeneratingAny = useCanvasStore
        .getState()
        .prototypes.some((p) => p.generationStatus === "generating");
      if (isGeneratingAny) return;
      setContextMenu({
        kind: "node",
        prototypeId: node.id,
        screenX: event.clientX,
        screenY: event.clientY
      });
    },
    [setContextMenu]
  );

  const openNewModal = (pos: { x: number; y: number } | null = null) => {
    setNewModalPos(pos);
    setNewModalOpen(true);
  };

  const translucent = useCanvasStore(s => s.translucentUI);
  return (
    <div data-translucent={translucent} className="rq-shell relative isolate flex h-screen w-screen overflow-hidden bg-[var(--cs-shell)] py-[12px] pr-[12px]">
      {translucent && (
        <div aria-hidden="true" className="rq-shell-backdrop pointer-events-none absolute inset-0 -z-10 overflow-hidden bg-[var(--cs-canvas)]">
          {/* Match the canvas image crop across the rail and all four margins. */}
          <div className="absolute inset-y-3 right-3 left-[56px]"><CanvasBackground /></div>
          <div className="absolute inset-0 bg-[var(--rq-chrome)]" />
        </div>
      )}
      <LeftShellRail />

      <div
        className={`os-squircle relative min-w-0 flex-1 overflow-clip rounded-[28px] bg-[var(--cs-canvas)] ${
          mode === "free-pin" ? "cursor-crosshair" : ""
        }`}
      >
        <CanvasBackground />
        <TopShellDrawer />

        <BoardViewport nodes={nodes}>
          <PositionedFlow
            nodes={nodes}
            edges={[]}
            nodeTypes={nodeTypes}
            onNodeDragStart={() => {
              setContextMenu(null);
              setTopDrawerTab(null);
              setDraggingNode(true);
            }}
            onNodeDragStop={() => {
              setDraggingNode(false);
              if (visiblePrototypes.length > 2) suggestTip("arrange");
            }}
            onMove={(_event, view) => { window.rqView = view; }}
            onMoveEnd={(_evt, viewport) => { window.rqView = viewport; setZoom(viewport.zoom); }}
            onPaneClick={handlePaneClick}
            onPaneContextMenu={handlePaneContextMenu}
            onNodeContextMenu={handleNodeContextMenu}
            onSelectionContextMenu={(event, group) => {
              if (group.length) handleNodeContextMenu(event, group[0]);
            }}
            defaultViewport={window.rqView}
            fitView={!window.rqView}
            fitViewOptions={{ padding: { top: "110px", bottom: "108px", left: "84px", right: "50px" } }}
            minZoom={0.15}
            maxZoom={2.5}
            panOnScroll
            zoomOnPinch
            deleteKeyCode={null}
            proOptions={{ hideAttribution: true }}
          >
            <Background
              variant={BackgroundVariant.Dots}
              gap={22}
              size={1.1}
              color="var(--cs-outline)"
            />
            <CommentPinsLayer />
            <CanvasClock compact={nodes.length > 0} />
          </PositionedFlow>
        </BoardViewport>

        <BottomPromptBar />
        <RightHelpDrawer />
        <SettingsDrawer onNewPrototype={() => openNewModal(null)} />
        <ReferencesDrawer />
        <InteractivePlayerModal />

        <ContextMenu onArrange={arrangeFrames} onNewPrototypeAt={(pos) => openNewModal(pos)} />
        <DialogModal />
        <CommentPopover />
        <CommentThreadPopover />
        <NewPrototypeModal
          open={newModalOpen}
          initialPos={newModalPos}
          onClose={() => {
            setNewModalOpen(false);
            setNewModalPos(null);
          }}
        />
      </div>
      <div id="cs-portal-root" className="fixed left-0 top-0 z-[130] h-0 w-screen" />
    </div>
  );
}

