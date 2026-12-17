import { useLayoutEffect, useRef, type ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";

const slide = { duration: 0.38, ease: [0.42, 0, 0.18, 1] } as const;

export function PillGroup({ value, label, className, children, vertical = false }: {
  value: string | boolean;
  label: string;
  className: string;
  children: ReactNode;
  vertical?: boolean;
}) {
  const group = useRef<HTMLDivElement>(null);
  const previous = useRef<HTMLButtonElement | null>(null);
  const reduced = useReducedMotion();

  useLayoutEffect(() => {
    const row = group.current!;
    const active = row.querySelector<HTMLButtonElement>('button[aria-pressed="true"]');
    const from = previous.current;
    previous.current = active;
    if (reduced || !active || !from || from === active || !row.contains(from)) return;

    // Both buttons are measured in the new row, so a moving panel or a shorter
    // form cannot contribute a second displacement to the selection.
    const pill = active.querySelector<HTMLElement>(".rq-pill");
    if (!pill?.parentElement || !active.offsetWidth) return;
    const dx = from.offsetLeft - active.offsetLeft;
    const dy = from.offsetTop - active.offsetTop;
    const scale = from.offsetWidth / active.offsetWidth;
    pill.classList.add(vertical ? "rq-pill-y" : "rq-pill-x");
    const animation = pill.parentElement.animate([
      { transform: `translate(${dx}px, ${dy}px) scaleX(${scale})` },
      { transform: "none" }
    ], { duration: slide.duration * 1000, easing: `cubic-bezier(${slide.ease})` });
    return () => animation.cancel();
  }, [value, reduced, vertical]);

  return (
    <div role="group" aria-label={label} ref={group} className={`relative isolate ${className}`}>
      {children}
    </div>
  );
}

export function MorphPill() {
  return (
    <span aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 origin-left">
      <span className="rq-pill" />
    </span>
  );
}

export function SlidingPill({ index, steps, moving, className, background }: {
  index: number;
  steps?: number;
  moving: boolean;
  className: string;
  background?: string;
}) {
  const reduced = useReducedMotion();
  return (
    <motion.span
      aria-hidden="true"
      initial={false}
      animate={{ "--rq-slide": index }}
      style={{ transform: "translateX(calc(var(--rq-slide) * 100%))" }}
      transition={moving && !reduced ? slide : { duration: 0 }}
      className={`block ${className}`}
    >
      {/* Stretch toward the available space, keeping both round ends visible. */}
      <span key={index} className={moving && !reduced ? "rq-pill rq-pill-x" : "rq-pill"}
        style={{ background, transformOrigin: steps ? `calc(var(--rq-slide) * 100% / ${steps}) center` : undefined }} />
    </motion.span>
  );
}
