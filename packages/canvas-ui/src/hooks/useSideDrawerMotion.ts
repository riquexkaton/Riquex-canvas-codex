import { useReducedMotion, type MotionProps } from "motion/react";
import { M3_DRAWER_OPEN, M3_DRAWER_CLOSE } from "../lib/motion";

export function useSideDrawerMotion(): Pick<MotionProps, "initial" | "animate" | "exit" | "transition"> {
  const reduced = useReducedMotion();
  if (reduced) {
    return {
      initial: { opacity: 0 },
      animate: { opacity: 1 },
      exit: { opacity: 0 },
      transition: { duration: 0.12 }
    } satisfies MotionProps;
  }
  return {
    initial: { x: "104%" },
    animate: { x: "0%", transition: { ...M3_DRAWER_OPEN, damping: 31 } },
    exit: { x: "104%", transition: M3_DRAWER_CLOSE }
  } satisfies MotionProps;
}
