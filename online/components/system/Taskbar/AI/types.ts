/// <reference types="dom-chromium-ai" />

import { type ChatCompletionMessageParam } from "@mlc-ai/web-llm";
import { type WorkerModel } from "utils/apps/modelConfig";
import { type AntAction, type AntContext } from "utils/assistant/actions";
import { type DocRef } from "utils/assistant/retrieve";

declare global {
  interface Window {
    initialAiPrompt?: string;
  }
}

export type ChatHistory = { content: string; role: "assistant" | "user" }[];

type MessageTypes = "ai" | "user";

export type AnswerNote = "no-match" | "not-read";

export type SentToModel = {
  actions: AntAction[];
  docs: DocRef[];
  sources: string[];
  system: string;
};

export type Message = {
  actions?: AntAction[];
  context?: AntContext;
  docs?: DocRef[];
  images?: Blob[];
  note?: AnswerNote;
  sent?: SentToModel;
  sources?: string[];
  text: string;
  type: MessageTypes;
  withCanvas?: boolean;
};

export type ConvoStyles = "balanced" | "creative" | "precise";

export type ResponseError = "context" | "failed" | "missing" | "start";

export type WorkerMessage =
  | "init"
  | { cancel: number }
  | {
      id: number;
      imagePrompt: string;
      offscreenCanvas: OffscreenCanvas;
    }
  | {
      id: number;
      messages: ChatCompletionMessageParam[];
      model: WorkerModel;
      style: ConvoStyles;
    };

export type WorkerResponse =
  | {
      done: true;
      error?: ResponseError;
      id: number;
      reason?: string;
    }
  | { id: number; text: string }
  | { progress: string };
