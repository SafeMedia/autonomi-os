import { memo, useCallback, useEffect, useRef, useState } from "react";
import {
  type CatalogVideo,
  sourceKey,
  updateVideos,
} from "apps/autotube/catalog";
import { relativeIn, windowFolder } from "apps/autotube/folder";
import { chooseFile, chosenFile, fileName } from "apps/autotube/localFiles";
import { headFormat } from "apps/autotube/mediaSignature";
import { errorCode, errorText, readFile } from "apps/autotube/os";
import { pendingPlace } from "apps/autotube/pendingUploads";
import {
  OS_FILE_TOO_LARGE_TEXT,
  sizeProblem,
  videoTypeOfName,
} from "apps/autotube/upload";
import UploadState, {
  type Written,
  WrittenState,
} from "apps/autotube/UploadState";
import { type CatalogHandle } from "apps/autotube/useCatalog";
import useUpload, {
  isWritten,
  type UploadWrite,
} from "apps/autotube/useUpload";


export const UPLOADED_VIDEO_TEXT =
  "Uploaded: it plays from the Autonomi network from now on.";
export const ENTRY_GONE_TEXT = "Its entry is not in the catalog any more.";
export const UPLOAD_TOO_LARGE_TEXT = OS_FILE_TOO_LARGE_TEXT;
const DEFAULT_CONTENT_TYPE = "application/octet-stream";

type UploadVideoProps = {
  catalog: CatalogHandle;
  video: CatalogVideo;
};

type Move = {
  change: CatalogHandle["change"];
  contentType: string;
  key: string;
  size?: number;
};

type Held = { bytes?: Uint8Array; handle: string; size: number };

const heldFile = async (path: string): Promise<Held | undefined> => {
  const folder = windowFolder();
  const relative = relativeIn(folder, path);

  if (folder && relative !== undefined) {
    const { size } = await folder.stat(relative);
    const { handle } = await folder.fileHandle(relative);

    return { handle, size };
  }

  const handle = chosenFile(path);

  if (handle) {
    const bytes = await readFile(handle);

    return { bytes, handle, size: bytes.length };
  }

  const picked = await chooseFile(path);

  return (
    picked && {
      bytes: new Uint8Array(picked.bytes),
      handle: picked.handle,
      size: picked.bytes.byteLength,
    }
  );
};

const heldProblem = (error: unknown, path: string): string => {
  if (errorCode(error) === "quota") return UPLOAD_TOO_LARGE_TEXT;

  return chosenFile(path)
    ? `${fileName(path)} could not be read: it is not there any more, or the OS refused it.`
    : `The file could not be chosen: ${errorText(error) || "the OS refused it"}.`;
};

const UploadVideo: FC<UploadVideoProps> = ({ catalog, video }) => {
  const flow = useUpload();
  const [problem, setProblem] = useState<string>();
  const [written, setWritten] = useState<Written>();
  const [reading, setReading] = useState(false);
  const mountedRef = useRef(false);
  const moveRef = useRef<Move>(undefined);
  const path = "path" in video.source ? video.source.path : undefined;
  const notMoved = written !== undefined && written.state !== "written";
  const locked = flow.busy || flow.retained || reading || notMoved;

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
    };
  }, []);

  const moveTo = useCallback(
    async (address: string): Promise<UploadWrite> => {
      const move = moveRef.current;

      if (!move) return { state: "failed" };
      if (mountedRef.current) setWritten({ state: "writing" });

      const moved = await move.change((current) =>
        updateVideos(current, move.key, (listed) => ({
          ...listed,
          contentType: move.contentType,
          ...(move.size !== undefined && { size: move.size }),
          source: { address },
        }))
      );
      const there =
        "catalog" in moved &&
        moved.catalog.videos.some(
          (listed) =>
            listed.id === video.id &&
            sourceKey(listed.source) === sourceKey({ address })
        );

      if (mountedRef.current) {
        setWritten(
          there
            ? { state: "written" }
            : {
                address,
                problem: "problem" in moved ? moved.problem : ENTRY_GONE_TEXT,
                state: "failed",
              }
        );
      }

      return there ? moved : { state: "failed" };
    },
    [video.id]
  );
  const addAgain = useCallback((): void => {
    if (written?.state === "failed") {
      moveTo(written.address).then((write) => {
        if (isWritten(write)) flow.entryWritten();
      });
    }
  }, [flow, moveTo, written]);

  const upload = useCallback(async (): Promise<void> => {
    if (!path || locked) return;

    const name = fileName(path);

    setProblem(undefined);
    setWritten(undefined);
    setReading(true);

    let held: Held | undefined;

    try {
      held = await heldFile(path);
    } catch (error) {
      if (mountedRef.current) {
        setReading(false);
        setProblem(heldProblem(error, path));
      }
      return;
    }

    if (!mountedRef.current) return;

    setReading(false);

    if (!held) return;

    const tooSmallOrLarge = sizeProblem(held.size);

    if (tooSmallOrLarge) {
      setProblem(tooSmallOrLarge);
      return;
    }

    const contentType =
      (held.bytes && headFormat(held.bytes, held.bytes.length)?.browserType) ??
      video.contentType ??
      videoTypeOfName(name) ??
      DEFAULT_CONTENT_TYPE;

    const move: Move = {
      change: catalog.change,
      contentType,
      key: sourceKey(video.source),
    };
    const place = pendingPlace(catalog);

    moveRef.current = move;

    await flow.start(
      { contentType, handle: held.handle, name },
      ({ address, size }) => {
        moveRef.current = { ...move, size };

        return moveTo(address);
      },
      place && { ...place, contentType, key: move.key, kind: "move" }
    );
  }, [catalog, flow, locked, moveTo, path, video]);

  return (
    <div className="upload-video">
      <button
        className="pill"
        disabled={!path || locked}
        onClick={upload}
        title="Upload the file to the Autonomi network: it is paid for once, and is then public"
        type="button"
      >
        Upload to Autonomi
      </button>
      {problem && (
        <p className="sheet-problem" role="alert">
          {problem}
        </p>
      )}
      <div className="upload-status" role="status">
        <UploadState
          upload={flow}
          uploaded={
            <WrittenState
              onAddAgain={addAgain}
              written={written}
              writtenText={UPLOADED_VIDEO_TEXT}
            />
          }
        />
      </div>
    </div>
  );
};

export default memo(UploadVideo);
