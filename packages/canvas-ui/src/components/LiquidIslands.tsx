import { memo, useEffect, useId, useRef } from "react";
import { motion, useReducedMotion } from "motion/react";

// Centers, base radii and drop counts from the 800 × 480 preview.
const islands = [
  [85, 89, 29, 3], [266, 119, 22, 2], [541, 95, 34, 5], [719, 170, 19, 2],
  [157, 246, 33, 4], [395, 220, 26, 3], [607, 298, 22, 2],
  [68, 397, 17, 2], [309, 380, 34, 5], [481, 401, 17, 2], [715, 392, 24, 3]
] as const;

export const LiquidIslands = memo(function LiquidIslands({ width, height }: { width: number; height: number }) {
  const filter = useId();
  const svg = useRef<SVGSVGElement>(null);
  const reduced = useReducedMotion();
  const portrait = height > width;
  const scale = Math.min(Math.max(width, height) / 800, Math.min(width, height) / 480);

  useEffect(() => {
    if (reduced || !svg.current) return;
    const groups = Array.from(svg.current.querySelectorAll("g"), group => group.querySelectorAll("circle"));
    const start = performance.now();
    let frame: number;
    const animate = (now: number) => {
      const seconds = (now - start) / 1000;
      islands.forEach(([, , radius, count], i) => {
        const phase = i * 2.399 + seconds * Math.PI / 3 * (1 + (i % 3) * .23);
        const progress = Math.max(0, Math.min(1, (seconds - (i * 7 % 11) * .024) / .42));
        const size = radius * progress * progress * (3 - 2 * progress);
        groups[i].forEach((drop, j) => {
          const angle = phase * .74 + j * 2 * Math.PI / count;
          const split = j === 0 ? .96 * (.5 + .5 * Math.cos(phase * 2)) ** 3 : 0;
          const distance = size * (.95 + .36 * Math.sin(phase * 2 + j * 1.8) + split);
          drop.setAttribute("cx", String(24 * Math.sin(phase) + distance * Math.cos(angle)));
          drop.setAttribute("cy", String(18 * Math.cos(phase * 1.3) + distance * Math.sin(angle)));
          drop.setAttribute("r", String(size * (.94 + .16 * Math.cos(phase * 2 + j))));
        });
      });
      frame = requestAnimationFrame(animate);
    };
    frame = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frame);
  }, [reduced]);

  if (reduced) return null;
  return (
    <motion.svg
      ref={svg}
      aria-hidden="true"
      className="rq-liquid-islands pointer-events-none absolute inset-0 z-20 h-full w-full bg-[var(--cs-canvas)]/60"
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: .2, ease: "easeOut" }}
    >
      <defs>
        <filter id={filter} colorInterpolationFilters="sRGB">
          <feGaussianBlur stdDeviation="8" />
          <feColorMatrix values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 26 -11" />
        </filter>
      </defs>
      {islands.map(([x, y, , count], i) => (
        <g
          key={i}
          transform={`translate(${width * (portrait ? y / 480 : x / 800)} ${height * (portrait ? x / 800 : y / 480)}) scale(${scale})`}
          fill="var(--cs-primary)"
          filter={`url(#${filter})`}
        >
          {Array.from({ length: count }, (_, j) => <circle key={j} />)}
        </g>
      ))}
    </motion.svg>
  );
});
