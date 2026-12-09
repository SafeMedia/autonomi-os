import {
  OTHER_BROWSER_TEXT,
  otherBrowserMayHelp,
  shortfallText,
  webLlmShortfall,
} from "utils/apps/modelGpu";


export const MAX_REASON_LENGTH = 160;

const HIDDEN = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu;

export const failureReason = (
  error: unknown,
  userAgent = typeof navigator === "undefined" ? "" : navigator.userAgent
): string => {
  const { message, name } =
    typeof error === "object" && error !== null
      ? (error as { message?: unknown; name?: unknown })
      : { message: error, name: undefined };
  const shortfall =
    typeof message === "string" ? webLlmShortfall(message) : undefined;

  if (shortfall) {
    return `this browser's graphics ${shortfallText(shortfall)}${
      otherBrowserMayHelp(userAgent)
        ? `; ${OTHER_BROWSER_TEXT.replace(/\.$/, "")}`
        : ""
    }`;
  }

  let text = (typeof message === "string" ? message : "")
    .replace(HIDDEN, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[\s.]+$/, "");

  if (
    typeof name === "string" &&
    name !== "" &&
    name !== "Error" &&
    !text.startsWith(name)
  ) {
    text = text ? `${name}: ${text}` : name;
  }

  if (!text) return "unknown error";

  return text.length > MAX_REASON_LENGTH
    ? `${text.slice(0, MAX_REASON_LENGTH - 1).trimEnd()}…`
    : text;
};
