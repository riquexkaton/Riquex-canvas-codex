import { useCanvas } from "./features/canvas/selectors";
import { hasGenerationInProgress, isActiveConversation } from "./features/canvas/selection";
import { sendInspector } from "./features/comments/inspector";
import { learnedTip, suggestTip } from "./hooks/useNekoFeedback";
import { CanvasBackground } from "./features/canvas/CanvasBackground";
import { useCallback, useEffect, useState } from "react";
import { BoardViewport } from "./features/canvas/useBoardViewport";
import { PositionedFlow } from "./features/canvas/PositionedFlow";
import { savePositions } from "./features/canvas/positions";
import { CanvasClock } from "./features/canvas/CanvasClock";
import {
  Background,
  BackgroundVariant,
  useReactFlow,
  type NodeTypes
} from "@xyflow/react";
import { useCanvasSync } from "./features/sync/useCanvasSync";
import { dismissPanels, useCanvasKeyboard } from "./features/canvas/keyboard";
import { useTranslucency } from "./features/shell/selectors";
import type { ArtboardFlowNode } from "./features/canvas/board";
import { ArtboardNode } from "./features/canvas/ArtboardNode";
import { CommentPinsLayer } from "./features/comments/CommentPinsLayer";
import { CommentPopover } from "./features/comments/CommentPopover";
import { CommentThreadPopover } from "./features/comments/CommentThreadPopover";
import { ContextMenu } from "./components/ContextMenu";
import { DialogModal } from "./components/DialogModal";
import { LeftShellRail } from "./components/LeftShellRail";
import { TopShellDrawer } from "./components/TopShellDrawer";
import { BottomPromptBar } from "./features/prompt/BottomPromptBar";
import { RightHelpDrawer } from "./components/RightHelpDrawer";
import { SettingsDrawer } from "./components/SettingsDrawer";
import { ReferencesDrawer } from "./features/references/ReferencesDrawer";
import { InteractivePlayerModal } from "./features/canvas/InteractivePlayerModal";
import { NewPrototypeModal } from "./features/prompt/NewPrototypeModal";
import { applyAccentToRoot } from "./lib/color";

const nodeTypes: NodeTypes = {
  artboard: ArtboardNode
};

export default function App() {
  useCanvasSync();
  const { screenToFlowPosition, fitView, getViewport } = useReactFlow();
  useEffect(() => {
    if (window.rqDev.enabled && !window.rqView) window.rqView = getViewport();
  }, [getViewport]);
  const [newModalOpen, setNewModalOpen] = useState(false);
  const [newModalPos, setNewModalPos] = useState<{ x: number; y: number } | null>(null);

  const {
    nodes,
    hasFrames,
    mode,
    accentHue,
    accentIntensity,
    activeConversationId,
    focusRequestId,
    setDraftComment,
    setDraggingNode,
    setContextMenu,
    setTopDrawerTab,
    setZoom,
    requestFocusPrototype
  } = useCanvas();

  useEffect(() => {
    applyAccentToRoot(accentHue, accentIntensity);
    const iframes = document.querySelectorAll<HTMLIFrameElement>(
      "iframe[data-prototype-id], iframe[data-player-prototype-id]"
    );
    iframes.forEach((iframe) => {
      sendInspector(iframe.contentWindow, { type: "rq:set-theme", hue: accentHue, intensity: accentIntensity });
    });
  }, [accentHue, accentIntensity]);

  useCanvasKeyboard();

  useEffect(() => {
    if (!focusRequestId) return;
    const timer = window.setTimeout(() => {
      void fitView({ nodes: [{ id: focusRequestId }], padding: { top: "110px", bottom: "108px", left: "84px", right: "50px" }, duration: 420 });
      requestFocusPrototype(null);
    }, 80);
    return () => clearTimeout(timer);
  }, [focusRequestId, fitView, requestFocusPrototype]);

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
    if (isActiveConversation(activeConversationId)) {
      requestAnimationFrame(() => void fitView({
        padding: { top: "110px", bottom: "108px", left: "84px", right: "50px" },
        duration: matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 320
      }));
    }
  };

  const handlePaneClick = useCallback(
    (event: React.MouseEvent) => {
      dismissPanels();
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
    [mode, screenToFlowPosition, setDraftComment]
  );

  const handlePaneContextMenu = useCallback(
    (event: React.MouseEvent | MouseEvent) => {
      event.preventDefault();
      if (hasGenerationInProgress()) return;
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
      if (hasGenerationInProgress()) return;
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

  const translucent = useTranslucency();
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
              if (nodes.length > 2) suggestTip("arrange");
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
            <CanvasClock compact={hasFrames} />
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

