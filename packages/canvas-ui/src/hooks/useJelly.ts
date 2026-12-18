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
    let pendingX = 0, pendingY = 0, targetX = 0, targetY = 0;
    let height = 320;
    const gain = Math.pow(intensity / 100, .72);
    function animate(now: number) {
      const dt = Math.min(.05, Math.max(.001, (now - time) / 1000));
      time = now;
      // Accumulate pointer travel per render and filter velocity over 32 ms.
      const blend = 1 - Math.exp(-dt / .032);
      const scale = 1 / (1000 * dt);
      targetX += blend * (pendingX * scale - targetX);
      targetY += blend * (pendingY * scale - targetY);
      pendingX = pendingY = 0;
      const goalX = Math.tanh(targetX * 1.8);
      const goalY = Math.tanh(targetY * 1.8);
      // Integrate in short steps so the spring stays stable at low frame rates.
      const steps = Math.ceil(dt * 180);
      for (let i = 0; i < steps; i++) {
        va -= (400 * (a - goalX) + 24 * va) * dt / steps;
        vb -= (400 * (b - goalY) + 24 * vb) * dt / steps;
        a += va * dt / steps;
        b += vb * dt / steps;
      }
      if (reduced.matches || Math.hypot(a, b, va / 20, vb / 20, goalX, goalY) < .001) {
        el!.style.removeProperty("transform");
        a = b = va = vb = targetX = targetY = frame = 0;
        return;
      }
      // The lower edge lags the title bar. Keep the deformation bounded on tall pages.
      const sx = Math.tanh(a) * gain;
      const sy = Math.tanh(b) * gain;
      const lean = Math.min(.175, 160 / height) * sx;
      const stretch = Math.min(.15, 135 / height) * sy;
      el!.style.transform = "matrix(" + (1 + stretch * .26) + ",0," +
        (-lean) + "," + (1 - stretch) + ",0,0)";
      frame = requestAnimationFrame(animate);
    }
    kick.current = (dx, dy) => {
      if (reduced.matches || (!dx && !dy)) return;
      pendingX += dx;
      pendingY += dy;
      if (!frame) {
        height = Math.max(320, el.offsetHeight);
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
