import type { CanvasComment } from "../comments/comments.js";
import type { PrototypeMeta } from "../frames/metadata.js";
import type { DesignReferenceEntry } from "../references/catalog.js";
import type { CanvasSettings } from "../settings/canvas.js";

export type WsEvent =
  | {
      type: "state:sync";
      prototypes: PrototypeMeta[];
      comments: CanvasComment[];
      settings?: CanvasSettings;
      references?: DesignReferenceEntry[];
      useCuratedReferences?: boolean;
      curatingReferenceIds?: string[];
      serverConversationId: string | null;
      agentapiAvailable: boolean;
      workspaceDir: string;
    }
  | {
      type: "settings:updated";
      settings: CanvasSettings;
    }
  | {
      type: "prototype:updated";
      prototype: PrototypeMeta;
    }
  | {
      type: "prototype:reload";
      prototypeId: string;
      changedFile: string;
      timestamp: number;
    }
  | {
      type: "prototype:deleted";
      prototypeId: string;
    }
  | {
      type: "comment:created";
      comment: CanvasComment;
    }
  | {
      type: "comment:updated";
      comment: CanvasComment;
    }
  | {
      type: "comment:deleted";
      commentId: string;
    }
  | {
      type: "comments:sync";
      comments: CanvasComment[];
    }
  | {
      type: "canvas:focus";
      prototypeId: string;
    }
  | {
      type: "references:updated";
      timestamp: number;
      references?: DesignReferenceEntry[];
      useCuratedReferences?: boolean;
      curatingReferenceIds?: string[];
      updatedIds?: string[];
      deletedIds?: string[];
    }
  | {
      type: "ui:reload";
      timestamp: number;
    };
