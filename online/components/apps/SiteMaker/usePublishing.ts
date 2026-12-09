import { basename, extname } from "path";
import { useCallback, useEffect, useRef, useState } from "react";
import { SITE_MAKER_ICON } from "components/apps/AutonomiBrowser/builtInPages";
import {
  APP_NAME,
  type SiteMakerHost,
  type SiteMakerState,
} from "components/apps/SiteMaker/useSiteMaker";
import useAutonomiPriceDialog from "components/system/Dialogs/AutonomiPrice/useAutonomiPriceDialog";
import { useFileSystemActions } from "contexts/fileSystem";
import useAutonomiUploadFlow, {
  type AutonomiUploadFlow,
  CONNECTING_WALLET_TEXT,
} from "hooks/useAutonomiUploadFlow";
import { useCurrentUser } from "hooks/useCurrentUser";
import {
  appPointerKeys,
  newPointerId,
  resolvePointerAddress,
  saveAppPointerVersion,
} from "utils/apps/appPointers";
import { connectFailureText } from "utils/apps/autonomiUpload";
import { addBookmark } from "utils/apps/browserBookmarks";
import {
  recordUploaded,
  refreshSyncRecord,
  syncRecordOf,
} from "utils/apps/fileSync";
import { blake3Hex } from "utils/apps/fileSyncState";
import {
  joinRecord,
  nextRecord,
  type PageRecord,
  pageTitle,
  serializePage,
} from "utils/apps/pageModel";
import { isPrivateUpload } from "utils/apps/uploadedFile";
import { AUTONOMI_OFF_TEXT, autonomiAllowed } from "utils/connections";
import { connectWallet, getCurrentUser } from "utils/wallet";


export const PAGE_POINTER_APP = "os:site-maker";
export const PAGE_CONTENT_TYPE = "text/markdown";

export const PUBLISHED_TEXT = (address: string): string =>
  `Published. Its upgradable address, which always leads to its newest version: ${address}`;
export const NEW_ADDRESS_TEXT =
  "This page's upgradable address is not one your wallet can move: it was published at a new one of yours.";
export const BOOKMARKED_TEXT = "Added to the Autonomi Browser's bookmarks.";
export const NO_WALLET_TEXT =
  "Publishing needs a wallet to pay with: press Upload to Autonomi or Publish, and connect one in the window that opens. Reading a page needs none.";
export const PUBLISH_CANCELLED_TEXT = "Publishing stopped. Nothing was paid.";
export const COPIED_TEXT = "Upgradable address copied.";
export const NOT_COPIED_TEXT =
  "The upgradable address could not be copied: select it and copy it.";

export type PublishingState = {
  busy: boolean;
  cancel: () => void;
  copyLasting: () => void;
  flow: AutonomiUploadFlow;
  note?: string;
  openLasting: () => void;
  openUploaded: () => void;
  publish: () => Promise<void>;
  status?: string;
  upload: () => Promise<void>;
  wallet: string;
};

type Before = { path: string; record?: PageRecord; text: string };

const failureText = (error: unknown): string =>
  error instanceof Error && error.message
    ? error.message
    : "That did not work.";

const isCancelled = (error: unknown, signal: AbortSignal): boolean =>
  signal.aborted || (error instanceof Error && error.name === "AbortError");

const uploadedAddressOf = (path: string): string | undefined => {
  const record = syncRecordOf(path);

  return record && !isPrivateUpload(record) ? record.address : undefined;
};

const usePublishing = (
  state: SiteMakerState,
  onOpen: SiteMakerHost["onOpen"]
): PublishingState => {
  const flow = useAutonomiUploadFlow();
  const askPrice = useAutonomiPriceDialog();
  const fs = useFileSystemActions();
  const wallet = useCurrentUser();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string>();
  const [note, setNote] = useState<string>();
  const abortRef = useRef<AbortController>(undefined);
  const beforeRef = useRef<Before>(undefined);
  const { giveFocusBack, latest, setRecord } = state;
  const flowState = flow.status.state;

  const putBack = useCallback(
    async (before: Before): Promise<void> => {
      await fs
        .writeFile(before.path, Buffer.from(before.text, "utf8"), true)
        .catch(() => false);
      if (latest()?.path === before.path) setRecord(before.record);
    },
    [fs, latest, setRecord]
  );

  useEffect(() => {
    const before = beforeRef.current;

    if (!before) return;

    if (flowState === "cancelled" || flowState === "failed") {
      beforeRef.current = undefined;
      putBack(before).catch(() => {
        // empty
      });
    } else if (flowState === "uploaded") {
      beforeRef.current = undefined;
    }
  }, [flowState, putBack]);

  const bookmark = useCallback(
    (address: string, name: string): boolean => addBookmark({ address, name }),
    []
  );

  const prepare = useCallback(
    async (
      recordFor: (
        record: PageRecord | undefined,
        path: string
      ) => PageRecord | Promise<PageRecord>
    ): Promise<
      | {
          before: Before;
          bytes: Uint8Array<ArrayBuffer>;
          name: string;
          path: string;
        }
      | undefined
    > => {
      let current = latest();

      if (!current) return undefined;
      if (!current.path && !(await state.saveAs())) return undefined;

      current = latest();

      const path = current?.path;

      if (!current || !path) return undefined;

      const before: Before = {
        path,
        record: current.record,
        text: joinRecord(serializePage(current.page), current.record),
      };
      const record = await recordFor(current.record, path);
      const bytes = await state.writeOpen(record);

      return bytes
        ? {
            before,
            bytes,
            name: pageTitle(current.page) || basename(path, extname(path)),
            path,
          }
        : undefined;
    },
    [latest, state]
  );

  const upload = useCallback(async (): Promise<void> => {
    if (busy || flow.busy || flow.held) return;

    setStatus(undefined);
    setNote(undefined);

    const prepared = await prepare((record, path) =>
      nextRecord(record, uploadedAddressOf(path), new Date().toISOString())
    );

    if (!prepared) return;

    const { before, bytes, name, path } = prepared;
    const lasting = latest()?.record?.lasting;

    beforeRef.current = before;
    await flow.start(
      new Blob([bytes], { type: PAGE_CONTENT_TYPE }),
      { contentType: PAGE_CONTENT_TYPE, name: basename(path), path },
      APP_NAME,
      {
        onUploaded: ({ address }) => {
          if (address && bookmark(lasting ?? address, name)) {
            setNote(BOOKMARKED_TEXT);
          }
        },
      }
    );
  }, [bookmark, busy, flow, latest, prepare]);

  const recordVersion = useCallback(
    async (path: string, bytes: Uint8Array, address: string): Promise<void> => {
      const now = Date.now();
      const blake3 = await blake3Hex(bytes);

      await recordUploaded({
        address,
        blake3,
        contentType: PAGE_CONTENT_TYPE,
        mtimeMs: now,
        name: basename(path),
        path,
        size: bytes.length,
        uploadedAt: now,
      }).catch(() => false);

      let stats: { mtimeMs: number; size: number } | undefined;

      try {
        stats = await fs.stat(path);
      } catch {
        // empty
      }

      if (stats && stats.size === bytes.length) {
        await refreshSyncRecord(path, {
          blake3,
          mtimeMs: stats.mtimeMs,
          size: stats.size,
        }).catch(() => false);
      }
    },
    [fs]
  );

  const publish = useCallback(async (): Promise<void> => {
    if (busy || flow.busy || !latest()) return;

    flow.reset();

    if (!autonomiAllowed()) {
      setStatus(AUTONOMI_OFF_TEXT);
      return;
    }

    const controller = new AbortController();

    abortRef.current = controller;
    setBusy(true);
    setStatus(undefined);
    setNote(undefined);

    if (!getCurrentUser()) {
      setStatus(CONNECTING_WALLET_TEXT);

      try {
        await connectWallet("payment");
      } catch (error) {
        setStatus(connectFailureText(error));
        setBusy(false);
        return;
      }
    }

    let before: Before | undefined;

    try {
      const record = latest()?.record;
      let id = record?.id ?? newPointerId();
      let keys = await appPointerKeys(PAGE_POINTER_APP, id, setStatus);
      let lasting = keys.pointerAddress;

      keys.ownerSeed.fill(0);

      const another = Boolean(record?.lasting && record.lasting !== lasting);

      if (another) {
        id = newPointerId();
        keys = await appPointerKeys(PAGE_POINTER_APP, id, setStatus);
        lasting = keys.pointerAddress;
        keys.ownerSeed.fill(0);
      }

      const prepared = await prepare(async (current, path) =>
        nextRecord(
          current,
          another
            ? undefined
            : (uploadedAddressOf(path) ??
                (await resolvePointerAddress(lasting, controller.signal))),
          new Date().toISOString(),
          { address: lasting, id }
        )
      );

      if (!prepared) {
        setBusy(false);
        return;
      }

      const { bytes, name, path } = prepared;

      before = prepared.before;

      const saved = await saveAppPointerVersion({
        appId: PAGE_POINTER_APP,
        appName: APP_NAME,
        bytes,
        confirm: (question) =>
          askPrice(
            {
              appName: APP_NAME,
              cost: question.total,
              name: basename(path),
              size: bytes.length,
            },
            controller.signal,
            SITE_MAKER_ICON,
            () => giveFocusBack()
          ),
        contentType: PAGE_CONTENT_TYPE,
        id,
        name: basename(path),
        onStatus: setStatus,
        signal: controller.signal,
      });

      await recordVersion(path, bytes, saved.address);

      const added = bookmark(saved.pointer, name);

      setStatus(
        `${another ? `${NEW_ADDRESS_TEXT} ` : ""}${PUBLISHED_TEXT(saved.pointer)}${added ? ` ${BOOKMARKED_TEXT}` : ""}`
      );
    } catch (error) {
      if (before) await putBack(before);
      setStatus(
        isCancelled(error, controller.signal)
          ? PUBLISH_CANCELLED_TEXT
          : failureText(error)
      );
    }

    setBusy(false);
  }, [
    askPrice,
    bookmark,
    busy,
    flow,
    giveFocusBack,
    latest,
    prepare,
    putBack,
    recordVersion,
  ]);

  const copyLasting = useCallback((): void => {
    const lasting = latest()?.record?.lasting;

    if (!lasting) return;

    navigator.clipboard
      .writeText(lasting)
      .then(() => setStatus(COPIED_TEXT))
      .catch(() => setStatus(NOT_COPIED_TEXT));
  }, [latest]);

  const openLasting = useCallback((): void => {
    const lasting = latest()?.record?.lasting;

    if (!lasting) return;

    onOpen(lasting, state.title || undefined);
  }, [latest, onOpen, state.title]);

  const openUploaded = useCallback((): void => {
    const { status: uploaded } = flow;

    if (uploaded.state === "uploaded" && uploaded.dataMap === undefined) {
      onOpen(uploaded.address, state.title || undefined);
    }
  }, [flow, onOpen, state.title]);

  const cancel = useCallback((): void => abortRef.current?.abort(), []);

  return {
    busy,
    cancel,
    copyLasting,
    flow,
    note,
    openLasting,
    openUploaded,
    publish,
    status,
    upload,
    wallet,
  };
};

export default usePublishing;
