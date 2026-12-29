import { Component, StrictMode, type ErrorInfo, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { ReactFlowProvider } from "@xyflow/react";
import { MotionConfig } from "motion/react";
import App from "./App";
import { resetCanvasStore, useCanvasStore } from "./store/canvasStore";
import { resetNeko } from "./hooks/useNekoFeedback";
import { resetBackground } from "./features/canvas/CanvasBackground";
import { M3_SPRING_SPATIAL } from "./lib/motion";
import "./index.css";

class CanvasErrorBoundary extends Component<
  { children: ReactNode },
  { error: string | null }
> {
  state = { error: null as string | null };

  static getDerivedStateFromError(err: unknown) {
    return {
      error: err instanceof Error ? `${err.message}\n${err.stack || ""}` : String(err)
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[Riquex Canvas] React error:", error, info);
  }

  render() {
    if (this.state.error) {
      return (
        <div
          role="alert"
          style={{
            padding: 24,
            maxHeight: "100%",
            overflow: "auto",
            background: "var(--cs-shell)",
            color: "var(--cs-ink)",
            fontFamily: "var(--font-mono)",
            fontSize: 12,
            whiteSpace: "pre-wrap"
          }}
        >
          <h2 style={{ color: "var(--cs-coral)", marginBottom: 8 }}>
            Riquex Canvas — Error de renderizado
          </h2>
          {this.state.error}
        </div>
      );
    }
    return this.props.children;
  }
}

const onError = (evt: ErrorEvent) => {
  console.error("[Riquex Canvas] Global error:", evt.error || evt.message);
};
window.rqMount?.();
window.addEventListener("error", onError);
const root = createRoot(document.getElementById("root")!);
function onReset(event: Event) {
  const { id, confirmed, cleanupPending } = (event as CustomEvent).detail;
  // Drop mounted editors, selection, local drafts and React Flow's viewport,
  // keeping the existing MCP connection and the host conversation intact.
  flushSync(() => root.render(null));
  delete window.rqView;
  resetBackground();
  resetNeko();
  resetCanvasStore(id);
  renderCanvas();
  if (cleanupPending) {
    useCanvasStore.getState().showToast("Quedan archivos bloqueados. Ciérralos y repite el restablecimiento.", "warn");
  } else if (confirmed) {
    useCanvasStore.getState().showToast("Riquex Canvas se ha restablecido.", "success");
  }
}
window.addEventListener("rq:reset", onReset);
window.rqMount = () => {
  window.removeEventListener("rq:reset", onReset);
  window.removeEventListener("error", onError);
  root.unmount();
};
const renderCanvas = () => root.render(
  <StrictMode>
    <CanvasErrorBoundary>
      <MotionConfig reducedMotion="user" transition={M3_SPRING_SPATIAL}>
        <ReactFlowProvider>
          <App />
        </ReactFlowProvider>
      </MotionConfig>
    </CanvasErrorBoundary>
  </StrictMode>
);
renderCanvas();
