import { memo, useCallback, useEffect, useRef, useState } from "react";
import {
  artistOf,
  type Catalog,
  type CatalogTrack,
  sourceKey,
} from "apps/automusic/catalog";
import { KEPT_AS_IT_WAS_TEXT } from "apps/automusic/catalogFile";
import { relativeIn } from "apps/automusic/folder";
import { getFormattedSize } from "apps/automusic/format";
import { CloseIcon } from "apps/automusic/icons";
import { chooseFile, chosenFile, fileName } from "apps/automusic/localFiles";
import { errorText, statFile } from "apps/automusic/os";
import { pendingPlace } from "apps/automusic/pendingUploads";
import {
  audioTypeOfName,
  moveToAddress,
  PUBLIC_NOTE,
  sizeProblem,
} from "apps/automusic/upload";
import UploadState, {
  UPLOADED_TEXT,
  type Written,
  WrittenState,
} from "apps/automusic/UploadState";
import { type CatalogHandle, NO_CATALOG_TEXT } from "apps/automusic/useCatalog";
import useUpload, { isWritten } from "apps/automusic/useUpload";


export const UPLOAD_SONG_TITLE = "Upload to Autonomi";
export const UPLOADED_SONG_TEXT =
  "Uploaded: the song now plays from the Autonomi network.";
export const ENTRY_GONE_TEXT =
  "Its entry is no longer in the library: nothing was moved.";
export const CHOOSE_FIRST_TEXT =
  "This file is outside AutoMusic's folder: choose it in the OS's dialog to upload it.";
export const NOT_A_FILE_TEXT = "This song is on Autonomi already.";
export const readFailureText = (error: unknown): string =>
  `The file could not be read: ${errorText(error) || "the OS refused it"}.`;

type UploadSongSheetProps = {
  catalog: CatalogHandle;
  onClose: () => void;
  track: CatalogTrack;
};

type SongFile = { handle: string; name: string; size: number };

const UploadSongSheet: FC<UploadSongSheetProps> = ({
  catalog,
  onClose,
  track,
}) => {
  const flow = useUpload();
  const mountedRef = useRef(false);
  const [file, setFile] = useState<SongFile>();
  const [problem, setProblem] = useState<string>();
  const [written, setWritten] = useState<Written>();
  const [again, setAgain] = useState<(current: Catalog) => Catalog>();
  const path = "path" in track.source ? track.source.path : undefined;
  const { folder } = catalog;
  const relative = path === undefined ? undefined : relativeIn(folder, path);
  const name = path === undefined ? track.title : fileName(path);
  const contentType =
    track.contentType ?? audioTypeOfName(name) ?? "application/octet-stream";
  const cannotAdd = catalog.file
    ? catalog.readOnly
      ? KEPT_AS_IT_WAS_TEXT
      : undefined
    : NO_CATALOG_TEXT;
  const sizeText = file ? sizeProblem(file.size) : undefined;

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect((): (() => void) | undefined => {
    if (path === undefined) {
      setProblem(NOT_A_FILE_TEXT);
      return undefined;
    }

    let live = true;
    const find = async (): Promise<void> => {
      if (folder && relative !== undefined) {
        const { handle } = await folder.fileHandle(relative);
        const { size } = await folder.stat(relative);

        if (live) setFile({ handle, name, size });
        return;
      }

      const handle = chosenFile(path);

      if (!handle) {
        if (live) setProblem(CHOOSE_FIRST_TEXT);
        return;
      }

      const { size } = await statFile(handle);

      if (live) setFile({ handle, name, size });
    };

    find().catch((error: unknown) => {
      if (live) setProblem(readFailureText(error));
    });

    return () => {
      live = false;
    };
  }, [folder, name, path, relative]);

  const choose = useCallback((): void => {
    if (path === undefined) return;

    chooseFile(path)
      .then((picked) => {
        if (!picked || !mountedRef.current) return;

        setProblem(undefined);
        setFile({
          handle: picked.handle,
          name: picked.name,
          size: picked.bytes.byteLength,
        });
      })
      .catch((error: unknown) => {
        if (mountedRef.current) setProblem(readFailureText(error));
      });
  }, [path]);

  const upload = useCallback(async (): Promise<void> => {
    if (!file || cannotAdd || sizeText || flow.busy) return;

    const { change } = catalog;
    const key = sourceKey(track.source);
    const move = (
      address: string,
      size: number
    ): ((current: Catalog) => Catalog) =>
      moveToAddress(key, address, contentType, size);
    const place = pendingPlace(catalog);

    setWritten(undefined);
    setAgain(undefined);
    await flow.start(
      { contentType, handle: file.handle, name: file.name },
      async ({ address, size }) => {
        if (mountedRef.current) setWritten({ state: "writing" });

        const saved = await change(move(address, size));

        if (mountedRef.current) {
          if (isWritten(saved)) {
            setWritten({ state: "written" });
          } else {
            setWritten({
              address,
              problem: "problem" in saved ? saved.problem : "it was not saved",
              state: "failed",
            });
            setAgain(() => move(address, size));
          }
        }

        return saved;
      },
      place && { ...place, contentType, key, kind: "move" }
    );
  }, [cannotAdd, catalog, contentType, file, flow, sizeText, track.source]);

  const writeAgain = useCallback(async (): Promise<void> => {
    if (!again) return;

    const saved = await catalog.change(again);

    if (!mountedRef.current) return;
    if (isWritten(saved)) {
      flow.entryWritten();
      setWritten({ state: "written" });
      setAgain(undefined);
    }
  }, [again, catalog, flow]);

  return (
    <div
      className="scrim"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          onClose();
        }
      }}
      role="presentation"
    >
      <div
        aria-labelledby="upload-song-title"
        aria-modal="true"
        className="sheet"
        role="dialog"
      >
        <div className="sheet-head">
          <h2 id="upload-song-title">{UPLOAD_SONG_TITLE}</h2>
          <button
            aria-label="Close"
            className="icon-button"
            onClick={onClose}
            type="button"
          >
            <CloseIcon />
          </button>
        </div>
        <div className="sheet-body">
          <p>
            <strong>{track.title}</strong> · {artistOf(track)}
          </p>
          <p className="dim">
            {path}
            {file && ` · ${getFormattedSize(file.size)}`}
          </p>
          <p className="dim">{PUBLIC_NOTE}</p>
          {(problem ?? cannotAdd ?? sizeText) && (
            <p role="alert">{problem ?? cannotAdd ?? sizeText}</p>
          )}
          {problem === CHOOSE_FIRST_TEXT && (
            <div className="upload-buttons">
              <button className="pill" onClick={choose} type="button">
                Choose the file…
              </button>
            </div>
          )}
          <UploadState
            upload={flow}
            uploaded={
              <WrittenState
                onAddAgain={() => {
                  writeAgain().catch(() => {
  // empty
});
                }}
                written={written}
                writtenText={UPLOADED_SONG_TEXT || UPLOADED_TEXT}
              />
            }
          />
        </div>
        <div className="sheet-foot">
          <button className="pill ghost" onClick={onClose} type="button">
            Close
          </button>
          <button
            className="pill primary"
            disabled={
              !file ||
              Boolean(cannotAdd) ||
              Boolean(sizeText) ||
              flow.busy ||
              flow.status.state === "uploaded"
            }
            onClick={() => {
              upload().catch(() => {
  // empty
});
            }}
            type="button"
          >
            Upload
          </button>
        </div>
      </div>
    </div>
  );
};

export default memo(UploadSongSheet);
