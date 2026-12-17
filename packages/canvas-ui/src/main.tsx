import { Component, StrictMode, type ErrorInfo, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { ReactFlowProvider } from "@xyflow/react";
import { MotionConfig } from "motion/react";
import App from "./App";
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
window.rqMount = () => {
  window.removeEventListener("error", onError);
  root.unmount();
};
root.render(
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
