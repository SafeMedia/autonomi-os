import { useEffect, useRef } from "react";
import { getProcesses } from "contexts/process";
import { useForegroundId, useSessionActions } from "contexts/session";
import { isInstalledAppPid } from "utils/apps/registryState";


export const FRAME_FOCUS_GRACE_MS = 1000;
export const FOCUS_MOVE_MS = 100;

export type WindowInteraction = { at: number; id: string };

export type FrameFocusFacts = {
  foregroundId: string;
  id: string;
  interaction?: WindowInteraction;
  movedFrom?: WindowInteraction;
  now: number;
  tabbedAt?: number;
};

const isRecent = (
  at: number | undefined,
  now: number,
  limit = FRAME_FOCUS_GRACE_MS
): boolean => at !== undefined && now >= at && now - at <= limit;

export const frameFocusCounts = ({
  foregroundId,
  id,
  interaction,
  movedFrom,
  now,
  tabbedAt,
}: FrameFocusFacts): boolean =>
  Boolean(id) &&
  (foregroundId === id ||
    (interaction?.id === id && isRecent(interaction.at, now)) ||
    isRecent(tabbedAt, now) ||
    (movedFrom?.id === id && isRecent(movedFrom.at, now, FOCUS_MOVE_MS)));

let lastInteraction: undefined | WindowInteraction;
let lastTabAt: number | undefined;

export const noteWindowInteraction = (id: string, at = Date.now()): void => {
  lastInteraction = { at, id };
};

export const focusFrame = (frame: HTMLIFrameElement): void => {
  if (frame.ownerDocument.hasFocus()) return;

  frame.blur();
  frame.focus();
};

const useIFrameFocuser = (): void => {
  const { setForegroundId } = useSessionActions();
  const foregroundId = useForegroundId();
  const foregroundRef = useRef(foregroundId);

  useEffect(() => {
    foregroundRef.current = foregroundId;
  }, [foregroundId]);

  useEffect(() => {
    let lastOsFocus: HTMLElement | undefined;
    let lastFocusOut: undefined | WindowInteraction;
    let nextClick: ((event: MouseEvent) => void) | undefined;
    let foregroundAtClick: string | undefined;
    let windowAtClick: string | undefined;

    const windowOf = (element: EventTarget | null): string => {
      if (!(element instanceof Node)) return "";

      const [id = ""] =
        Object.entries(getProcesses()).find(([, { componentWindow }]) =>
          componentWindow?.contains(element)
        ) || [];

      return id;
    };
    const onPointerDown = ({ target }: Event): void =>
      noteWindowInteraction(windowOf(target));
    const onKeyDown = (event: Event): void => {
      if ((event as KeyboardEvent).key === "Tab") lastTabAt = Date.now();
      noteWindowInteraction(windowOf(event.target));
    };
    const onFocusIn = ({ target }: Event): void => {
      lastFocusOut = undefined;
      if (
        target instanceof HTMLElement &&
        !(target instanceof HTMLIFrameElement)
      ) {
        lastOsFocus = target;
      }
    };
    const onFocusOut = ({ target }: Event): void => {
      lastFocusOut = { at: Date.now(), id: windowOf(target) };
    };
    const noteClickStart = (event: MouseEvent): void => {
      if (event.isTrusted) {
        foregroundAtClick = foregroundRef.current;
        windowAtClick = windowOf(event.target);
      }
    };
    const stopHearingNextClick = (): void => {
      if (nextClick) {
        window.removeEventListener("click", noteClickStart, { capture: true });
        window.removeEventListener("click", nextClick);
      }
      nextClick = undefined;
    };
    const hearNextClick = (): void => {
      stopHearingNextClick();
      foregroundAtClick = undefined;
      windowAtClick = undefined;
      nextClick = (event: MouseEvent): void => {
        if (!event.isTrusted) return;

        stopHearingNextClick();
        if (
          windowAtClick === undefined ||
          foregroundRef.current !== foregroundAtClick
        ) {
          return;
        }

        setForegroundId(windowAtClick);
      };
      window.addEventListener("click", noteClickStart, {
        capture: true,
        passive: true,
      });
      window.addEventListener("click", nextClick, { passive: true });
    };
    const giveFocusBack = (frame: HTMLIFrameElement, id: string): void => {
      window.setTimeout(() => {
        if (document.activeElement !== frame) return;

        if (lastOsFocus?.isConnected && windowOf(lastOsFocus) !== id) {
          lastOsFocus.focus({ preventScroll: true });
        }
        if (document.activeElement === frame) frame.blur();
      }, 0);
    };
    const focusIframeWindow = (): void => {
      const frame = document.activeElement;

      if (!(frame instanceof HTMLIFrameElement)) return;

      const id = windowOf(frame);

      if (!id) return;

      if (
        isInstalledAppPid(id) &&
        !frameFocusCounts({
          foregroundId: foregroundRef.current,
          id,
          interaction: lastInteraction,
          movedFrom: lastFocusOut,
          now: Date.now(),
          tabbedAt: lastTabAt,
        })
      ) {
        giveFocusBack(frame, id);
        return;
      }

      setForegroundId(id);
      hearNextClick();
    };
    const listening = { capture: true, passive: true };

    document.addEventListener("pointerdown", onPointerDown, listening);
    document.addEventListener("keydown", onKeyDown, listening);
    document.addEventListener("focusin", onFocusIn, listening);
    document.addEventListener("focusout", onFocusOut, listening);
    window.addEventListener("blur", focusIframeWindow, { passive: true });

    return () => {
      document.removeEventListener("pointerdown", onPointerDown, listening);
      document.removeEventListener("keydown", onKeyDown, listening);
      document.removeEventListener("focusin", onFocusIn, listening);
      document.removeEventListener("focusout", onFocusOut, listening);
      window.removeEventListener("blur", focusIframeWindow);
      stopHearingNextClick();
    };
  }, [setForegroundId]);
};

export default useIFrameFocuser;
