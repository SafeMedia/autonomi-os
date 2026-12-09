import { basename, dirname } from "path";
import { useCallback, useEffect, useRef, useState } from "react";
import { defaultImageName } from "components/apps/StableDiffusion/functions";
import { type SaveCanvasImage } from "components/apps/StableDiffusion/useCanvasContextMenu";
import useFilePicker from "components/system/Dialogs/FilePicker/useFilePicker";
import { useProcessesActions } from "contexts/process";
import useAutonomiUploadFlow, {
  type UploadFlowStatus,
} from "hooks/useAutonomiUploadFlow";
import { type UploadCost } from "utils/apps/autonomiUpload";
import { type UploadedFile, uploadedFileOf } from "utils/apps/uploadedFile";
import { PICUTRES_PATH } from "utils/constants";
import { canvasToBuffer } from "utils/functions";

export {
  CANCELLED_TEXT,
  CONNECT_WALLET_TEXT,
  CONNECTING_WALLET_TEXT,
  COPY_REFUSED_TEXT,
  DISCARDED_TEXT,
  NOT_RECORDED_TEXT,
  RESUME_PAID_TEXT,
  STOPPED_PAID_TEXT,
} from "hooks/useAutonomiUploadFlow";

export type ActionStatus =
  | { cancellable: boolean; kind: "working"; text: string }
  | ({
      copied: boolean;
      earlier?: boolean;
      kind: "uploaded";
      note?: string;
    } & UploadedFile)
  | { cost: UploadCost; kind: "confirm" }
  | { folder: string; kind: "saved"; name: string }
  | { kind: "message"; text: string }
  | { kind: "retained"; text: string };

export type ImageActions = {
  answerCost: (pay: boolean) => void;
  busy: boolean;
  cancelUpload: () => void;
  clearForNewPicture: () => void;
  copyAddress: () => Promise<void>;
  discardUpload: () => void;
  held: boolean;
  openAddress: () => void;
  openFolder: (folder: string) => void;
  resumeUpload: () => Promise<void>;
  saveImage: () => Promise<void>;
  status?: ActionStatus;
  uploadImage: () => Promise<void>;
};

export const SAVE_FAILED_TEXT = "The picture could not be saved.";
export const UPLOAD_NAME = "stable-diffusion.png";
export const UPLOAD_SOURCE = "Stable Diffusion";
export const UNREADABLE_TEXT = "The picture could not be read.";
export const EARLIER_PAID_TEXT =
  "The earlier picture's paid upload is not finished: Resume finishes it, Discard drops it.";

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const canvasPng = (canvas: HTMLCanvasElement | null): Blob | undefined => {
  let bytes: Buffer | undefined;

  try {
    bytes = canvas ? canvasToBuffer(canvas) : undefined;
  } catch {
    return undefined;
  }

  return bytes && PNG_SIGNATURE.every((byte, index) => bytes[index] === byte)
    ? new Blob([new Uint8Array(bytes)], { type: "image/png" })
    : undefined;
};

const uploadStatus = (
  status: UploadFlowStatus,
  earlier: boolean
): ActionStatus | undefined => {
  switch (status.state) {
    case "awaitingConfirmation":
      return { cost: status.cost, kind: "confirm" };
    case "connectingWallet":
      return { cancellable: false, kind: "working", text: status.text };
    case "idle":
      return undefined;
    case "retained":
      return {
        kind: "retained",
        text: earlier ? EARLIER_PAID_TEXT : status.text,
      };
    case "uploaded":
      return {
        ...uploadedFileOf(status),
        copied: status.copied,
        earlier: earlier || undefined,
        kind: "uploaded",
        note: status.note,
      };
    case "uploading":
      return {
        cancellable: status.cancellable,
        kind: "working",
        text: status.text,
      };
    default:
      return { kind: "message", text: status.text };
  }
};

const useImageActions = (
  canvasRef: React.RefObject<HTMLCanvasElement | null>,
  saveCanvasImage: SaveCanvasImage
): ImageActions => {
  const pickFile = useFilePicker();
  const { open } = useProcessesActions();
  const {
    busy: uploading,
    cancel,
    copyAddress,
    decline,
    discard,
    held,
    openInBrowser,
    pay,
    reset,
    resume,
    start,
    status: flowStatus,
  } = useAutonomiUploadFlow();
  const [saving, setSaving] = useState(false);
  const [ownStatus, setOwnStatus] = useState<ActionStatus>();
  const [earlier, setEarlier] = useState(false);
  const mountedRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
    };
  }, []);

  const showOwn = useCallback(
    (next: ActionStatus): void => {
      if (!mountedRef.current) return;

      reset();
      setOwnStatus(next);
    },
    [reset]
  );

  const saveImage = useCallback(async (): Promise<void> => {
    setSaving(true);

    try {
      const [path] =
        (await pickFile({
          defaultName: defaultImageName(new Date()),
          directory: PICUTRES_PATH,
          mode: "save",
          types: [".png"],
        })) ?? [];

      if (!path || !mountedRef.current) return;

      const folder = dirname(path);
      const name = await saveCanvasImage(folder, basename(path), true);

      showOwn(
        name
          ? { folder, kind: "saved", name }
          : { kind: "message", text: SAVE_FAILED_TEXT }
      );
    } finally {
      if (mountedRef.current) setSaving(false);
    }
  }, [pickFile, saveCanvasImage, showOwn]);
  const openFolder = useCallback(
    (folder: string): void => open("FileExplorer", { url: folder }),
    [open]
  );

  const uploadImage = useCallback(async (): Promise<void> => {
    const picture = canvasPng(canvasRef.current);

    setEarlier(false);

    if (!picture) {
      showOwn({ kind: "message", text: UNREADABLE_TEXT });
      return;
    }

    setOwnStatus(undefined);
    await start(
      picture,
      { contentType: "image/png", name: UPLOAD_NAME },
      UPLOAD_SOURCE
    );
  }, [canvasRef, showOwn, start]);

  const resumeUpload = useCallback(async (): Promise<void> => {
    setOwnStatus(undefined);
    await resume();
  }, [resume]);

  const clearForNewPicture = useCallback((): void => {
    if (held) {
      setEarlier(true);
    } else {
      setEarlier(false);
      setOwnStatus(undefined);
      reset();
    }
  }, [held, reset]);

  const answerCost = useCallback(
    (agreed: boolean): void => (agreed ? pay() : decline()),
    [decline, pay]
  );

  return {
    answerCost,
    busy: saving || uploading,
    cancelUpload: cancel,
    clearForNewPicture,
    copyAddress,
    discardUpload: discard,
    held,
    openAddress: openInBrowser,
    openFolder,
    resumeUpload,
    saveImage,
    status: ownStatus ?? uploadStatus(flowStatus, earlier),
    uploadImage,
  };
};

export default useImageActions;
