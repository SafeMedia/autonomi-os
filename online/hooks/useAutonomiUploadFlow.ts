import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useLargeUploadQuestion } from "components/system/Dialogs/AutonomiPrice/useAutonomiPriceDialog";
import { useProcessesActions } from "contexts/process";
import {
  connectFailureText,
  resumeTracked,
  type TrackedCallbacks,
  type TrackedOutcome,
  type TrackedUpload,
  type UploadCost,
  type UploadFileDetails,
  uploadTracked,
} from "utils/apps/autonomiUpload";
import { warnsOfLargeUpload } from "utils/apps/largeUploads";
import { type UploadedFile, uploadedFileOf } from "utils/apps/uploadedFile";
import {
  cancelUpload as cancelTrackedUpload,
  discardUpload as discardTrackedUpload,
  paidOnRow,
  serverUploadsSnapshot,
  setUploadOwner,
  subscribeUploads,
  type UploadItem,
  uploadsSnapshot,
} from "utils/apps/uploads";
import { AUTONOMI_OFF_TEXT, autonomiAllowed } from "utils/connections";
import { connectWallet, getCurrentUser } from "utils/wallet";


export {
  CONNECT_WALLET_TEXT,
  connectFailureText,
} from "utils/apps/autonomiUpload";
export const CONNECTING_WALLET_TEXT = "Connect your wallet in its window…";
export const LARGE_UPLOAD_QUESTION_TEXT =
  "The OS is asking whether to go ahead with this large upload, in its own window.";
export const CANCELLED_TEXT = "Upload cancelled. Nothing was paid.";
export const STOPPED_PAID_TEXT =
  "Upload stopped after the payment went out. Resume finishes it with that payment.";
export const RESUME_PAID_TEXT =
  "The payment went out: Resume tries again with it.";
export const DISCARDED_TEXT =
  "The paid upload was dropped; its payment is not refunded.";
export const NOT_RECORDED_TEXT =
  "It could not be added to Autonomi uploads.md: keep the address.";
export const PRIVATE_NOT_RECORDED_TEXT =
  "It could not be added to Autonomi uploads.md.";
export const COPY_REFUSED_TEXT =
  "Copying was refused: select the address and copy it.";

export type UploadFlowStatus =
  | { cancellable: boolean; state: "uploading"; text: string }
  | ({ copied: boolean; note?: string; state: "uploaded" } & UploadedFile)
  | { cost: UploadCost; state: "awaitingConfirmation" }
  | { state: "cancelled"; text: string }
  | { state: "connectingWallet"; text: string }
  | { state: "failed"; text: string }
  | { state: "idle" }
  | { state: "retained"; text: string };

export type UploadFlowState = UploadFlowStatus["state"];

export type UploadFlowOptions = {
  onUploaded?: (uploaded: UploadedFile) => void;
};

export type AutonomiUploadFlow = {
  busy: boolean;
  cancel: () => void;
  copyAddress: () => Promise<void>;
  decline: () => void;
  discard: () => void;
  held: boolean;
  openInBrowser: () => void;
  pay: () => void;
  progress?: UploadItem["progress"];
  reset: () => void;
  resume: () => Promise<void>;
  start: (
    input: Blob,
    file: UploadFileDetails & { path?: string },
    source: string,
    options?: UploadFlowOptions
  ) => Promise<void>;
  status: UploadFlowStatus;
};

const IDLE: UploadFlowStatus = { state: "idle" };
const NO_OPTIONS: UploadFlowOptions = {};

const notRecordedText = (uploaded: UploadedFile): string =>
  uploaded.dataMap === undefined
    ? NOT_RECORDED_TEXT
    : PRIVATE_NOT_RECORDED_TEXT;

const useAutonomiUploadFlow = (): AutonomiUploadFlow => {
  const { open } = useProcessesActions();
  const askLargeUpload = useLargeUploadQuestion();
  const [status, setStatus] = useState<UploadFlowStatus>(IDLE);
  const [busy, setBusy] = useState(false);
  const [held, setHeld] = useState(false);
  const [runningId, setRunningId] = useState<string>();
  const { current } = useSyncExternalStore(
    subscribeUploads,
    uploadsSnapshot,
    serverUploadsSnapshot
  );
  const progress = runningId
    ? current.find((item) => item.id === runningId)?.progress
    : undefined;
  const mountedRef = useRef(false);
  const busyRef = useRef(false);
  const uploadIdRef = useRef<string>(undefined);
  const answerRef = useRef<(pay: boolean) => void>(undefined);
  const agreedRef = useRef(false);
  const heldIdRef = useRef<string>(undefined);
  const resumeRef = useRef<() => void>(undefined);
  const questionRef = useRef<AbortController>(undefined);

  const show = useCallback((next: UploadFlowStatus): void => {
    if (mountedRef.current) setStatus(next);
  }, []);
  const working = useCallback((now: boolean, id?: string): void => {
    busyRef.current = now;

    if (mountedRef.current) {
      setBusy(now);
      setRunningId(id);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
      questionRef.current?.abort();
      answerRef.current?.(false);
      if (!agreedRef.current && uploadIdRef.current) {
        cancelTrackedUpload(uploadIdRef.current);
      }

      if (heldIdRef.current) setUploadOwner(heldIdRef.current);
      heldIdRef.current = undefined;
    };
  }, []);

  const discarded = useCallback((): void => {
    heldIdRef.current = undefined;
    if (mountedRef.current) setHeld(false);
    show({ state: "cancelled", text: DISCARDED_TEXT });
  }, [show]);

  const finish = useCallback(
    (outcome: TrackedOutcome, id?: string): void => {
      if (outcome.status === "uploaded") {
        show({
          ...uploadedFileOf(outcome),
          copied: false,
          note: outcome.recorded ? undefined : notRecordedText(outcome),
          state: "uploaded",
        });
      } else if (outcome.retained && id && mountedRef.current) {
        heldIdRef.current = id;
        setUploadOwner(id, {
          onDiscard: discarded,
          resume: () => resumeRef.current?.(),
        });
        setHeld(true);
        show({
          state: "retained",
          text:
            outcome.status === "cancelled"
              ? STOPPED_PAID_TEXT
              : `${outcome.text} ${RESUME_PAID_TEXT}`,
        });
      } else {
        show(
          outcome.status === "cancelled"
            ? { state: "cancelled", text: CANCELLED_TEXT }
            : { state: "failed", text: outcome.text }
        );
      }

      working(false);
    },
    [discarded, show, working]
  );

  const run = useCallback(
    async (
      begin: (callbacks: TrackedCallbacks) => TrackedUpload | undefined,
      paid: boolean
    ): Promise<void> => {
      agreedRef.current = paid;

      const tracked = begin({
        answerOnRow: true,
        confirm: (cost, answered) =>
          new Promise<boolean>((resolve) => {
            if (!mountedRef.current) {
              resolve(false);
              return;
            }

            answerRef.current = (pay) => {
              answerRef.current = undefined;
              agreedRef.current ||= pay;
              resolve(pay);
            };
            answered?.addEventListener(
              "abort",
              () => answerRef.current?.(paidOnRow(answered)),
              { once: true }
            );
            show({ cost, state: "awaitingConfirmation" });
          }),
        onStatus: (text, cancellable) =>
          show({ cancellable, state: "uploading", text }),
      });

      if (!tracked) {
        working(false);
        return;
      }

      uploadIdRef.current = tracked.id;
      working(true, tracked.id);

      const outcome = await tracked.outcome;

      uploadIdRef.current = undefined;
      answerRef.current = undefined;
      finish(outcome, tracked.id);
    },
    [finish, show, working]
  );

  const start = useCallback(
    async (
      input: Blob,
      file: UploadFileDetails & { path?: string },
      source: string,
      options: UploadFlowOptions = NO_OPTIONS
    ): Promise<void> => {
      if (busyRef.current || heldIdRef.current) return;

      working(true);

      if (!autonomiAllowed()) {
        finish({ retained: false, status: "failed", text: AUTONOMI_OFF_TEXT });
        return;
      }

      if (warnsOfLargeUpload(input.size)) {
        const question = new AbortController();

        questionRef.current = question;
        show({
          cancellable: false,
          state: "uploading",
          text: LARGE_UPLOAD_QUESTION_TEXT,
        });

        const goAhead = await askLargeUpload(
          { appName: source, name: file.name, size: input.size },
          question.signal
        ).catch(() => false);

        questionRef.current = undefined;

        if (!mountedRef.current) {
          working(false);
          return;
        }

        if (!goAhead) {
          finish({ retained: false, status: "cancelled" });
          return;
        }
      }

      if (!getCurrentUser()) {
        show({ state: "connectingWallet", text: CONNECTING_WALLET_TEXT });

        try {
          await connectWallet("payment");
        } catch (error) {
          finish({
            retained: false,
            status: "failed",
            text: connectFailureText(error),
          });
          return;
        }

        if (!mountedRef.current) {
          working(false);
          return;
        }
      }

      await run(
        (callbacks) => uploadTracked(input, file, source, callbacks, options),
        false
      );
    },
    [askLargeUpload, finish, run, show, working]
  );

  const resume = useCallback(async (): Promise<void> => {
    const id = heldIdRef.current;

    if (!id) return;

    heldIdRef.current = undefined;
    if (mountedRef.current) setHeld(false);
    working(true);
    await run((callbacks) => resumeTracked(id, callbacks), true);
  }, [run, working]);

  useEffect(() => {
    resumeRef.current = () => {
      resume().catch(() => {
        // empty
      });
    };
  }, [resume]);

  const discard = useCallback((): void => {
    if (heldIdRef.current) discardTrackedUpload(heldIdRef.current);
  }, []);
  const pay = useCallback((): void => answerRef.current?.(true), []);
  const decline = useCallback((): void => answerRef.current?.(false), []);
  const cancel = useCallback((): void => {
    if (uploadIdRef.current) cancelTrackedUpload(uploadIdRef.current);
  }, []);
  const reset = useCallback((): void => {
    if (!busyRef.current && !heldIdRef.current) show(IDLE);
  }, [show]);
  const copyAddress = useCallback(async (): Promise<void> => {
    if (status.state !== "uploaded" || status.dataMap !== undefined) return;

    try {
      await navigator.clipboard.writeText(status.address);
      show({ ...status, copied: true });
    } catch {
      show({ ...status, note: COPY_REFUSED_TEXT });
    }
  }, [show, status]);
  const openInBrowser = useCallback((): void => {
    if (status.state === "uploaded" && status.dataMap === undefined) {
      open("AutonomiBrowser", { url: status.address });
    }
  }, [open, status]);

  return {
    busy,
    cancel,
    copyAddress,
    decline,
    discard,
    held,
    openInBrowser,
    pay,
    progress,
    reset,
    resume,
    start,
    status,
  };
};

export default useAutonomiUploadFlow;
