import { learnedTip, suggestTip } from "./hooks/useNekoFeedback";
import { CanvasBackground } from "./components/CanvasBackground";
import { useCallback, useEffect, useMemo, useState } from "react";
import { CanvasClock } from "./components/CanvasClock";
import {
  Background,
  BackgroundVariant,
  ReactFlow,
  useReactFlow,
  type NodeTypes,
  type OnNodesChange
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
import { apiFetch } from "./lib/api";
import { applyAccentToRoot } from "./lib/color";

const nodeTypes: NodeTypes = {
  artboard: ArtboardNode
};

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
    setSelectedPrototypeIds,
    setDraggingNode,
    setContextMenu,
    setTopDrawerTab,
    setLauncherOpen,
    setHelpOpen,
    setZoom,
    upsertPrototype,
    removePrototype,
    requestFocusPrototype,
    showToast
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
      setSelectedPrototypeIds: s.setSelectedPrototypeIds,
      setDraggingNode: s.setDraggingNode,
      setContextMenu: s.setContextMenu,
      setTopDrawerTab: s.setTopDrawerTab,
      setLauncherOpen: s.setLauncherOpen,
      setHelpOpen: s.setHelpOpen,
      setZoom: s.setZoom,
      upsertPrototype: s.upsertPrototype,
      removePrototype: s.removePrototype,
      requestFocusPrototype: s.requestFocusPrototype,
      showToast: s.showToast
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
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)
      ) {
        return;
      }
      const key = e.key.toLowerCase();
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
        if (state.dialog) return;
        if (state.selectedPrototypeIds.length === 1 && state.mode === "move") {
          const proto = state.prototypes.find((p) => p.id === state.selectedPrototypeIds[0]);
          if (proto) {
            state.setDialog({
              kind: "confirm",
              title: "Eliminar frame",
              message: `¿Seguro que quieres eliminar "${proto.title}" y sus archivos?`,
              confirmLabel: "Eliminar",
              danger: true,
              onConfirm: () => {
                void apiFetch(`api/prototypes/${proto.id}`, { method: "DELETE" }).then((res) => {
                  if (res.ok) {
                    removePrototype(proto.id);
                    showToast(`Frame "${proto.title}" eliminado`, "info");
                  }
                });
              }
            });
          }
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
    setHelpOpen,
    removePrototype,
    showToast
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

  const nodes: ArtboardFlowNode[] = useMemo(
    () =>
      visiblePrototypes.map((proto) => {
        const measured = contentHeights[proto.id];
        const effectiveHeight =
          proto.interactive === false && proto.generationStatus !== "generating" && measured
            ? Math.max(320, measured)
            : proto.height;
        return {
          id: proto.id,
          type: "artboard",
          position: { x: proto.x, y: proto.y },
          selected: selectedPrototypeIds.includes(proto.id),
          data: { prototype: proto },
          style: { width: proto.width + 16, height: effectiveHeight + 46 }
        };
      }),
    [visiblePrototypes, selectedPrototypeIds, contentHeights]
  );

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
    const results = await Promise.allSettled(moves.map(async ({ node, position }) => {
      if (node.position.x === position.x && node.position.y === position.y) return;
      const response = await apiFetch(`api/prototypes/${encodeURIComponent(node.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(position)
      });
      if (!response.ok) throw Error("PATCH");
      const current = useCanvasStore.getState().prototypes.find(p => p.id === node.id);
      if (current) upsertPrototype({ ...current, ...position });
    }));
    if (results.some(r => r.status === "rejected")) showToast("No se pudieron ordenar todos los frames", "error");
    if (useCanvasStore.getState().activeConversationId === activeConversationId) {
      requestAnimationFrame(() => void fitView({
        padding: { top: "110px", bottom: "108px", left: "84px", right: "50px" },
        duration: matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 320
      }));
    }
  };

  const handleNodesChange: OnNodesChange<ArtboardFlowNode> = useCallback(
    (changes) => {
      const selectChanges = changes.getByType("select");
      if (selectChanges.length > 0) {
        const nextSet = new Set(useCanvasStore.getState().selectedPrototypeIds);
        for (const sc of selectChanges) {
          if (sc.selected) nextSet.add(sc.id);
          else nextSet.delete(sc.id);
        }
        setSelectedPrototypeIds(Array.from(nextSet));
      }

      for (const change of changes.getByType("position")) {
        if (change.position) {
          const current = useCanvasStore
            .getState()
            .prototypes.find((p) => p.id === change.id);
          if (!current) continue;
          const next = {
            ...current,
            x: Math.round(change.position.x),
            y: Math.round(change.position.y)
          };
          upsertPrototype(next);

          if (!change.dragging) {
            void apiFetch(`api/prototypes/${change.id}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ x: next.x, y: next.y })
            });
          }
        }
      }
    },
    [upsertPrototype, setSelectedPrototypeIds]
  );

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
      setSelectedPrototypeIds([node.id]);
      setContextMenu({
        kind: "node",
        prototypeId: node.id,
        screenX: event.clientX,
        screenY: event.clientY
      });
    },
    [setContextMenu, setSelectedPrototypeIds]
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

        <ReactFlow<ArtboardFlowNode>
          nodes={nodes}
          edges={[]}
          nodeTypes={nodeTypes}
          onNodesChange={handleNodesChange}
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
          <CanvasClock />
        </ReactFlow>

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

