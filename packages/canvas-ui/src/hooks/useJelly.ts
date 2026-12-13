import { useLayoutEffect, useRef } from "react";
import { useCanvasStore } from "../store/canvasStore";

export function useJelly(x: number, y: number) {
  const board = useRef<HTMLDivElement>(null);
  const dragging = useCanvasStore(s => s.draggingNode);
  const intensity = useCanvasStore(s => s.jelly);
  const last = useRef({x, y});
  const kick = useRef<(dx: number, dy: number) => void>(() => {});

  useLayoutEffect(() => {
    const el = board.current;
    if (!el || !intensity) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let a = 0, b = 0, va = 0, vb = 0, frame = 0, time = 0;
    let lastMove = 0;
    const clamp = (v: number) => Math.max(-1, Math.min(1, v));
    function animate(now: number) {
      const dt = Math.min(0.032, Math.max(0, now - time) / 1000);
      time = now;
      // Integrate in short steps so the spring stays stable at low frame rates.
      const steps = Math.ceil(dt * 180);
      for (let i = 0; i < steps; i++) {
        va -= (285 * a + 10 * va) * dt / steps;
        vb -= (285 * b + 10 * vb) * dt / steps;
        a += va * dt / steps;
        b += vb * dt / steps;
      }
      if (reduced.matches || Math.hypot(a,b,va/20,vb/20) < .003) {
        el!.style.removeProperty("transform");
        frame = 0;
        return;
      }
      // The lower edge lags the title bar. Keep the deformation bounded on tall pages.
      const gain = Math.pow(intensity / 100, .72);
      const sx = Math.tanh(a) * gain;
      const sy = Math.tanh(b) * gain;
      const height = Math.max(320, el!.offsetHeight);
      const lean = Math.min(.175, 160 / height) * sx;
      const stretch = Math.min(.15, 135 / height) * sy;
      el!.style.transform = "matrix(" + (1 + stretch * .26) + ",0," +
        (-lean) + "," + (1 - stretch) + ",0,0)";
      frame = requestAnimationFrame(animate);
    }
    kick.current = (dx, dy) => {
      if (reduced.matches || (!dx && !dy)) return;
      // Keep a trailing edge during continuous movement, then let the spring settle.
      const now = performance.now();
      const dt = Math.max(12, Math.min(50, now - lastMove));
      lastMove = now;
      if (dx) {
        va *= .25;
        a = clamp(a * .55 + dx / dt * .95);
      }
      if (dy) {
        vb *= .25;
        b = clamp(b * .55 + dy / dt * .95);
      }
      if (!frame) {
        time = performance.now();
        frame = requestAnimationFrame(animate);
      }
    };
    return () => {
      cancelAnimationFrame(frame);
      el.style.removeProperty("transform");
      kick.current = () => {};
    };
  }, [intensity]);

  useLayoutEffect(() => {
    if (dragging) kick.current(x - last.current.x, y - last.current.y);
    last.current = {x,y};
  }, [dragging,x,y]);
  return board;
}
