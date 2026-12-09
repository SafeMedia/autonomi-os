import { basename, dirname, join } from "path";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { serializeCatalog } from "components/apps/CatalogCrafter/kinds";
import { type CatalogCrafterState } from "components/apps/CatalogCrafter/useCatalogCrafter";
import useAutonomiPriceDialog from "components/system/Dialogs/AutonomiPrice/useAutonomiPriceDialog";
import useFilePicker from "components/system/Dialogs/FilePicker/useFilePicker";
import { useFileSystemActions } from "contexts/fileSystem";
import processDirectory from "contexts/process/directory";
import {
  appPointerKeys,
  newPointerId,
  saveAppPointerVersion,
} from "utils/apps/appPointers";
import {
  type Lasting,
  lastingOf,
  withLasting,
} from "utils/apps/catalogLasting";
import { syncRecordOf } from "utils/apps/fileSync";
import {
  acceptChanges,
  checkFollowedCatalog,
  type CheckOutcome,
  followAgain,
  followCatalog,
  type FollowedCatalog,
  followedCatalogs,
  GONE_TEXT,
  olderVersions,
  recordVersionFile,
  resolveChangedHere,
  serverFollowedCatalogs,
  stayOnCurrent,
  stayOnVersion,
  subscribeFollowedCatalogs,
  unfollowCatalog,
  UNKNOWN_VERSION,
} from "utils/apps/followedCatalogs";
import { readPointerState } from "utils/apps/listPointer";
import { AUTONOMI_OFF_TEXT, autonomiAllowed } from "utils/connections";
import { connectWallet, getCurrentUser } from "utils/wallet";


export const CATALOG_POINTER_APP = "os:catalog-crafter";
const CRAFTER_NAME = "Catalog Crafter";

export const PUBLISHED_TEXT = (address: string): string =>
  `Published. Its lasting address, which always leads to its newest version: ${address}`;
export const FOLLOWED_NO_PUBLISH_TEXT =
  "This catalog is followed from its publisher: to publish a catalog of your own from it, save it as another file first.";
export const NEW_ADDRESS_TEXT =
  "This catalog's lasting address belongs to another wallet: it was published at a new one of yours.";
export const SAVE_FIRST_TEXT = "Save or undo your changes first.";

const OUTCOME_TEXT: Readonly<Record<CheckOutcome, string>> = {
  applied: "Updated to the newest version.",
  changedHere:
    "A new version is out, but this file was changed here: choose below what to do with it.",
  current: "This is the newest version.",
  failed: "",
  held: "Updated to the newest version: what changed in items listed before waits for you below.",
  newer:
    "A newer version is out: you stay on this one until you follow the publisher again.",
  off: AUTONOMI_OFF_TEXT,
};

export type LastingState = {
  accept: (ids?: string[]) => Promise<void>;
  busy: boolean;
  cancel: () => void;
  check: () => Promise<void>;
  copyAddress: () => void;
  follow: () => Promise<void>;
  followed?: FollowedCatalog;
  followPublisher: () => Promise<void>;
  lasting?: Lasting;
  publish: () => Promise<void>;
  resolve: (choice: "keep" | "replace" | "saveAs") => Promise<void>;
  showOlder: () => Promise<void>;
  status?: string;
  stay: () => void;
  takeVersion: (address: string) => Promise<void>;
  unfollow: () => void;
};

const outcomeText = (target: string, outcome: CheckOutcome): string =>
  outcome === "failed"
    ? (followedCatalogs().find((record) => record.path === target)?.problem ??
      "")
    : OUTCOME_TEXT[outcome];

const failureText = (error: unknown): string =>
  error instanceof Error && error.message
    ? error.message
    : "That did not work.";

const useLasting = (state: CatalogCrafterState): LastingState => {
  const { open } = state;
  const records = useSyncExternalStore(
    subscribeFollowedCatalogs,
    followedCatalogs,
    serverFollowedCatalogs
  );
  const { readFile, writeFile } = useFileSystemActions();
  const askPrice = useAutonomiPriceDialog();
  const pickFile = useFilePicker();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string>();
  const abortRef = useRef<AbortController>(undefined);
  const path = open?.path;
  const followed = records.find((record) => record.path === path);
  const lasting = open ? lastingOf(open.catalog.rest) : undefined;
  const written = followed?.written;
  const shownWritten = useRef(written);

  useEffect(() => {
    const before = shownWritten.current;

    shownWritten.current = written;

    if (path && written && before && before !== written && !open?.dirty) {
      state.openCatalog(path).catch(() => {
        // empty
      });
    }
  }, [open?.dirty, path, state, written]);

  const run = async (
    action: (signal: AbortSignal) => Promise<string>,
    { needsNetwork = true, reload = true } = {}
  ): Promise<void> => {
    if (!open || busy) return;
    if (open.dirty) {
      setStatus(SAVE_FIRST_TEXT);
      return;
    }
    if (needsNetwork && !autonomiAllowed()) {
      setStatus(AUTONOMI_OFF_TEXT);
      return;
    }

    const controller = new AbortController();

    abortRef.current = controller;
    setBusy(true);
    setStatus(undefined);

    try {
      setStatus((await action(controller.signal)) || undefined);
      if (reload) await state.openCatalog(open.path);
    } catch (error) {
      setStatus(controller.signal.aborted ? "Stopped." : failureText(error));
    }

    setBusy(false);
  };

  const publish = (): Promise<void> =>
    run(async (signal) => {
      if (!open) return "";
      if (followed) return FOLLOWED_NO_PUBLISH_TEXT;
      if (!getCurrentUser()) await connectWallet("payment");

      let id = lasting?.id ?? newPointerId();
      let keys = await appPointerKeys(CATALOG_POINTER_APP, id, setStatus);
      let address = keys.pointerAddress;

      keys.ownerSeed.fill(0);

      const another = Boolean(lasting && lasting.address !== address);

      if (another) {
        id = newPointerId();
        keys = await appPointerKeys(CATALOG_POINTER_APP, id, setStatus);
        address = keys.pointerAddress;
        keys.ownerSeed.fill(0);
      }

      const served = another
        ? undefined
        : await readPointerState(address, { signal });
      const text = serializeCatalog(
        withLasting(open.catalog, {
          address,
          id,
          ...(served && { previous: served.target }),
          published: new Date().toISOString(),
        })
      );
      const bytes = Uint8Array.from(Buffer.from(text, "utf8"));

      if (!(await writeFile(open.path, Buffer.from(bytes), true))) {
        throw new Error("The catalog's file could not be written.");
      }

      const saved = await saveAppPointerVersion({
        appId: CATALOG_POINTER_APP,
        appName: CRAFTER_NAME,
        bytes,
        confirm: (question) =>
          askPrice(
            {
              appName: CRAFTER_NAME,
              cost: question.total,
              name: basename(open.path),
              size: bytes.length,
            },
            signal,
            processDirectory.CatalogCrafter?.icon
          ),
        contentType: "application/json",
        id,
        name: basename(open.path),
        onStatus: setStatus,
        signal,
      });

      await recordVersionFile(open.path, bytes, saved.address);

      return another
        ? `${NEW_ADDRESS_TEXT} ${PUBLISHED_TEXT(saved.pointer)}`
        : PUBLISHED_TEXT(saved.pointer);
    });

  const follow = (): Promise<void> =>
    run(async (signal) => {
      if (!open || !lasting) return "";

      const served = await readPointerState(lasting.address, { signal });

      if (!served) return GONE_TEXT;

      const bytes = new Uint8Array(await readFile(open.path));

      await followCatalog({
        bytes,
        catalog: open.catalog,
        path: open.path,
        pointer: lasting.address,
        state: {
          counter: "0",
          target: syncRecordOf(open.path)?.address ?? UNKNOWN_VERSION,
        },
      });

      return outcomeText(
        open.path,
        await checkFollowedCatalog(open.path, { signal })
      );
    });

  const check = (): Promise<void> =>
    run(async (signal) =>
      path
        ? outcomeText(path, await checkFollowedCatalog(path, { signal }))
        : ""
    );

  const accept = (ids?: string[]): Promise<void> =>
    run(async (signal) => {
      if (!path) return "";
      await acceptChanges(path, { ids, signal });

      return "Accepted: those items have their new files now.";
    });

  const takeVersion = (address: string): Promise<void> =>
    run(async (signal) => {
      if (!path) return "";
      await stayOnVersion(path, address, { signal });

      return "This version is in the file now, and stayed on until you follow the publisher again.";
    });

  const followPublisher = (): Promise<void> =>
    run(async (signal) =>
      path ? outcomeText(path, await followAgain(path, { signal })) : ""
    );

  const resolve = (choice: "keep" | "replace" | "saveAs"): Promise<void> =>
    run(
      async (signal) => {
        if (!path) return "";
        if (choice !== "saveAs") {
          await resolveChangedHere(path, { kind: choice }, { signal });

          return choice === "keep"
            ? "Kept as it is: that version is passed over."
            : "Replaced with the new version.";
        }

        const [target] =
          (await pickFile({
            defaultName: `${basename(path, ".json")} (new).json`,
            directory: dirname(path),
            mode: "save",
            title: "Save the new version as",
            types: [".json"],
          })) ?? [];

        if (!target || target === path) return "";

        await resolveChangedHere(
          path,
          { kind: "saveAs", path: join(dirname(target), basename(target)) },
          { signal }
        );
        await state.refresh();
        await state.openCatalog(target);

        return "The new version is saved as another file, followed there; this one stays as you changed it.";
      },
      { reload: false }
    );

  const showOlder = (): Promise<void> =>
    run(
      async (signal) => {
        if (!path) return "";

        const found = await olderVersions(path, { signal });

        return found.length === 0
          ? "No version before this one is named."
          : `${found.length} ${found.length === 1 ? "version" : "versions"} before this one found.`;
      },
      { reload: false }
    );

  const stay = (): void => {
    if (path) {
      stayOnCurrent(path);
      setStatus(
        "Staying on this version until you follow the publisher again."
      );
    }
  };

  const unfollow = (): void => {
    if (path) {
      unfollowCatalog(path);
      setStatus("No longer followed: the file stays as it is.");
    }
  };

  const copyAddress = (): void => {
    if (lasting) {
      navigator.clipboard
        .writeText(lasting.address)
        .then(() => setStatus("Lasting address copied."))
        .catch(() => setStatus("The lasting address could not be copied."));
    }
  };

  return {
    accept,
    busy,
    cancel: () => abortRef.current?.abort(),
    check,
    copyAddress,
    follow,
    followed,
    followPublisher,
    lasting,
    publish,
    resolve,
    showOlder,
    status,
    stay,
    takeVersion,
    unfollow,
  };
};

export default useLasting;
