import {
  memo,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { type Catalog, sourceKey } from "apps/autotube/catalog";
import { folderPictureDataUrl, relativeIn } from "apps/autotube/folder";
import { getFormattedSize } from "apps/autotube/format";
import { sharedFileName, videosText } from "apps/autotube/functions";
import { CloseIcon } from "apps/autotube/icons";
import {
  canUploadFiles,
  copyText,
  mayShare,
  notSharedText,
  openShare,
  os,
  pickSave,
} from "apps/autotube/os";
import { pendingPlace } from "apps/autotube/pendingUploads";
import {
  byteLength,
  SHARED_CONTENT_TYPE,
  sharedCatalog,
  withShare,
} from "apps/autotube/share";
import { moveToAddress, videoTypeOfName } from "apps/autotube/upload";
import UploadState from "apps/autotube/UploadState";
import { type CatalogHandle } from "apps/autotube/useCatalog";
import useUpload, {
  isWritten,
  type UploadFileJob,
  type UploadWrite,
} from "apps/autotube/useUpload";


export const SHARE_TITLE = "Share on Autonomi";
export const SHARED_TEXT =
  "Shared. A friend opens it from its link, or by this address: in AutoTube (Settings, Load from Autonomi address…) or in the Autonomi Browser.";
export const SHARE_LINK_HELP =
  "Get a link that opens this catalog in AutoTube, in the OS's Share window";
export const NOTHING_TO_SHARE_TEXT =
  "Nothing to share yet: no video of this catalog is on Autonomi.";
export const COPY_REFUSED_TEXT =
  "Copying was refused: select the address and copy it.";
export const ANT_NOT_SAVED_TEXT = "The Autonomi file could not be saved.";

export const playlistsText = (count: number): string =>
  `${count} ${count === 1 ? "playlist" : "playlists"}`;

export const localText = (count: number): string =>
  count === 1
    ? "1 video is a file of this OS, not on Autonomi: it is left out of what is shared."
    : `${count} videos are files of this OS, not on Autonomi: they are left out of what is shared.`;
export const fromPageText = (count: number, all: boolean): string => {
  const how =
    count === 1
      ? "upload it from its page first (Upload to Autonomi) to share it"
      : "upload each from its page first (Upload to Autonomi) to share them";

  if (all) return `${how[0].toUpperCase()}${how.slice(1)}.`;

  return count === 1
    ? `The one not in AutoTube's folder: ${how}.`
    : `The ${count} not in AutoTube's folder: ${how}.`;
};

export const inFolderText = (count: number, together = false): string =>
  count === 1
    ? "It is in AutoTube's folder: Upload it first uploads it (the OS asks its price), then it is shared too."
    : `${count} of them are in AutoTube's folder: Upload them first uploads ${
        together
          ? "them together (the OS asks one price for all of them)"
          : "each (the OS asks the price of each)"
      }, then they are shared too.`;
export const uploadingFirstText = (current: number, total: number): string =>
  `Uploading ${current} of ${total}…`;
export const uploadingTogetherText = (total: number): string =>
  `Uploading ${videosText(total)} together, for one price…`;
export const cancelledTogetherText = (total: number): string =>
  `0 of ${total} uploaded: the price was cancelled, and nothing was paid.`;
export const uploadedFirstText = (uploaded: number, total: number): string =>
  uploaded === total
    ? `${total} of ${total} uploaded; none left in the folder: Share shares them too.`
    : `${uploaded} of ${total} uploaded; ${total - uploaded} left in the folder.`;

const ORDINALS = [
  "first",
  "second",
  "third",
  "fourth",
  "fifth",
  "sixth",
  "seventh",
  "eighth",
  "ninth",
  "tenth",
];

const ordinal = (place: number): string => {
  if (place <= ORDINALS.length) return ORDINALS[place - 1];

  const tens = place % 100;
  const last = place % 10;
  const suffix =
    tens >= 11 && tens <= 13 ? "th" : (["th", "st", "nd", "rd"][last] ?? "th");

  return `${place}${suffix}`;
};

export const cancelledFirstText = (
  uploaded: number,
  paid: number,
  total: number,
  place: number
): string =>
  paid > 0
    ? `${uploaded} of ${total} uploaded and paid; the ${ordinal(place)} was cancelled.`
    : `${uploaded} of ${total} uploaded; the ${ordinal(place)} was cancelled: nothing was paid.`;
export const notReadFirstText = (title: string): string =>
  `${title} could not be read from the folder: it is not there any more, or the OS refused it.`;
export const notMovedFirstText = (title: string, problem: string): string =>
  `${title} is uploaded, but its entry could not be moved to its address: ${problem.replace(/\.$/, "")}.`;
export const shareNotKeptText = (problem: string): string =>
  `It is shared, but the catalog could not keep it among its shares: ${problem.replace(/\.$/, "")}.`;

export const sizeText = (bytes: number, videos: number): string =>
  `The catalog to share is ${getFormattedSize(bytes)}, with ${videosText(videos)}.`;

const NO_EMBED = (): Promise<undefined> => Promise.resolve(undefined);

const problemOf = (write: UploadWrite): string =>
  "problem" in write && typeof write.problem === "string"
    ? write.problem
    : "the catalog could not be written";

type AgainWrite = {
  change: (current: Catalog) => Catalog;
  of: "first" | "share";
  settle: () => void;
  text: string;
};

type ShareSheetProps = {
  catalog: CatalogHandle;
  onClose: () => void;
};

const ShareSheet: FC<ShareSheetProps> = ({ catalog, onClose }) => {
  const flow = useUpload();
  const firstFlow = useUpload();
  const id = useId();
  const sheetRef = useRef<HTMLDivElement>(null);
  const mountedRef = useRef(false);
  const [made, setMade] = useState<
    | { bytes: number; text: string; title?: string; videos: number }
    | { problem: string }
  >();
  const [note, setNote] = useState<string>();
  const shown = catalog.catalog;
  const local = useMemo(
    () => shown?.videos.filter(({ source }) => "path" in source) ?? [],
    [shown]
  );
  const onAutonomi = (shown?.videos.length ?? 0) - local.length;
  const { folder } = catalog;
  const localInFolder = useMemo(
    () =>
      local.filter(
        ({ source }) =>
          "path" in source && relativeIn(folder, source.path) !== undefined
      ),
    [folder, local]
  );
  const [first, setFirst] = useState<
    { current: number; total: number } | { text: string }
  >();
  const [again, setAgain] = useState<AgainWrite>();
  const name = sharedFileName(
    shown?.title ?? (catalog.name ?? "").replace(/\.json$/i, "")
  );
  const uploading = flow.busy || flow.retained || firstFlow.busy;
  const uploadingFirst = firstFlow.busy || firstFlow.retained || flow.busy;

  useEffect(() => {
    mountedRef.current = true;
    sheetRef.current?.focus({ preventScroll: true });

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
      folder ? folderPictureDataUrl : NO_EMBED
    );

    if (!mountedRef.current) return;

    if ("problem" in shared) {
      setMade({ problem: shared.problem });
      return;
    }

    const bytes = new TextEncoder().encode(shared.text);

    setMade({
      bytes: byteLength(shared.text),
      text: shared.text,
      title: shared.catalog.title,
      videos: shared.catalog.videos.length,
    });
    const place = pendingPlace(catalog);

    await flow.start(
      {
        bytes: new Uint8Array(bytes).buffer,
        contentType: SHARED_CONTENT_TYPE,
        name,
      },
      async ({ address }) => {
        const keep = (current: Catalog): Catalog =>
          withShare(current, { address, at: new Date().toISOString() });
        const kept = await change(keep);

        if (!isWritten(kept) && mountedRef.current) {
          setAgain({
            change: keep,
            of: "share",
            settle: flow.entryWritten,
            text: shareNotKeptText(problemOf(kept)),
          });
        }

        return kept;
      },
      place && { ...place, kind: "share" }
    );
  }, [catalog, flow, folder, name, onAutonomi, shown, uploading]);

  const uploadTogether = useCallback(async (): Promise<void> => {
    if (!folder) return;

    const { change } = catalog;
    const total = localInFolder.length;
    const stop = (text: string): void => {
      if (mountedRef.current) setFirst({ text });
    };
    const videos = localInFolder.map((video) => {
      const relative =
        relativeIn(folder, "path" in video.source ? video.source.path : "") ??
        "";

      return {
        contentType:
          video.contentType ??
          videoTypeOfName(relative) ??
          "application/octet-stream",
        key: sourceKey(video.source),
        relative,
        video,
      };
    });
    const place = pendingPlace(catalog);
    const jobs: UploadFileJob[] = [];

    setFirst({ text: uploadingTogetherText(total) });

    for (const { contentType, key, relative, video } of videos) {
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
        stop(`${uploadedFirstText(0, total)} ${notReadFirstText(video.title)}`);

        return;
      }
    }

    const unmoved: {
      move: (current: Catalog) => Catalog;
      title: string;
      write: UploadWrite;
    }[] = [];
    const endings = await firstFlow.startFiles(
      jobs,
      async (index, { address, size }) => {
        const { contentType, key, video } = videos[index];
        const move = moveToAddress(key, address, contentType, size);
        const write = await change(move);

        if (!isWritten(write)) {
          unmoved.push({ move, title: video.title, write });
        }

        return write;
      }
    );

    if (endings.length === 0) return;
    if (unmoved.length > 0 && mountedRef.current) {
      const [{ title, write }] = unmoved;

      setAgain({
        change: (current) =>
          unmoved.reduce((next, { move }) => move(next), current),
        of: "first",
        settle: firstFlow.entryWritten,
        text: notMovedFirstText(title, problemOf(write)),
      });
    }

    const uploaded = endings.filter(({ state }) => state === "uploaded").length;
    const failed =
      uploaded > 0
        ? endings.find(({ state }) => state === "failed")
        : undefined;

    stop(
      endings.every(({ state }) => state === "cancelled")
        ? cancelledTogetherText(total)
        : [
            uploadedFirstText(uploaded, total),
            failed && "text" in failed ? failed.text : "",
          ]
            .filter(Boolean)
            .join(" ")
    );
  }, [catalog, firstFlow, folder, localInFolder]);

  const uploadFirst = useCallback(async (): Promise<void> => {
    if (!folder || uploadingFirst || localInFolder.length === 0) return;

    const { change } = catalog;
    const total = localInFolder.length;
    const count = { paid: 0, uploaded: 0 };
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

    for (const [index, video] of localInFolder.entries()) {
      const path = "path" in video.source ? video.source.path : "";
      const relative = relativeIn(folder, path) ?? "";
      const key = sourceKey(video.source);
      const contentType =
        video.contentType ??
        videoTypeOfName(relative) ??
        "application/octet-stream";
      const result: { uploaded: boolean; write?: UploadWrite } = {
        uploaded: false,
      };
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
        stop(
          `${uploadedFirstText(count.uploaded, total)} ${notReadFirstText(video.title)}`
        );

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
          result.uploaded = true;
          result.write = await change(move(address, size));

          if (!isWritten(result.write) && mountedRef.current) {
            setAgain({
              change: move(address, size),
              of: "first",
              settle: firstFlow.entryWritten,
              text: notMovedFirstText(video.title, problemOf(result.write)),
            });
          }

          return result.write;
        },
        place && { ...place, contentType, key, kind: "move" }
      );

      if (ending.state === "uploaded") {
        count.uploaded += 1;
        if (!ending.known) count.paid += 1;
      }

      if (ending.state !== "uploaded" || !isWritten(result.write)) {
        stop(
          ending.state === "cancelled"
            ? cancelledFirstText(count.uploaded, count.paid, total, index + 1)
            : uploadedFirstText(count.uploaded, total)
        );

        return;
      }
    }

    stop(uploadedFirstText(count.uploaded, total));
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
    const title = made && !("problem" in made) ? made.title : undefined;

    setNote(undefined);
    openShare({
      playlist: address,
      ...(title !== undefined && { title }),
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
  const linkShown = mayShare() && address !== undefined;
  const againBlock = again && (
    <>
      <p role="alert">{again.text}</p>
      <div className="upload-buttons">
        <button className="pill primary" onClick={writeAgain} type="button">
          Add again
        </button>
      </div>
    </>
  );

  return (
    <div className="scrim">
      <div
        ref={sheetRef}
        aria-labelledby={`${id}-title`}
        aria-modal="true"
        className="sheet"
        role="dialog"
        tabIndex={-1}
      >
        <header className="sheet-header">
          <h2 className="section-title" id={`${id}-title`}>
            {SHARE_TITLE}
          </h2>
          <button
            aria-label="Close"
            className="icon-button"
            onClick={onClose}
            title="Close"
            type="button"
          >
            <CloseIcon />
          </button>
        </header>
        <dl aria-label="What is shared" className="share-list">
          <dt>Title</dt>
          <dd>{shown?.title ?? "No title"}</dd>
          <dt>Videos</dt>
          <dd>{videosText(onAutonomi)}</dd>
          <dt>Playlists</dt>
          <dd>{playlistsText(shown?.playlists.length ?? 0)}</dd>
        </dl>
        {local.length > 0 && (
          <div
            aria-label="Files of this OS"
            className="share-local"
            role="group"
          >
            <p role="alert">{localText(local.length)}</p>
            {local.length > localInFolder.length && (
              <p>
                {fromPageText(
                  local.length - localInFolder.length,
                  localInFolder.length === 0
                )}
              </p>
            )}
            <ul>
              {local.map(({ id: videoId, title }) => (
                <li key={videoId}>{title}</li>
              ))}
            </ul>
            {localInFolder.length > 0 && (
              <>
                <p>{inFolderText(localInFolder.length, canUploadFiles())}</p>
                <div className="sheet-buttons">
                  <button
                    className="pill"
                    disabled={uploadingFirst}
                    onClick={uploadFirst}
                    type="button"
                  >
                    {localInFolder.length === 1
                      ? "Upload it first"
                      : "Upload them first"}
                  </button>
                </div>
              </>
            )}
          </div>
        )}
        <div
          aria-label="Upload them first"
          className="first-status"
          role="status"
        >
          {first && (
            <p className="note">
              {"text" in first
                ? first.text
                : uploadingFirstText(first.current, first.total)}
            </p>
          )}
          {
}
          {(firstFlow.busy ||
            firstFlow.status.state === "failed" ||
            firstFlow.status.state === "retained") && (
            <UploadState upload={firstFlow} uploaded={undefined} />
          )}
          {again?.of === "first" && againBlock}
        </div>
        {onAutonomi === 0 && <p className="note">{NOTHING_TO_SHARE_TEXT}</p>}
        {!linkShown && (
          <div className="sheet-buttons end">
            <button
              className="pill primary"
              disabled={!shown || onAutonomi === 0 || uploading}
              onClick={share}
              title="Upload the catalog as a public file on Autonomi, and get its address"
              type="button"
            >
              Share
            </button>
          </div>
        )}
        {made && (
          <p
            className={"problem" in made ? "sheet-problem" : "note"}
            role="status"
          >
            {"problem" in made
              ? `It cannot be shared: ${made.problem}`
              : sizeText(made.bytes, made.videos)}
          </p>
        )}
        <div className="upload-status" role="status">
          <UploadState
            upload={flow}
            uploaded={
              address && (
                <>
                  <p>{SHARED_TEXT}</p>
                  <p className="share-address">{address}</p>
                  <div className="upload-buttons">
                    <button
                      className="pill"
                      onClick={() => copy(address, "Address copied.")}
                      type="button"
                    >
                      Copy
                    </button>
                    {linkShown ? (
                      <button
                        className="pill"
                        onClick={() => shareLink(address)}
                        title={SHARE_LINK_HELP}
                        type="button"
                      >
                        Share
                      </button>
                    ) : (
                      <button
                        className="pill"
                        onClick={() =>
                          copy(`autonomi://${address}`, "Share link copied.")
                        }
                        type="button"
                      >
                        Copy share link
                      </button>
                    )}
                    <button
                      className="pill"
                      onClick={() => saveAntFile(address)}
                      type="button"
                    >
                      Save Autonomi file
                    </button>
                  </div>
                  {note && <p className="note">{note}</p>}
                </>
              )
            }
          />
          {again?.of === "share" && againBlock}
        </div>
      </div>
    </div>
  );
};

export default memo(ShareSheet);
