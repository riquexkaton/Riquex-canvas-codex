import { useShallow } from "zustand/react/shallow";
import { useCanvasStore } from "../../store/canvasStore";
import { useLayoutEffect, useMemo, useRef } from "react";
import type { ArtboardFlowNode } from "./board";

export function useBoard(id: string) {
  return useCanvasStore(
    useShallow((s) => ({
      mode: s.mode,
      draggingNode: s.draggingNode,
      showPins: s.showPins,
      playerOpen: Boolean(s.playingPrototypeId),
      setContentHeight: s.setContentHeight,
      setDraftComment: s.setDraftComment,
      setDraggingNode: s.setDraggingNode,
      reloadToken: s.reloadTokens[id] ?? 0,
      contentHeight: s.contentHeights[id],
      livePositions: s.livePinPositions[id],
      setMode: s.setMode,
      setContextMenu: s.setContextMenu,
      setPlayingPrototypeId: s.setPlayingPrototypeId,
      upsertPrototype: s.upsertPrototype,
      removePrototypes: s.removePrototypes,
      showToast: s.showToast
    }))
  );
}

export function usePlayback() {
  return useCanvasStore(
    useShallow((s) => ({
      playingPrototypeId: s.playingPrototypeId,
      prototypes: s.prototypes,
      mode: s.mode,
      reloadTokens: s.reloadTokens,
      setMode: s.setMode,
      setPlayingPrototypeId: s.setPlayingPrototypeId,
      bumpReload: s.bumpReload,
      showToast: s.showToast
    }))
  );
}

export function useCanvas() {
  const { prototypes, contentHeights, selectedPrototypeIds, ...canvas } = useCanvasStore(
    useShallow((s) => ({
      prototypes: s.prototypes,
      contentHeights: s.contentHeights,
      mode: s.mode,
      accentHue: s.accentHue,
      accentIntensity: s.accentIntensity,
      selectedPrototypeIds: s.selectedPrototypeIds,
      activeConversationId: s.activeConversationId,
      focusRequestId: s.focusRequestId,
      setDraftComment: s.setDraftComment,
      setDraggingNode: s.setDraggingNode,
      setContextMenu: s.setContextMenu,
      setTopDrawerTab: s.setTopDrawerTab,
      setZoom: s.setZoom,
      requestFocusPrototype: s.requestFocusPrototype
    }))
  );

  const { activeConversationId } = canvas;
  const conversationFrames = useMemo(() => {
    if (!activeConversationId) return [];
    return prototypes.filter((p) => p.linkedConversationId === activeConversationId);
  }, [prototypes, activeConversationId]);

  const lastActiveId = useCanvasStore(s => s.lastActiveId);
  const previousNodes = useRef(new Map<string, ArtboardFlowNode>());
  const nodes = useMemo(() => {
    const selectedIds = new Set(selectedPrototypeIds);
    const target = selectedPrototypeIds.length === 1 ? selectedPrototypeIds[0] : lastActiveId;
    const activeId = (conversationFrames.find(p => p.id === target) ?? conversationFrames[0])?.id;
    const isAnyGenerating = prototypes.some(p => p.generationStatus === "generating");
    return conversationFrames.map((proto): ArtboardFlowNode => {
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
  }, [conversationFrames, prototypes, selectedPrototypeIds, lastActiveId, contentHeights]);
  useLayoutEffect(() => {
    previousNodes.current = new Map(nodes.map(n => [n.id, n]));
  }, [nodes]);

  // The clock belongs to the conversation. Virtualization can unmount every
  // board at extreme zoom without making this a new or empty canvas.
  return { ...canvas, nodes, hasFrames: conversationFrames.length > 0 };
}

export function useFrameMenu() {
  return useCanvasStore(
    useShallow((s) => ({
      contextMenu: s.contextMenu,
      prototypes: s.prototypes,
      activeConversationId: s.activeConversationId,
      pinnedReferenceIds: s.pinnedReferenceIds,
      prototypeReferenceMap: s.prototypeReferenceMap,
      setContextMenu: s.setContextMenu,
      setMode: s.setMode,
      setDraftComment: s.setDraftComment,
      setPlayingPrototypeId: s.setPlayingPrototypeId,
      upsertPrototype: s.upsertPrototype,
      selectedPrototypeIds: s.selectedPrototypeIds,
      bumpReload: s.bumpReload,
      requestFocusPrototype: s.requestFocusPrototype,
      setDialog: s.setDialog,
      showToast: s.showToast
    }))
  );
}

export function useReloadToken(id: string) {
  return useCanvasStore(s => s.reloadTokens[id] ?? 0);
}

export function useDragging() {
  return useCanvasStore(s => s.draggingNode);
}

export function needsHeight(id: string) {
  return !useCanvasStore.getState().contentHeights[id];
}
