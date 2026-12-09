import { useCallback, useEffect, useRef, useState } from "react";
import {
  type AutonomiOptions,
  type AutonomiProgress,
  type AutonomiUpload,
  deniedText,
  errorCode,
  errorText,
  type FileFailure,
  type FileUploaded,
  inOs,
  os,
  refusesFiles,
} from "apps/autotube/os";
import {
  dropPending,
  keepPending,
  newRequestId,
  type PendingUpload,
} from "apps/autotube/pendingUploads";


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
  "Another upload of AutoTube's is under way: wait for it to end.";
export const DENIED_UPLOAD_TEXT =
  "Uploads are switched off for AutoTube: switch them on in the App Store.";
export const KNOWN_TEXT =
  "This file was uploaded before, as it is now: its address is used, and nothing was paid.";
export const preparingFileText = (place: number, total: number): string =>
  `Preparing file ${place} of ${total}…`;

export type UploadWrite = { state: string };

export const isWritten = (write?: UploadWrite): boolean =>
  write?.state === "saved" || write?.state === "unchanged";

export type Uploaded = { address: string; known?: true; size: number };

export type UploadFileJob = { file: AutonomiUpload; pending?: PendingUpload };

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
  startFiles: (
    jobs: readonly UploadFileJob[],
    onUploaded: (index: number, uploaded: Uploaded) => Promise<UploadWrite>
  ) => Promise<UploadStatus[]>;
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

const failureError = ({ failure }: FileFailure): Error =>
  Object.assign(new Error(failure.message), { code: failure.code });

const filesEndOf = (endings: readonly UploadStatus[]): UploadStatus => {
  const retained = endings.find(({ state }) => state === "retained");

  if (retained) return retained;
  if (endings.length === 0) return IDLE;
  if (endings.every(({ state }) => state === "cancelled")) return endings[0];

  return endings.every(
    ({ state }) => state === "cancelled" || state === "failed"
  )
    ? (endings.find(({ state }) => state === "failed") ?? IDLE)
    : IDLE;
};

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
        const options: AutonomiOptions = {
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
        };
        const uploaded = await os()
          .autonomi.upload(file, options)
          .catch(async (error: unknown) => {
            if (!file.file || !refusesFiles(error)) throw error;

            const { file: given, ...rest } = file;

            return os().autonomi.upload(
              { ...rest, bytes: await given.arrayBuffer() },
              options
            );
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
  const startFiles = useCallback<Upload["startFiles"]>(
    async (jobs, onUploaded) => {
      const uploadFiles = inOs() ? os().autonomi.uploadFiles : undefined;

      if (controllerRef.current || !uploadFiles || jobs.length === 0) {
        return [];
      }

      const controller = new AbortController();
      const requestIds = jobs.map(() => newRequestId());
      const ended = (requestId: string): void => {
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
      jobs.forEach(({ pending }, index) => {
        if (pending) keepPending(requestIds[index], pending);
      });
      show({ cancellable: true, state: "uploading", text: PREPARING_TEXT });

      try {
        const { files } = await uploadFiles(
          jobs.map(({ file }, index) => ({
            ...file,
            requestId: requestIds[index],
          })),
          {
            onProgress: ({ file, loaded, phase, total }: AutonomiProgress) => {
              if (AGREED.has(phase)) agreedRef.current = true;
              show({
                cancellable: !agreedRef.current,
                state: "uploading",
                text:
                  phase === "preparing" && file !== undefined
                    ? preparingFileText(file + 1, jobs.length)
                    : (PHASE_TEXTS[phase] ?? UPLOADING_TEXT),
                ...(phase === "uploading" && { loaded, total }),
              });
            },
            signal: controller.signal,
          }
        );
        const endings: UploadStatus[] = [];
        const unwritten: string[] = [];

        for (const [index, requestId] of requestIds.entries()) {
          const result: FileUploaded | undefined = files[index];

          if (result && "address" in result) {
            const uploaded: Uploaded = {
              address: result.address,
              ...(result.known && { known: true }),
              size: result.size,
            };
            // eslint-disable-next-line no-await-in-loop
            const write = await (async () =>
              onUploaded(index, uploaded))().catch((): UploadWrite => ({
              state: "failed",
            }));

            if (isWritten(write)) {
              ended(requestId);
            } else {
              unwritten.push(requestId);
            }
            endings.push({ ...uploaded, state: "uploaded" });
          } else {
            const ending = endOf(
              result
                ? failureError(result)
                : new Error("The upload could not be made")
            );

            if (ending.state !== "retained") ended(requestId);
            endings.push(ending);
          }
        }

        if (unwritten.length > 0) {
          unwrittenRef.current = () => unwritten.forEach(ended);
        }
        show(filesEndOf(endings));

        return endings;
      } catch (error) {
        const ending = endOf(error);

        requestIds.forEach(ended);
        show(ending);

        return jobs.map(() => ending);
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
    startFiles,
    status,
  };
};

export default useUpload;
