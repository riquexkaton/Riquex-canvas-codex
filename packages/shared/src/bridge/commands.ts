// The injected inspector must stay independent of React and schema libraries.
export type BridgeMode = "interact" | "pick" | "free-pin";
export interface TrackedSelector {
  commentId: string;
  selector: string;
}

export type InspectorCommand =
  | { type: "rq:set-mode"; mode: BridgeMode; prototypeId?: string }
  | { type: "rq:pick-at"; prototypeId: string; x: number; y: number }
  | { type: "rq:set-full-height"; enabled: boolean; baseViewportHeight?: number }
  | { type: "rq:set-theme"; hue?: number; intensity?: number }
  | { type: "rq:track-selectors"; selectors: TrackedSelector[] };

export function isInspectorCommand(input: unknown): input is InspectorCommand {
  if (!input || typeof input !== "object") return false;
  const msg = input as Record<string, unknown>;
  switch (msg.type) {
    case "rq:set-mode":
      return (msg.mode === "interact" || msg.mode === "pick" || msg.mode === "free-pin")
        && (msg.prototypeId === undefined || typeof msg.prototypeId === "string");
    case "rq:pick-at":
      return typeof msg.prototypeId === "string" && Number.isFinite(msg.x) && Number.isFinite(msg.y);
    case "rq:set-full-height":
      return typeof msg.enabled === "boolean" &&
        (msg.baseViewportHeight === undefined || Number.isFinite(msg.baseViewportHeight));
    case "rq:set-theme":
      return (msg.hue === undefined || Number.isFinite(msg.hue)) &&
        (msg.intensity === undefined || Number.isFinite(msg.intensity));
    case "rq:track-selectors":
      return Array.isArray(msg.selectors) && msg.selectors.every(item =>
        item && typeof item.commentId === "string" && typeof item.selector === "string");
    default:
      return false;
  }
}
