import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import useOpenRestoreFiles from "components/apps/RestoreFiles/useOpenRestoreFiles";
import { showNotice } from "components/system/Notices/functions";
import {
  closeSnapshotDialog,
  openedFromWelcome,
  serverSnapshotDialogOpen,
  snapshotDialogOpen,
  subscribeSnapshotDialog,
} from "components/system/SnapshotDialog/snapshotDialogStore";
import { showWelcomeNow } from "components/system/WelcomeDialog/welcomeStore";
import { Button } from "components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "components/ui/dialog";
import { Input } from "components/ui/input";
import { useFileSystemActions, useRootFs } from "contexts/fileSystem";
import { useCurrentUser } from "hooks/useCurrentUser";
import {
  clearFiles,
  type ClearPlan,
  planClear,
} from "utils/apps/clearForSnapshot";
import { syncSnapshot } from "utils/apps/fileSync";
import {
  loadedText,
  LOADING_TEXT,
  loadPublicSnapshot,
} from "utils/apps/publicSnapshot";
import {
  findBackedUpList,
  openPrivateSnapshot,
  type RestoreList,
  restoreSnapshot,
  serverRestoreSnapshot,
  showRestoreList,
  subscribeRestore,
} from "utils/apps/restoreList";


export const SNAPSHOT_TITLE = "Your OS snapshot";
export const NOT_CLEARED_NOTICE_ID = "snapshot-not-cleared";
export const LOOKING_TEXT =
  "Looking for the OS snapshot kept with your wallet. Your wallet asks you to sign a message: it costs nothing and sends nothing.";
export const NO_WALLET_TEXT =
  "No wallet is connected: load an OS snapshot by its address below, or connect a wallet to look for the one kept with it.";
export const DOWNLOAD_LABEL = "Download my OS snapshot";

const SPINNER_STYLE: React.CSSProperties = {
  animation: "autonomi-os-spin 0.8s linear infinite",
  border: "2px solid rgb(255 255 255 / 25%)",
  borderRadius: "50%",
  borderTopColor: "#22d3ee",
  display: "inline-block",
  flexShrink: 0,
  height: 16,
  width: 16,
};

const Spinner: FC = () => (
  <>
    <style>
      {"@keyframes autonomi-os-spin { to { transform: rotate(360deg); } }"}
    </style>
    <span style={SPINNER_STYLE} aria-hidden />
  </>
);
export const LOAD_LABEL = "Load existing OS snapshot";
export const REPLACE_LABEL = "Replace this OS";
export const ADD_LABEL = "Add to this OS";
const countOf = (count: number, one: string, many: string): string =>
  `${count} ${count === 1 ? one : many}`;
export const CHOOSE_TEXT = (files: number, apps = 0): string => {
  const listed =
    apps > 0
      ? `${countOf(files, "file", "files")} and ${countOf(apps, "app", "apps")}`
      : countOf(files, "file", "files");
  const offered =
    apps > 0
      ? ` Either way, Restore files then offers ${apps === 1 ? "its app" : "its apps"} to install again, with ${apps === 1 ? "its" : "their"} settings.`
      : "";

  return `The snapshot lists ${listed}. Replace this OS clears your files first, so the OS holds the snapshot alone; Add to this OS restores it among the files you have.${offered}`;
};
export const LOOKING_AT_FILES_TEXT = "Looking at your files…";
export const DELETE_LABEL = "Delete and replace";
export const BACK_LABEL = "Back";
export const replaceQuestionText = ({ files, localOnly }: ClearPlan): string =>
  localOnly.length > 0
    ? `Replacing deletes ${files.length} of your files from this OS. ${localOnly.length} of them ${localOnly.length === 1 ? "is" : "are"} only in this browser (never uploaded to Autonomi, or changed since) and will be lost for good. Upload ${localOnly.length === 1 ? "it" : "them"} first if you want to keep ${localOnly.length === 1 ? "it" : "them"}.`
    : `Replacing deletes ${files.length} of your files from this OS. Each is on Autonomi as it is, so the OS snapshot of your wallet can bring ${files.length === 1 ? "it" : "them"} back.`;
export const notClearedText = (failed: number): string =>
  `${failed} ${failed === 1 ? "file" : "files"} could not be deleted and ${failed === 1 ? "stays" : "stay"} beside the snapshot's.`;
export const LOAD_HELP =
  "Or load an OS snapshot anyone made, by the Autonomi address of its file or of its pointer.";

const dateText = (at: number): string =>
  new Date(at).toLocaleDateString("en-US", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

type Stage =
  | { kind: "asking"; list: RestoreList; plan: ClearPlan }
  | { kind: "choosing"; list: RestoreList }
  | { kind: "clearing" }
  | { kind: "planning" };

type Look =
  | { list: RestoreList; status: "found" }
  | { status: "failed" | "none"; text: string }
  | { status: "looking" };

export const SnapshotDialog = (): React.ReactElement => {
  const open = useSyncExternalStore(
    subscribeSnapshotDialog,
    snapshotDialogOpen,
    serverSnapshotDialogOpen
  );
  const wallet = useCurrentUser();
  const openRestoreFiles = useOpenRestoreFiles();
  const [look, setLook] = useState<Look>();
  const [address, setAddress] = useState("");
  const [loading, setLoading] = useState(false);
  const [loadText, setLoadText] = useState("");
  const lookedFor = useRef("");
  const { text: stepText } = useSyncExternalStore(
    subscribeRestore,
    restoreSnapshot,
    serverRestoreSnapshot
  );
  const fs = useFileSystemActions();
  const rootFs = useRootFs();
  const [stage, setStage] = useState<Stage>();
  const looks = useRef(0);
  const lookUnderWay = useRef(0);
  const handedOver = useRef<{ list: RestoreList; look: number }>(undefined);

  useEffect(() => {
    if (!open || !wallet || lookedFor.current === wallet) return;

    lookedFor.current = wallet;
    looks.current += 1;

    const number = looks.current;

    lookUnderWay.current = number;
    queueMicrotask(() => setLook({ status: "looking" }));
    findBackedUpList().then((end) => {
      if (lookUnderWay.current === number) lookUnderWay.current = 0;
      if (end.status === "found" && handedOver.current?.look === number) {
        showRestoreList(handedOver.current.list);
      }
      if (end.status === "found") setLook({ list: end.list, status: "found" });
      else if (end.status !== "busy") {
        setLook({
          status: end.status === "none" ? "none" : "failed",
          text: end.text,
        });
      }
    });
  }, [open, wallet]);

  const close = (): void => {
    closeSnapshotDialog();
    lookedFor.current = "";
    setLook(undefined);
    setLoadText("");
    setStage(undefined);
  };

  const notNow = (): void => {
    const back = openedFromWelcome();

    close();
    if (back) showWelcomeNow();
  };

  const restore = (list: RestoreList): void => {
    showRestoreList(list);
    handedOver.current = { list, look: lookUnderWay.current };
    openRestoreFiles();
    close();
  };

  const download = (): void => {
    if (look?.status === "found") {
      setStage({ kind: "choosing", list: look.list });
    }
  };

  const clearAndRestore = async (
    plan: ClearPlan,
    list: RestoreList
  ): Promise<void> => {
    setStage({ kind: "clearing" });

    const { failed } = await clearFiles(fs, plan, syncSnapshot().records);

    if (failed > 0) {
      showNotice({
        id: NOT_CLEARED_NOTICE_ID,
        text: notClearedText(failed),
        title: REPLACE_LABEL,
      });
    }
    restore(list);
  };

  const replace = async (list: RestoreList): Promise<void> => {
    setStage({ kind: "planning" });

    const plan = await planClear(fs, rootFs, syncSnapshot().records);

    if (plan.files.length === 0) restore(list);
    else setStage({ kind: "asking", list, plan });
  };

  const loadByAddress = async (): Promise<void> => {
    setLoading(true);
    setLoadText(LOADING_TEXT);

    const end = await loadPublicSnapshot(address);

    if (end.status === "private") {
      const opened = await openPrivateSnapshot(
        end.address,
        end.bytes,
        setLoadText
      );

      setLoading(false);
      if (opened.status === "found") {
        setLoadText(loadedText(opened.list.records.length));
        setAddress("");
        setStage({ kind: "choosing", list: opened.list });
      }

      return;
    }

    setLoading(false);
    setLoadText(end.text);
    if (end.status === "loaded") {
      setAddress("");
      setStage({ kind: "choosing", list: end.list });
    }
  };

  const load = (): void => {
    loadByAddress().catch(() => {
      // empty
    });
  };

  return (
    <Dialog
      onOpenChange={(next) => {
        if (!next) close();
      }}
      open={open}
    >
      <DialogContent className="sm:max-w-[480px]">
        <DialogHeader>
          <DialogTitle>{SNAPSHOT_TITLE}</DialogTitle>
        </DialogHeader>
        <DialogBody>
          <DialogDescription role="status">
            {!wallet && NO_WALLET_TEXT}
            {wallet && (!look || look.status === "looking") && (
              <span className="flex flex-col gap-2">
                <span>{LOOKING_TEXT}</span>
                <span className="flex items-center gap-2 text-slate-400">
                  <Spinner />
                  <span>{stepText || "Waiting for your wallet…"}</span>
                </span>
              </span>
            )}
            {wallet &&
              look?.status === "found" &&
              `An OS snapshot of ${look.list.records.length} ${look.list.records.length === 1 ? "file" : "files"}, from ${dateText(look.list.savedAt)}, is kept with your wallet. Download it to bring the files back where they were.`}
            {wallet &&
              (look?.status === "none" || look?.status === "failed") &&
              look.text}
          </DialogDescription>
          {stage?.kind === "choosing" && (
            <div
              aria-label="How to restore"
              className="grid gap-2"
              role="group"
            >
              <p>
                {CHOOSE_TEXT(
                  stage.list.records.length,
                  stage.list.apps?.length ?? 0
                )}
              </p>
              <div className="flex gap-2">
                <Button onClick={() => replace(stage.list)} variant="default">
                  {REPLACE_LABEL}
                </Button>
                <Button onClick={() => restore(stage.list)} variant="outline">
                  {ADD_LABEL}
                </Button>
              </div>
            </div>
          )}
          {(stage?.kind === "planning" || stage?.kind === "clearing") && (
            <p className="flex items-center gap-2" role="status">
              <Spinner />
              {LOOKING_AT_FILES_TEXT}
            </p>
          )}
          {stage?.kind === "asking" && (
            <div
              aria-label={REPLACE_LABEL}
              className="grid gap-2"
              role="alertdialog"
            >
              <p>{replaceQuestionText(stage.plan)}</p>
              <div className="flex gap-2">
                <Button
                  onClick={() => {
                    clearAndRestore(stage.plan, stage.list).catch(() => {
                      // empty
                    });
                  }}
                  variant="default"
                >
                  {DELETE_LABEL}
                </Button>
                <Button onClick={() => setStage(undefined)} variant="outline">
                  {BACK_LABEL}
                </Button>
              </div>
            </div>
          )}
          {!stage && look?.status === "found" && (
            <Button onClick={download} variant="default">
              {DOWNLOAD_LABEL}
            </Button>
          )}
          <div className="grid gap-2 pt-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400">
              {LOAD_LABEL}
            </p>
            <p className="text-slate-400">{LOAD_HELP}</p>
            <div className="flex gap-2">
              <Input
                aria-label="OS snapshot address"
                className="font-mono text-xs"
                disabled={loading}
                onChange={({ target }) => setAddress(target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && address.trim()) load();
                }}
                placeholder="Autonomi Address"
                spellCheck={false}
                value={address}
              />
              <Button
                disabled={loading || !address.trim()}
                onClick={load}
                variant="outline"
              >
                Load
              </Button>
            </div>
            {loadText && (
              <p
                className="flex items-center gap-2 text-slate-400"
                role="status"
              >
                {loading && <Spinner />}
                {loadText}
              </p>
            )}
          </div>
        </DialogBody>
        <DialogFooter>
          <Button onClick={notNow} variant="outline">
            Not now
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
