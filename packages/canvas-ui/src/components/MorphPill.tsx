import { motion, useReducedMotion } from "motion/react";

export function MorphPill({ id, vertical = false, secondary = false }: {
  id: string;
  vertical?: boolean;
  secondary?: boolean;
}) {
  const reduced = useReducedMotion();
  return (
    <motion.span
      aria-hidden="true"
      layoutId={id}
      transition={{ duration: reduced ? 0 : 0.38, ease: [0.42, 0, 0.18, 1] }}
      className="pointer-events-none absolute inset-0 -z-10"
      style={{ borderRadius: "inherit" }}
    >
      <span
        className={vertical ? "rq-pill rq-pill-y" : "rq-pill rq-pill-x"}
        style={{ borderRadius: "inherit", background: secondary ? "var(--cs-secondary-container)" : undefined }}
      />
    </motion.span>
  );
}
