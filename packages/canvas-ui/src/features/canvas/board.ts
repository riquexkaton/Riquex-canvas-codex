import type { Node } from "@xyflow/react";
import type { PrototypeMeta } from "@riquex/shared";

export type ArtboardNodeData = {
  prototype: PrototypeMeta;
  active: boolean;
  isAnyGenerating: boolean;
};

export type ArtboardFlowNode = Node<ArtboardNodeData, "artboard">;
