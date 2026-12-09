import { type AntContext } from "utils/assistant/actions";
import { AI_PROMPT_EVENT, AI_WINDOW_ID } from "utils/constants";


export const ASK_ANT_EVENT = "autonomi-ask-ant";

export const OPEN_ANT_EVENT = "autonomi-open-ant";

export const TOGGLE_ANT_EVENT = "autonomi-toggle-ant";

export const openAnt = (): void => {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(OPEN_ANT_EVENT));
  }
};

export const toggleAnt = (): void => {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(TOGGLE_ANT_EVENT));
  }
};

let askedContext: AntContext | undefined;

export const askAnt = (
  text: string,
  { context }: { context?: AntContext } = {}
): void => {
  const question = text.trim();

  if (!question || typeof window === "undefined") return;

  askedContext = context;
  window.initialAiPrompt = question;
  window.dispatchEvent(
    new Event(
      document.querySelector(`#${AI_WINDOW_ID}`)
        ? AI_PROMPT_EVENT
        : ASK_ANT_EVENT
    )
  );
};

export const takeAskedContext = (): AntContext | undefined => {
  const context = askedContext;

  askedContext = undefined;

  return context;
};
