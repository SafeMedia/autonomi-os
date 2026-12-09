import { basename } from "path";
import { useEffect, useId, useRef, useState } from "react";
import { type AntPhase, useAntActivity } from "components/system/Ant/activity";
import AntFigure from "components/system/Ant/AntFigure";
import {
  ANT_LABEL,
  ASK_ANT_LABEL,
  BUBBLE_NOTE,
  bubbleText,
  NOT_NOW_LABEL,
} from "components/system/Ant/constants";
import StyledAnt from "components/system/Ant/StyledAnt";
import useAntSubject from "components/system/Ant/useAntSubject";
import { useProcesses } from "contexts/process";
import { type Processes } from "contexts/process/types";
import { openAnt, toggleAnt } from "utils/assistant/askAnt";
import { AI_WINDOW_ID } from "utils/constants";
import { useSettings, useSettingsLoaded } from "utils/settings";


export const SLEEP_AFTER_MS = 5 * 60 * 1000;
export const WAKE_DISTANCE_PX = 96;
export const BUBBLE_STORAGE_KEY = "autonomi-os-ant-bubble";

export type AntPose = "idle" | "sleep" | "talk" | "think" | "wave";

type PoseFacts = {
  asleep: boolean;
  attended: boolean;
  phase: AntPhase;
};

export const antPose = ({ asleep, attended, phase }: PoseFacts): AntPose => {
  if (phase === "thinking") return "think";
  if (phase === "talking") return "talk";
  if (attended) return "wave";

  return asleep ? "sleep" : "idle";
};

export const isDialogOpen = (processes: Processes): boolean =>
  Object.values(processes).some(
    ({ dialogProcess, minimized }) => dialogProcess === true && !minimized
  );

const distanceTo = (
  { bottom, left, right, top }: DOMRect,
  x: number,
  y: number
): number =>
  Math.hypot(
    Math.max(left - x, 0, x - right),
    Math.max(top - y, 0, y - bottom)
  );

const bubbleDismissed = (): boolean => {
  try {
    return window.sessionStorage.getItem(BUBBLE_STORAGE_KEY) === "not-now";
  } catch {
    return false;
  }
};

const dismissBubble = (): void => {
  try {
    window.sessionStorage.setItem(BUBBLE_STORAGE_KEY, "not-now");
  } catch {
    // empty
  }
};

const Ant: FC = () => {
  const { antChip, antOn, antPlace } = useSettings();
  const loaded = useSettingsLoaded();
  const processes = useProcesses();
  const subject = useAntSubject();
  const { askedAt, doneAt, open, phase } = useAntActivity();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const bubbleId = useId();
  const [pointedAt, setPointedAt] = useState(false);
  const [focused, setFocused] = useState(false);
  const [escaped, setEscaped] = useState(false);
  const [notNow, setNotNow] = useState(bubbleDismissed);
  const [wokeAt, setWokeAt] = useState(0);
  const [sleptAt, setSleptAt] = useState(0);
  const awakeSince = Math.max(askedAt, doneAt, wokeAt);
  const asleep = sleptAt > awakeSince;
  const attended = pointedAt || focused;
  const bubbleShown = attended && !escaped && !notNow && !open;
  const wake = (): void => setWokeAt(Date.now());

  useEffect(() => {
    const timer = window.setTimeout(
      () => setSleptAt(Date.now()),
      awakeSince > 0
        ? Math.max(0, awakeSince + SLEEP_AFTER_MS - Date.now())
        : SLEEP_AFTER_MS
    );

    return () => window.clearTimeout(timer);
  }, [awakeSince]);

  useEffect(() => {
    const wakeIfNear = ({ clientX, clientY }: MouseEvent): void => {
      const button = buttonRef.current;

      if (
        button &&
        distanceTo(button.getBoundingClientRect(), clientX, clientY) <=
          WAKE_DISTANCE_PX
      ) {
        setWokeAt(Date.now());
      }
    };

    if (asleep) {
      window.addEventListener("pointermove", wakeIfNear, { passive: true });
    }

    return () => window.removeEventListener("pointermove", wakeIfNear);
  }, [asleep]);

  if (!loaded || !antOn || antPlace === "taskbar" || isDialogOpen(processes)) {
    // eslint-disable-next-line unicorn/no-null
    return null;
  }

  return (
    <StyledAnt
      $place={antPlace}
      onBlur={({ currentTarget, relatedTarget }) => {
        if (!currentTarget.contains(relatedTarget)) setFocused(false);
      }}
      onFocus={({ currentTarget, relatedTarget }) => {
        if (!currentTarget.contains(relatedTarget)) setEscaped(false);
        setFocused(true);
        wake();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && bubbleShown) {
          event.preventDefault();
          if (event.target !== buttonRef.current) buttonRef.current?.focus();
          setEscaped(true);
        }
      }}
      onMouseEnter={() => {
        setEscaped(false);
        setPointedAt(true);
        wake();
      }}
      onMouseLeave={() => setPointedAt(false)}
      data-ant
    >
      <button
        ref={buttonRef}
        aria-controls={open ? AI_WINDOW_ID : undefined}
        aria-describedby={bubbleShown ? bubbleId : undefined}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={ANT_LABEL}
        className="ant"
        data-pose={antPose({ asleep, attended, phase })}
        onClick={toggleAnt}
        type="button"
      >
        <AntFigure />
      </button>
      {bubbleShown && (
        <div className="bubble" id={bubbleId} role="tooltip">
          <p className="bubble-title">
            {bubbleText(
              antChip && subject
                ? subject.file
                  ? basename(subject.file)
                  : subject.app
                : undefined
            )}
          </p>
          <p className="bubble-note">{BUBBLE_NOTE}</p>
          <div className="bubble-buttons">
            <button className="ask" onClick={openAnt} type="button">
              {ASK_ANT_LABEL}
            </button>
            <button
              className="not-now"
              onClick={() => {
                dismissBubble();
                setNotNow(true);
                buttonRef.current?.focus();
              }}
              type="button"
            >
              {NOT_NOW_LABEL}
            </button>
          </div>
        </div>
      )}
    </StyledAnt>
  );
};

export default Ant;
