import { type MotionProps } from "motion/react";
import { TRANSITIONS_IN_SECONDS } from "utils/constants";

const useAITransition = (): MotionProps => ({
  animate: { opacity: 1, y: 0 },
  exit: {
    opacity: 0,
    transition: {
      duration: TRANSITIONS_IN_SECONDS.TASKBAR_ITEM / 2,
      ease: "circIn",
    },
    y: 8,
  },
  initial: { opacity: 0, y: 8 },
  transition: {
    duration: TRANSITIONS_IN_SECONDS.TASKBAR_ITEM,
    ease: "circOut",
  },
});

export default useAITransition;
