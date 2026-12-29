import { InspectorEventSchema, type CanvasComment, type InspectorCommand } from "@riquex/shared";
import { useCanvasStore, type CanvasState } from "../../store/canvasStore";

// The preview is a sandboxed srcdoc with an opaque origin. Address the exact
// window, and validate both its identity and the payload when it replies.
export function sendInspector(target: Window | null, command: InspectorCommand) {
  target?.postMessage(command, "*");
}

export function syncInspector(
  target: Window,
  prototypeId: string,
  mode: CanvasState["mode"],
  comments: CanvasComment[],
  player = false
) {
  const bridgeMode = player
    ? mode === "pick" ? "pick" : "interact"
    : mode === "move" || mode === "format" ? "interact" : mode;
  sendInspector(target, { type: "rq:set-mode", mode: bridgeMode, prototypeId });
  const selectors = comments.flatMap(({ id, dom, anchorType, prototypeId: owner }) =>
    owner === prototypeId && anchorType === "dom" && dom?.selector
      ? [{ commentId: id, selector: dom.selector }] : []
  );
  sendInspector(target, { type: "rq:track-selectors", selectors });
}

export function receiveInspector(event: MessageEvent) {
  if (!event.source || typeof event.data?.prototypeId !== "string") return;
  const id = event.data.prototypeId;
  if (!/^[a-z0-9_-]+$/i.test(id)) return;
  const canvas = document.querySelector<HTMLIFrameElement>(`iframe[data-prototype-id="${id}"]`);
  const player = document.querySelector<HTMLIFrameElement>(`iframe[data-player-prototype-id="${id}"]`);
  const frame = canvas?.contentWindow === event.source ? canvas : player;
  if (!frame || frame.contentWindow !== event.source) return;
  const result = InspectorEventSchema.safeParse(event.data);
  if (!result.success) return;
  const data = result.data;
  const store = useCanvasStore.getState();
  const isPlayer = frame === player;
  switch (data.type) {
    case "rq:element-picked":
    case "rq:artboard-clicked": {
      const rect = frame.getBoundingClientRect();
      const scale = frame.offsetWidth ? rect.width / frame.offsetWidth : 1;
      store.setDraftComment({
        ...(data.type === "rq:element-picked"
          ? { anchorType: "dom" as const, dom: data.dom }
          : { anchorType: "artboard" as const }),
        prototypeId: id,
        x: data.relX,
        y: data.relY,
        screenX: rect.left + data.relX * scale,
        screenY: rect.top + data.relY * scale
      });
      break;
    }
    case "rq:pin-positions":
      store.setLivePinPositions(id, data.positions);
      break;
    case "rq:content-height":
      if (!isPlayer) store.setContentHeight(id, data.height);
      break;
    case "rq:bridge-ready": {
      const target = frame.contentWindow;
      syncInspector(target, id, store.mode, store.comments, isPlayer);
      sendInspector(target, { type: "rq:set-theme", hue: store.accentHue, intensity: store.accentIntensity });
      if (!isPlayer) {
        const proto = store.prototypes.find(p => p.id === id);
        sendInspector(target, {
          type: "rq:set-full-height",
          enabled: proto?.interactive === false && proto.generationStatus !== "generating",
          baseViewportHeight: proto?.height ?? 780
        });
      }
      break;
    }
  }
}
