import { useSyncExternalStore } from "react";


export type AntPhase = "idle" | "talking" | "thinking";

export type AntActivity = {
  askedAt: number;
  doneAt: number;
  open: boolean;
  phase: AntPhase;
};

const RESTING: AntActivity = Object.freeze({
  askedAt: 0,
  doneAt: 0,
  open: false,
  phase: "idle",
});

let activity = RESTING;
const listeners = new Set<() => void>();

const publish = (next: Partial<AntActivity>): void => {
  const changed = { ...activity, ...next };

  if (
    changed.askedAt === activity.askedAt &&
    changed.doneAt === activity.doneAt &&
    changed.open === activity.open &&
    changed.phase === activity.phase
  ) {
    return;
  }

  activity = changed;
  listeners.forEach((listener) => listener());
};

export const setAntPanelOpen = (open: boolean): void =>
  publish(open ? { open } : { open, phase: "idle" });

export const setAntPhase = (phase: AntPhase, now = Date.now()): void =>
  publish(
    phase === "idle" && activity.phase !== "idle"
      ? { doneAt: now, phase }
      : { phase }
  );

export const noteAntQuestion = (now = Date.now()): void =>
  publish({ askedAt: now, phase: "thinking" });

export const subscribeAntActivity = (listener: () => void): (() => void) => {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
};

export const antActivity = (): AntActivity => activity;

const restingActivity = (): AntActivity => RESTING;

export const useAntActivity = (): AntActivity =>
  useSyncExternalStore(subscribeAntActivity, antActivity, restingActivity);

export const resetAntActivity = (): void => {
  activity = RESTING;
  listeners.forEach((listener) => listener());
};
