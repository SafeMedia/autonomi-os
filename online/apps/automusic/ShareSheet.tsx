import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  type Catalog,
  type CatalogPlaylist,
  type CatalogTrack,
  cleanText,
  MAX_TITLE_LENGTH,
  sourceKey,
} from "apps/automusic/catalog";
import { folderPictureDataUrl, relativeIn } from "apps/automusic/folder";
import { getFormattedSize, portableName, songCount } from "apps/automusic/format";
import { CloseIcon } from "apps/automusic/icons";
import { notSharedText } from "apps/automusic/links";
import {
  canShare,
  canUploadFiles,
  copyText,
  openShare,
  os,
  pickSave,
} from "apps/automusic/os";
import { pendingPlace } from "apps/automusic/pendingUploads";
import {
  byteLength,
  SHARED_CONTENT_TYPE,
  sharedCatalog,
  withShare,
} from "apps/automusic/share";
import { audioTypeOfName, moveToAddress, PUBLIC_NOTE } from "apps/automusic/upload";
import UploadState from "apps/automusic/UploadState";
import { type CatalogHandle } from "apps/automusic/useCatalog";
import useUpload, {
  isWritten,
  type UploadFileJob,
  type UploadWrite,
} from "apps/automusic/useUpload";


export const SHARE_TITLE = "Share on Autonomi";
export const SHARE_PLAYLIST_TITLE = "Share this playlist on Autonomi";
export const SHARE_ALBUM_TITLE = "Share this album on Autonomi";
export const NOTHING_TO_SHARE_TEXT =
  "Nothing to share yet: only songs on the Autonomi network can be shared, and there are none here.";
export const COPIED_ADDRESS_TEXT = "Copied the address.";
export const COPIED_LINK_TEXT = "Copied the link.";
export const COPY_REFUSED_TEXT = "The clipboard could not be written.";
export const ANT_NOT_SAVED_TEXT = "The Autonomi file could not be saved.";
export const SHARED_HELP =
  "A friend loads it in AutoMusic from Settings › Library › Load from Autonomi address… (or opens the link in the Autonomi Browser).";
export const SHARED_LINK_HELP =
  "A friend opens it from the link Share gives (or loads it in AutoMusic from Settings › Library › Load from Autonomi address…).";
export const sharedText = (songs: number, bytes: number): string =>
  `${songCount(songs)} on Autonomi ${songs === 1 ? "goes" : "go"} in the shared catalog (${getFormattedSize(bytes)}).`;
export const localText = (count: number): string =>
  `${songCount(count)} ${count === 1 ? "is a file" : "are files"} of this OS and cannot be played elsewhere: left out.`;
export const inFolderText = (count: number, together = false): string =>
  `${count} of them ${count === 1 ? "is" : "are"} in AutoMusic's folder: Upload them first uploads ${
    together && count > 1
      ? "them together (the OS asks one price for all of them)"
      : "each (the OS asks the price of each)"
  }, then they are shared too.`;
export const uploadingFirstText = (current: number, total: number): string =>
  `Uploading ${current} of ${total}…`;
export const uploadingTogetherText = (total: number): string =>
  `Uploading ${songCount(total)} together, for one price…`;
export const uploadedFirstText = (uploaded: number, total: number): string =>
  uploaded === total
    ? `Uploaded ${songCount(uploaded)}: all of them are on Autonomi now.`
    : `Uploaded ${uploaded} of ${total}; ${total - uploaded} left in the folder.`;
export const cancelledFirstText = (uploaded: number, total: number): string =>
  `Stopped at the price: ${uploadedFirstText(uploaded, total)}`;
export const notReadFirstText = (title: string): string =>
  `${title} could not be read from the folder.`;
export const notMovedFirstText = (title: string, problem: string): string =>
  `${title} was uploaded, but its entry could not be moved: ${problem.replace(/\.$/, "")}.`;
export const shareNotKeptText = (problem: string): string =>
  `Shared, but the share could not be kept in the catalog: ${problem.replace(/\.$/, "")}.`;
export const sharedFileName = (title: string): string =>
  `${portableName(title) ?? "AutoMusic"}-shared.json`;

const NO_EMBED = (): Promise<undefined> => Promise.resolve(undefined);

const problemOf = (write: UploadWrite): string =>
  "problem" in write && typeof write.problem === "string"
    ? write.problem
    : "the catalog could not be written";

type AgainWrite = {
  change: (current: Catalog) => Catalog;
  settle: () => void;
  text: string;
};

type ShareSheetProps = {
  catalog: CatalogHandle;
  library?: Catalog;
  onClose: () => void;
  only?: CatalogPlaylist;
  onlyKind?: "album" | "playlist";
};

const UPLOADED_FIRST_ONE_TEXT = "Uploaded, its entry moved to its address.";

const ShareSheet: FC<ShareSheetProps> = ({
  catalog,
  library,
  onClose,
  only,
  onlyKind = "playlist",
}) => {
  const flow = useUpload();
  const firstFlow = useUpload();
  const mountedRef = useRef(false);
  const [made, setMade] = useState<
    { bytes: number; songs: number; text: string } | { problem: string }
  >();
  const [note, setNote] = useState<string>();
  const [first, setFirst] = useState<
    { current: number; total: number } | { text: string }
  >();
  const [again, setAgain] = useState<AgainWrite>();
  const shown = only ? (library ?? catalog.catalog) : catalog.catalog;
  const { folder } = catalog;
  const songs = useMemo((): CatalogTrack[] => {
    if (!shown) return [];
    if (!only) return shown.tracks;

    const ids = new Set(only.tracks);

    return shown.tracks.filter(({ id }) => ids.has(id));
  }, [only, shown]);
  const local = useMemo(
    () => songs.filter(({ source }) => "path" in source),
    [songs]
  );
  const onAutonomi = songs.length - local.length;
  const localInFolder = useMemo(
    () =>
      local.filter(
        ({ source }) =>
          "path" in source && relativeIn(folder, source.path) !== undefined
      ),
    [folder, local]
  );
  const title = only ? only.title : (shown?.title ?? (catalog.name ?? "").replace(/\.json$/i, ""));
  const name = sharedFileName(title);
  const uploading = flow.busy || flow.retained || firstFlow.busy;
  const uploadingFirst = firstFlow.busy || firstFlow.retained || flow.busy;

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
    };
  }, []);

  const share = useCallback(async (): Promise<void> => {
    if (!shown || uploading || onAutonomi === 0) return;

    const { change } = catalog;

    setNote(undefined);
    setAgain(undefined);
    flow.reset();

    const shared = await sharedCatalog(
      shown,
      folder ? folderPictureDataUrl : NO_EMBED,
      only && { playlist: only }
    );

    if (!mountedRef.current) return;
    if ("problem" in shared) {
      setMade({ problem: shared.problem });
      return;
    }

    const bytes = new TextEncoder().encode(shared.text);

    setMade({
      bytes: byteLength(shared.text),
      songs: shared.catalog.tracks.length,
      text: shared.text,
    });

    const place = pendingPlace(catalog);

    await flow.start(
      {
        bytes: new Uint8Array(bytes).buffer,
        contentType: SHARED_CONTENT_TYPE,
        name,
      },
      async ({ address }) => {
        if (!catalog.file) return { state: "unchanged" };

        const keep = (current: Catalog): Catalog =>
          withShare(current, { address, at: new Date().toISOString() });
        const kept = await change(keep);

        if (!isWritten(kept) && mountedRef.current) {
          setAgain({
            change: keep,
            settle: flow.entryWritten,
            text: shareNotKeptText(problemOf(kept)),
          });
        }

        return kept;
      },
      place && { ...place, kind: "share" }
    );
  }, [catalog, flow, folder, name, onAutonomi, only, shown, uploading]);

  const uploadTogether = useCallback(async (): Promise<void> => {
    if (!folder) return;

    const { change } = catalog;
    const total = localInFolder.length;
    const stop = (text: string): void => {
      if (mountedRef.current) setFirst({ text });
    };
    const files = localInFolder.map((song) => {
      const relative =
        relativeIn(folder, "path" in song.source ? song.source.path : "") ?? "";

      return {
        contentType:
          song.contentType ??
          audioTypeOfName(relative) ??
          "application/octet-stream",
        key: sourceKey(song.source),
        relative,
        song,
      };
    });
    const place = pendingPlace(catalog);
    const jobs: UploadFileJob[] = [];

    setFirst({ text: uploadingTogetherText(total) });

    for (const { contentType, key, relative, song } of files) {
      try {
        // eslint-disable-next-line no-await-in-loop
        const { handle } = await folder.fileHandle(relative);

        jobs.push({
          file: {
            contentType,
            handle,
            name: relative.slice(relative.lastIndexOf("/") + 1),
          },
          pending: place && { ...place, contentType, key, kind: "move" },
        });
      } catch {
        stop(`${uploadedFirstText(0, total)} ${notReadFirstText(song.title)}`);

        return;
      }
    }

    const unmoved: {
      move: (current: Catalog) => Catalog;
      songTitle: string;
      write: UploadWrite;
    }[] = [];
    const endings = await firstFlow.startFiles(
      jobs,
      async (index, { address, size }) => {
        const { contentType, key, song } = files[index];
        const move = moveToAddress(key, address, contentType, size);
        const write = await change(move);

        if (!isWritten(write)) {
          unmoved.push({ move, songTitle: song.title, write });
        }

        return write;
      }
    );

    if (endings.length === 0) return;
    if (unmoved.length > 0 && mountedRef.current) {
      const [{ songTitle, write }] = unmoved;

      setAgain({
        change: (current) =>
          unmoved.reduce((next, { move }) => move(next), current),
        settle: firstFlow.entryWritten,
        text: notMovedFirstText(songTitle, problemOf(write)),
      });
    }

    const uploaded = endings.filter(({ state }) => state === "uploaded").length;
    const failed = uploaded > 0 ? endings.find(({ state }) => state === "failed") : undefined;

    stop(
      endings.every(({ state }) => state === "cancelled")
        ? cancelledFirstText(uploaded, total)
        : [uploadedFirstText(uploaded, total), failed && "text" in failed ? failed.text : ""]
            .filter(Boolean)
            .join(" ")
    );
  }, [catalog, firstFlow, folder, localInFolder]);

  const uploadFirst = useCallback(async (): Promise<void> => {
    if (!folder || uploadingFirst || localInFolder.length === 0) return;

    const { change } = catalog;
    const total = localInFolder.length;
    let uploaded = 0;
    const stop = (text: string): void => {
      if (mountedRef.current) setFirst({ text });
    };

    setNote(undefined);
    setAgain(undefined);
    firstFlow.reset();

    if (total > 1 && canUploadFiles()) {
      await uploadTogether();

      return;
    }

    for (const [index, song] of localInFolder.entries()) {
      const path = "path" in song.source ? song.source.path : "";
      const relative = relativeIn(folder, path) ?? "";
      const key = sourceKey(song.source);
      const contentType =
        song.contentType ??
        audioTypeOfName(relative) ??
        "application/octet-stream";
      const result: { write?: UploadWrite } = {};
      const move = (
        address: string,
        size: number
      ): ((current: Catalog) => Catalog) =>
        moveToAddress(key, address, contentType, size);

      setFirst({ current: index + 1, total });

      const place = pendingPlace(catalog);
      let handle: string;

      try {
        // eslint-disable-next-line no-await-in-loop
        ({ handle } = await folder.fileHandle(relative));
      } catch {
        stop(`${uploadedFirstText(uploaded, total)} ${notReadFirstText(song.title)}`);

        return;
      }

      // eslint-disable-next-line no-await-in-loop
      const ending = await firstFlow.start(
        {
          contentType,
          handle,
          name: relative.slice(relative.lastIndexOf("/") + 1),
        },
        async ({ address, size }) => {
          result.write = await change(move(address, size));

          if (!isWritten(result.write) && mountedRef.current) {
            setAgain({
              change: move(address, size),
              settle: firstFlow.entryWritten,
              text: notMovedFirstText(song.title, problemOf(result.write)),
            });
          }

          return result.write;
        },
        place && { ...place, contentType, key, kind: "move" }
      );

      if (ending.state === "uploaded") uploaded += 1;

      if (ending.state !== "uploaded" || !isWritten(result.write)) {
        stop(
          ending.state === "cancelled"
            ? cancelledFirstText(uploaded, total)
            : uploadedFirstText(uploaded, total)
        );

        return;
      }
    }

    stop(uploadedFirstText(uploaded, total));
  }, [
    catalog,
    firstFlow,
    folder,
    localInFolder,
    uploadTogether,
    uploadingFirst,
  ]);

  const writeAgain = useCallback(async (): Promise<void> => {
    if (!again) return;

    const write = await catalog.change(again.change);

    if (!isWritten(write)) return;

    again.settle();
    if (mountedRef.current) setAgain(undefined);
  }, [again, catalog]);

  const copy = (text: string, copiedText: string): void => {
    copyText(text)
      .then(() => setNote(copiedText))
      .catch(() => setNote(COPY_REFUSED_TEXT));
  };

  const shareLink = (address: string): void => {
    const named = cleanText(title, MAX_TITLE_LENGTH);

    setNote(undefined);
    openShare({
      playlist: address,
      ...(named !== undefined && { title: named }),
    }).catch((error: unknown) => setNote(notSharedText(error)));
  };

  const saveAntFile = async (address: string): Promise<void> => {
    if (!made || "problem" in made) return;

    try {
      const bytes = (await os().request("autonomi.antFile", {
        address,
        name,
        size: made.bytes,
      })) as ArrayBuffer;
      const saved = await pickSave(
        `${name}.ant`,
        new Uint8Array(bytes),
        "application/octet-stream"
      );

      if (saved && mountedRef.current) setNote(`Saved ${saved.name}.`);
    } catch {
      if (mountedRef.current) setNote(ANT_NOT_SAVED_TEXT);
    }
  };

  const address =
    flow.status.state === "uploaded" ? flow.status.address : undefined;
  const sharing = canShare();
  const linkShown = sharing && address !== undefined;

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
        aria-labelledby="share-title"
        aria-modal="true"
        className="sheet"
        role="dialog"
      >
        <div className="sheet-head">
          <h2 id="share-title">
            {only
              ? onlyKind === "album"
                ? SHARE_ALBUM_TITLE
                : SHARE_PLAYLIST_TITLE
              : SHARE_TITLE}
          </h2>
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
          {only && (
            <p>
              <strong>{only.title}</strong> · {songCount(only.tracks.length)}
            </p>
          )}
          {onAutonomi === 0 ? (
            <p>{NOTHING_TO_SHARE_TEXT}</p>
          ) : (
            <p>
              {songCount(onAutonomi)} on Autonomi
              {local.length > 0 ? `; ${localText(local.length)}` : "."}
            </p>
          )}
          {localInFolder.length > 0 && (
            <>
              <p className="dim">
                {inFolderText(localInFolder.length, canUploadFiles())}
              </p>
              <div className="upload-buttons">
                <button
                  className="pill"
                  disabled={uploadingFirst}
                  onClick={() => {
                    uploadFirst().catch(() => {
  // empty
});
                  }}
                  type="button"
                >
                  Upload them first
                </button>
              </div>
            </>
          )}
          {first && (
            <p className="dim" role="status">
              {"text" in first
                ? first.text
                : uploadingFirstText(first.current, first.total)}
            </p>
          )}
          {(firstFlow.busy || firstFlow.status.state !== "idle") && (
            <UploadState
              upload={firstFlow}
              uploaded={<p>{UPLOADED_FIRST_ONE_TEXT}</p>}
            />
          )}
          <p className="dim">{PUBLIC_NOTE}</p>
          {made && "problem" in made && <p role="alert">{made.problem}</p>}
          {made && !("problem" in made) && (
            <p>{sharedText(made.songs, made.bytes)}</p>
          )}
          <UploadState
            upload={flow}
            uploaded={
              address ? (
                <>
                  <p>
                    Shared at <code>{address}</code>
                  </p>
                  <p className="dim">
                    {sharing ? SHARED_LINK_HELP : SHARED_HELP}
                  </p>
                  <div className="upload-buttons">
                    <button
                      className="pill"
                      onClick={() => copy(address, COPIED_ADDRESS_TEXT)}
                      type="button"
                    >
                      Copy address
                    </button>
                    {sharing ? (
                      <button
                        className="pill primary"
                        onClick={() => shareLink(address)}
                        type="button"
                      >
                        Share
                      </button>
                    ) : (
                      <button
                        className="pill"
                        onClick={() =>
                          copy(`autonomi://${address}`, COPIED_LINK_TEXT)
                        }
                        type="button"
                      >
                        Copy link
                      </button>
                    )}
                    <button
                      className="pill"
                      onClick={() => {
                        saveAntFile(address).catch(() => {
  // empty
});
                      }}
                      type="button"
                    >
                      Save Autonomi file…
                    </button>
                  </div>
                </>
              ) : undefined
            }
          />
          {again && (
            <>
              <p role="alert">{again.text}</p>
              <div className="upload-buttons">
                <button
                  className="pill primary"
                  onClick={() => {
                    writeAgain().catch(() => {
  // empty
});
                  }}
                  type="button"
                >
                  Add again
                </button>
              </div>
            </>
          )}
          {note && <p role="status">{note}</p>}
        </div>
        <div className="sheet-foot">
          <button className="pill ghost" onClick={onClose} type="button">
            Close
          </button>
          {!linkShown && (
            <button
              className="pill primary"
              disabled={!shown || uploading || onAutonomi === 0}
              onClick={() => {
                share().catch(() => {
                  // empty
                });
              }}
              type="button"
            >
              Share
            </button>
          )}
        </div>
      </div>
    </div>
  );
};


export default memo(ShareSheet);
