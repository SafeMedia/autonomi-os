
export const ANT_LABEL = "Ant, your helper";

export const BUBBLE_NOTE = "I run on this device. Nothing you ask leaves it.";
export const ASK_ANT_LABEL = "Ask Ant";
export const NOT_NOW_LABEL = "Not now";

export const bubbleText = (about?: string): string =>
  about
    ? `Ask me about ${about}, this OS or Autonomi.`
    : "Ask me about this OS or Autonomi.";
