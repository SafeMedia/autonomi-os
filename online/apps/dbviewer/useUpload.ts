import { useCallback, useEffect, useRef, useState } from "react";
import {
  type AutonomiProgress,
  type AutonomiUpload,
  deniedText,
  errorCode,
  errorText,
  inOs,
  os,
} from "apps/dbviewer/os";
import {
  dropPending,
  keepPending,
  newRequestId,
  type PendingUpload,
} from "apps/dbviewer/pendingUploads";


export const CONNECTING_WALLET_TEXT = "Connect your wallet in its window…";
export const PREPARING_TEXT = "Preparing the upload…";
export const QUOTING_TEXT = "Getting the price for the upload…";
export const CONFIRM_IN_OS_TEXT =
  "The OS is asking you to confirm the price, in its own window.";
export const PAYING_TEXT = "Approve the payment in your wallet…";
export const UPLOADING_TEXT = "Uploading…";
export const VERIFYING_TEXT = "Verifying the upload…";
export const CANCELLED_TEXT = "Upload cancelled. Nothing was paid.";
export const BUSY_UPLOAD_TEXT =
  "Another upload of DBViewer's is under way: wait for it to end.";
export const DENIED_UPLOAD_TEXT =
  "Uploads are switched off for DBViewer: switch them on in the App Store.";
export const KNOWN_TEXT =
  "This file was uploaded before, as it is now: its address is used, and nothing was paid.";

export type UploadWrite = { state: string };

export const isWritten = (write?: UploadWrite): boolean =>
  write?.state === "saved" || write?.state === "unchanged";

export type UploadStatus =
  | { address: string; known?: true; size: number; state: "uploaded" }
  | {
      cancellable: boolean;
      loaded?: number;
      state: "uploading";
      text: string;
      total?: number;
    }
  | { state: "cancelled"; text: string }
  | { state: "failed"; text: string }
  | { state: "idle" }
  | { state: "retained"; text: string };

export type Upload = {
  busy: boolean;
  cancel: () => void;
  entryWritten: () => void;
  reset: () => void;
  retained: boolean;
  start: (
    file: AutonomiUpload,
    onUploaded: (uploaded: {
      address: string;
      known?: true;
      size: number;
    }) => Promise<UploadWrite>,
    pending?: PendingUpload
  ) => Promise<UploadStatus>;
  status: UploadStatus;
};

const PHASE_TEXTS: Readonly<Record<string, string>> = {
  awaitingConfirmation: CONFIRM_IN_OS_TEXT,
  "connecting-wallet": CONNECTING_WALLET_TEXT,
  paying: PAYING_TEXT,
  preparing: PREPARING_TEXT,
  quoting: QUOTING_TEXT,
  uploading: UPLOADING_TEXT,
  verifying: VERIFYING_TEXT,
};

const AGREED = new Set(["paying", "uploading", "verifying"]);

const IDLE: UploadStatus = { state: "idle" };

const endOf = (error: unknown): UploadStatus => {
  switch (errorCode(error)) {
    case "cancelled":
      return { state: "cancelled", text: CANCELLED_TEXT };
    case "retained":
      return {
        state: "retained",
        text: errorText(error)
          ? `${errorText(error)}.`
          : "It was paid for: Resume it in the Uploads window.",
      };
    case "busy":
      return { state: "failed", text: BUSY_UPLOAD_TEXT };
    case "denied":
      return { state: "failed", text: deniedText(error, DENIED_UPLOAD_TEXT) };
    default:
      return {
        state: "failed",
        text: errorText(error)
          ? `${errorText(error)}.`
          : "The upload could not be made.",
      };
  }
};

const useUpload = (): Upload => {
  const [status, setStatus] = useState<UploadStatus>(IDLE);
  const controllerRef = useRef<AbortController>(undefined);
  const agreedRef = useRef(false);
  const mountedRef = useRef(false);
  const unwrittenRef = useRef<() => void>(undefined);

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
      if (!agreedRef.current) controllerRef.current?.abort();
    };
  }, []);

  const show = useCallback((next: UploadStatus): void => {
    if (mountedRef.current) setStatus(next);
  }, []);

  const start = useCallback<Upload["start"]>(
    async (file, onUploaded, pending) => {
      if (controllerRef.current) return IDLE;

      const controller = new AbortController();
      const requestId = newRequestId();
      const ended = (): void => {
        dropPending(requestId);
        if (!inOs()) return;
        os()
          .autonomi.ack(requestId)
          .catch(() => {
            // empty
          });
      };

      controllerRef.current = controller;
      agreedRef.current = false;
      unwrittenRef.current = undefined;
      if (pending) keepPending(requestId, pending);
      show({ cancellable: true, state: "uploading", text: PREPARING_TEXT });

      try {
        const uploaded = await os().autonomi.upload(file, {
          onProgress: ({ loaded, phase, total }: AutonomiProgress) => {
            if (AGREED.has(phase)) agreedRef.current = true;
            show({
              cancellable: !agreedRef.current,
              state: "uploading",
              text: PHASE_TEXTS[phase] ?? UPLOADING_TEXT,
              ...(phase === "uploading" && { loaded, total }),
            });
          },
          requestId,
          signal: controller.signal,
        });

        const writing = (async () => onUploaded(uploaded))();
        const ending: UploadStatus = { ...uploaded, state: "uploaded" };

        show(ending);

        const write = await writing.catch((): UploadWrite => ({
          state: "failed",
        }));

        if (isWritten(write)) {
          ended();
        } else {
          unwrittenRef.current = ended;
        }

        return ending;
      } catch (error) {
        const ending = endOf(error);

        if (errorCode(error) !== "retained") ended();
        show(ending);

        return ending;
      } finally {
        controllerRef.current = undefined;
      }
    },
    [show]
  );
  const cancel = useCallback((): void => controllerRef.current?.abort(), []);
  const entryWritten = useCallback((): void => {
    unwrittenRef.current?.();
    unwrittenRef.current = undefined;
  }, []);
  const reset = useCallback((): void => {
    if (!controllerRef.current) setStatus(IDLE);
  }, []);

  return {
    busy: status.state === "uploading",
    cancel,
    entryWritten,
    reset,
    retained: status.state === "retained",
    start,
    status,
  };
};

export default useUpload;
