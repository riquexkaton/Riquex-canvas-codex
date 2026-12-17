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
  // Share the original spring offset with the two joins at the canvas edge.
  return {
    initial: { "--rq-drawer-x": "104%", "--rq-drawer-join": "0px" },
    animate: {
      "--rq-drawer-x": "0%",
      "--rq-drawer-join": "20px",
      transition: {
        "--rq-drawer-x": { ...M3_DRAWER_OPEN, damping: 31 },
        "--rq-drawer-join": { ...M3_DRAWER_OPEN, delay: 0.06 }
      }
    },
    exit: { "--rq-drawer-x": "104%", "--rq-drawer-join": "0px", transition: M3_DRAWER_CLOSE }
  } satisfies MotionProps;
}
