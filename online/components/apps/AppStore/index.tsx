import {
  memo,
  useCallback,
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import AppDetails from "components/apps/AppStore/AppDetails";
import AppList from "components/apps/AppStore/AppList";
import {
  displayText,
  OFFERED_CATALOG_WARNING,
  offeredCatalogText,
  startMenuEntryText,
  type StoreApp,
} from "components/apps/AppStore/functions";
import InstallScreen from "components/apps/AppStore/InstallScreen";
import ModelList from "components/apps/AppStore/ModelList";
import { useOsApps } from "components/apps/AppStore/osApps";
import SourceList from "components/apps/AppStore/SourceList";
import StyledAppStore from "components/apps/AppStore/StyledAppStore";
import { type AppStoreRequest } from "components/apps/AppStore/types";
import {
  updateAllText,
  updateAllValue,
} from "components/apps/AppStore/updateAll";
import useAppStore, {
  type DownloadState,
  type StoreView,
} from "components/apps/AppStore/useAppStore";
import { type ComponentProcessProps } from "components/system/Apps/RenderComponent";
import StyledButton from "components/system/Dialogs/StyledButton";
import { useProcess } from "contexts/process";
import Icon from "styles/common/Icon";
import { isShippedAppId } from "utils/apps/registryState";
import { getFormattedSize } from "utils/functions";

type ConfirmAction = "clear" | "uninstall";

type Confirmation = { action: ConfirmAction; id: string };

type CatalogRequest = { address: string } | { path: string };

const LIST_VIEW: StoreView = { kind: "list" };
const MAX_ADDRESS_LENGTH = 256;
export const OFFER_FAILURE_LABEL = "The app catalog could not be read";
export const TRY_AGAIN_LABEL = "Try again";

const CONFIRMATIONS: Record<
  ConfirmAction,
  { button: string; text: (name: string, shipped: boolean) => string }
> = {
  clear: {
    button: "Clear app data",
    text: (name) =>
      `Clear ${name}'s app data? The settings and files it keeps on this computer are removed and its open windows are closed.`,
  },
  uninstall: {
    button: "Uninstall",
    text: (name, shipped) =>
      shipped
        ? `Uninstall ${name}? Its app data and permissions are removed too. It comes with the OS, so it stays in the Start Menu and under Other apps, and is installed again when you open it or press Install.`
        : `Uninstall ${name}? Its app data, permissions and Start Menu entry are removed too.`,
  },
};

const resolveView = (
  view: StoreView,
  selected: StoreApp | undefined,
  hasPending: boolean
): StoreView["kind"] => {
  if (view.kind === "address") return hasPending ? "address" : "list";
  if (view.kind === "list" || !selected) return "list";
  if (selected.catalog?.imported) {
    if (!selected.installed) return "list";
    if (view.kind === "install") return "details";
  }
  if (view.kind === "install") {
    if (selected.catalog) return "install";

    return selected.installed ? "details" : "list";
  }
  if (!selected.installed) return selected.catalog ? "install" : "list";

  return view.kind;
};

const downloadText = ({ name, progress }: DownloadState): string => {
  const subject = displayText(name) || "the app";

  if (progress.phase === "connecting") {
    return "Connecting to the Autonomi network…";
  }
  if (progress.phase === "locating") {
    return `Finding ${subject} on the Autonomi network…`;
  }

  return `Downloading ${subject} from the Autonomi network: ${getFormattedSize(
    progress.loaded
  )} of ${getFormattedSize(progress.total)}`;
};

const AppStore: FC<ComponentProcessProps> = ({ id }) => {
  const { appStore } = useProcess(id);
  const {
    acceptOfferedCatalog,
    acceptPending,
    acceptUpdateAll,
    addCatalogFromAddress,
    addCatalogFromFile,
    apps,
    busy,
    cancelDownload,
    cancelUpdateAll,
    catalogError,
    changeAutoAccept,
    changeGrants,
    changeStorageLimit,
    chooseFolder,
    clearData,
    denyPending,
    dismissNotice,
    dismissOfferedCatalog,
    dismissOfferFailure,
    download,
    forgetFolder,
    importedCatalogs,
    importedWaiting,
    install,
    installFromAddress,
    installFromFile,
    loading,
    notice,
    offerCatalog,
    offerCatalogAt,
    offeredCatalog,
    offeredListing,
    offerFailure,
    openApp,
    pending,
    pendingApp,
    pendingListed,
    refresh,
    reinstallFromSnapshot,
    removeCatalog,
    reviewImported,
    selected,
    setView,
    shareCatalog,
    skipUpdateAll,
    uninstall,
    update,
    updateAll,
    updateAllProgress,
    usage,
    view,
  } = useAppStore();
  const osApps = useOsApps();
  const [confirmation, setConfirmation] = useState<Confirmation>();
  const [storageFocus, setStorageFocus] = useState<AppStoreRequest>();
  const clearStorageFocus = useCallback(() => setStorageFocus(undefined), []);
  const [modelsFocus, setModelsFocus] = useState<AppStoreRequest>();
  const clearModelsFocus = useCallback(() => setModelsFocus(undefined), []);
  const [modelsRefresh, setModelsRefresh] = useState(0);
  const refreshAll = useCallback(() => {
    refresh();
    setModelsRefresh((count) => count + 1);
  }, [refresh]);
  const [addressText, setAddressText] = useState("");
  const addressId = useId();
  const devId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const chooseFile = useCallback(() => fileInputRef.current?.click(), []);
  const fileChosen = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      const [file] = event.target.files ?? [];

      if (fileInputRef.current) fileInputRef.current.value = "";
      if (file) installFromFile(file);
    },
    [installFromFile]
  );
  const kind = resolveView(view, selected, pending !== undefined);
  const running = updateAllProgress !== undefined;
  const locked = busy || running;
  const subject = kind === "address" ? pendingApp : selected;
  const name = displayText(subject?.name) || "App";
  const confirmationPending =
    confirmation && kind === "details" && confirmation.id === selected?.id
      ? confirmation
      : undefined;
  const showList = useCallback(() => setView(LIST_VIEW), [setView]);
  const showDetails = useCallback(
    (app: StoreApp) => setView({ id: app.id, kind: "details" }),
    [setView]
  );
  const showInstall = useCallback(
    (app: StoreApp) => setView({ id: app.id, kind: "install" }),
    [setView]
  );
  const select = useCallback(
    (app: StoreApp) => {
      if (app.installed) showDetails(app);
      else if (app.catalog?.imported) reviewImported(app);
      else showInstall(app);
    },
    [reviewImported, showDetails, showInstall]
  );
  const act = useCallback(
    (app: StoreApp) => {
      if (app.installed) openApp(app);
      else if (app.catalog?.imported) reviewImported(app);
      else showInstall(app);
    },
    [openApp, reviewImported, showInstall]
  );
  const back = useCallback((): void => {
    if (running) {
      skipUpdateAll();
      showList();
    } else if (kind === "address") {
      denyPending();
    } else {
      showList();
    }
  }, [denyPending, kind, running, showList, skipUpdateAll]);
  const confirm = useCallback((): void => {
    if (!confirmationPending || !selected) return;

    setConfirmation(undefined);

    if (confirmationPending.action === "uninstall") uninstall(selected);
    else clearData(selected);
  }, [clearData, confirmationPending, selected, uninstall]);
  const cancel = useCallback(() => setConfirmation(undefined), []);
  const submitAddress = useCallback(
    (event: React.SubmitEvent<HTMLFormElement>): void => {
      event.preventDefault();
      installFromAddress(addressText);
    },
    [addressText, installFromAddress]
  );

  const offerRequestedCatalog = useEffectEvent(
    (request: CatalogRequest): void => {
      if ("address" in request) offerCatalogAt(request.address);
      else offerCatalog(request.path);
    }
  );

  const [catalogRequest, setCatalogRequest] = useState<CatalogRequest>();

  useEffect(() => {
    if (!catalogRequest || locked || kind !== "list") return;

    setCatalogRequest(undefined);
    offerRequestedCatalog(catalogRequest);
  }, [catalogRequest, kind, locked]);

  const [reinstallRequest, setReinstallRequest] = useState<{ id: string }>();
  const reinstallRequested = useEffectEvent((appId: string): void => {
    reinstallFromSnapshot(appId);
  });

  useEffect(() => {
    if (!reinstallRequest || locked) return;

    setReinstallRequest(undefined);
    reinstallRequested(reinstallRequest.id);
  }, [locked, reinstallRequest]);

  const rootRef = useRef<HTMLDivElement>(null);
  const offerRef = useRef<HTMLElement>(null);
  const shownOffer = offeredCatalog ?? offerFailure;
  const focusedOfferRef = useRef<typeof shownOffer>(undefined);

  useEffect(() => {
    const section = offerRef.current;
    const active = section?.ownerDocument.activeElement;
    const focusFree =
      !active ||
      active === section?.ownerDocument.body ||
      rootRef.current?.contains(active) === true;

    if (
      !shownOffer ||
      !section ||
      locked ||
      loading ||
      (focusedOfferRef.current === shownOffer &&
        active !== section.ownerDocument.body)
    ) {
      return;
    }

    focusedOfferRef.current = shownOffer;
    section.scrollIntoView?.({ block: "start" });
    if (focusFree) section.querySelector("button")?.focus();
  }, [kind, loading, locked, shownOffer]);

  const contentRef = useRef<HTMLDivElement>(null);
  const listScrollRef = useRef(0);
  const shownView = kind === "list" ? kind : `${kind}:${subject?.id ?? ""}`;
  const keepListScroll = (event: React.UIEvent<HTMLDivElement>): void => {
    if (kind === "list") listScrollRef.current = event.currentTarget.scrollTop;
  };

  useLayoutEffect(() => {
    const content = contentRef.current;

    if (content) {
      content.scrollTop = shownView === "list" ? listScrollRef.current : 0;
    }
  }, [shownView]);

  useEffect(() => {
    if (kind === "address") setAddressText("");
  }, [kind]);

  const holding = updateAllProgress?.current.hold !== undefined;

  useEffect(() => {
    if (holding && kind !== "install" && kind !== "address") skipUpdateAll();
  }, [holding, kind, skipUpdateAll]);

  useEffect(() => {
    if (appStore?.catalog) {
      setConfirmation(undefined);
      setCatalogRequest({ path: appStore.catalog });
      return;
    }
    if (appStore?.catalogAddress) {
      setConfirmation(undefined);
      setCatalogRequest({ address: appStore.catalogAddress });
      return;
    }
    if (appStore?.reinstall) {
      setConfirmation(undefined);
      setReinstallRequest({ id: appStore.reinstall });
      return;
    }
    if (appStore?.section === "models") {
      setConfirmation(undefined);
      setView(LIST_VIEW);
      setModelsFocus(appStore);
      return;
    }
    if (!appStore || typeof appStore.app !== "string" || !appStore.app) {
      return;
    }

    setConfirmation(undefined);
    setView({ id: appStore.app, kind: "details" });
    setStorageFocus(appStore.section === "storage" ? appStore : undefined);
  }, [appStore, setView]);

  let body: React.JSX.Element;

  if (loading) {
    body = <p className="empty">Loading…</p>;
  } else if (kind === "address" && pending && pendingApp) {
    body = (
      <InstallScreen
        key={pending.packHash}
        app={pendingApp}
        busy={busy}
        listed={pendingListed}
        onAccept={running ? acceptUpdateAll : acceptPending}
        onDeny={running ? skipUpdateAll : denyPending}
        pack={pending}
      />
    );
  } else if (kind === "list" || !selected) {
    body = (
      <>
        {offeredCatalog && (
          <section
            ref={offerRef}
            aria-label={`${offeredListing?.replaces ? "Update" : "Add"} the app catalog “${displayText(offeredCatalog.shown.title, 80) || "App catalog"}”`}
            className="confirm"
            role="group"
          >
            <p>
              {offeredCatalogText({
                counts: offeredListing?.counts,
                kept: offeredCatalog.shown.kept,
                lasting: offeredCatalog.network?.served !== undefined,
                replaces: offeredListing?.replaces === true,
                skipped: offeredCatalog.shown.skipped,
                title: offeredCatalog.shown.title,
              })}
            </p>
            <p className="warning" role="note">
              {OFFERED_CATALOG_WARNING}
            </p>
            <footer>
              <StyledButton disabled={locked} onClick={acceptOfferedCatalog}>
                {offeredListing?.replaces ? "Update" : "Add"}
              </StyledButton>
              <StyledButton onClick={dismissOfferedCatalog}>
                Cancel
              </StyledButton>
            </footer>
          </section>
        )}
        {!offeredCatalog && offerFailure && (
          <section
            ref={offerRef}
            aria-label={OFFER_FAILURE_LABEL}
            className="confirm"
            role="group"
          >
            <p role="alert">{offerFailure.text}</p>
            <footer>
              <StyledButton
                disabled={locked}
                onClick={() => offerCatalogAt(offerFailure.address)}
              >
                {TRY_AGAIN_LABEL}
              </StyledButton>
              <StyledButton onClick={dismissOfferFailure}>Cancel</StyledButton>
            </footer>
          </section>
        )}
        <AppList
          apps={apps}
          busy={locked}
          imported={{
            catalogs: importedCatalogs,
            onAddAddress: addCatalogFromAddress,
            onAddFile: addCatalogFromFile,
            onRemove: removeCatalog,
            onShare: shareCatalog,
            waiting: importedWaiting,
          }}
          onAction={act}
          onSelect={select}
          onUpdateAll={updateAll}
          osApps={osApps}
        />
      </>
    );
  } else if (kind === "install") {
    body = (
      <InstallScreen
        app={selected}
        busy={busy}
        onAccept={
          running ? acceptUpdateAll : (grants) => install(selected, grants)
        }
        onDeny={
          running
            ? skipUpdateAll
            : () => (selected.installed ? showDetails(selected) : showList())
        }
      />
    );
  } else if (kind === "installed") {
    body = (
      <section className="screen">
        <header>
          <Icon alt="" imgSize={48} src={selected.icon} />
          <div>
            <h2>{`${name} is installed`}</h2>
            {!(view.kind === "installed" && view.noShortcut) && (
              <p>
                {startMenuEntryText(
                  view.kind === "installed" ? view.shortcutFolder : undefined
                )}
              </p>
            )}
          </div>
        </header>
        <footer>
          <StyledButton disabled={locked} onClick={() => openApp(selected)}>
            Open
          </StyledButton>
          <StyledButton onClick={() => showDetails(selected)}>
            Permissions
          </StyledButton>
          <StyledButton onClick={showList}>Done</StyledButton>
        </footer>
      </section>
    );
  } else {
    body = (
      <>
        {confirmationPending && (
          <section aria-label="Confirm" className="confirm" role="group">
            <p>
              {CONFIRMATIONS[confirmationPending.action].text(
                name,
                isShippedAppId(selected.id)
              )}
            </p>
            <footer>
              <StyledButton disabled={locked} onClick={confirm}>
                {CONFIRMATIONS[confirmationPending.action].button}
              </StyledButton>
              <StyledButton onClick={cancel}>Cancel</StyledButton>
            </footer>
          </section>
        )}
        <AppDetails
          key={selected.id}
          app={selected}
          busy={locked || confirmationPending !== undefined}
          focusStorage={
            storageFocus?.app === selected.id ? storageFocus : undefined
          }
          onAutoAcceptChange={(key, on) => changeAutoAccept(selected, key, on)}
          onChooseFolder={(from) => chooseFolder(selected, from)}
          onClearData={() =>
            setConfirmation({ action: "clear", id: selected.id })
          }
          onForgetFolder={(folder) => forgetFolder(selected, folder)}
          onGrantsChange={(grants) => changeGrants(selected, grants)}
          onOpen={() => openApp(selected)}
          onStorageFocused={clearStorageFocus}
          onStorageLimitChange={(limit) => changeStorageLimit(selected, limit)}
          onUninstall={() =>
            setConfirmation({ action: "uninstall", id: selected.id })
          }
          onUpdate={() => update(selected)}
          usage={
            usage && usage.identity === selected.installed?.identity
              ? usage
              : undefined
          }
        />
      </>
    );
  }

  return (
    <StyledAppStore ref={rootRef}>
      <header>
        {kind !== "list" && (
          <StyledButton disabled={busy} onClick={back}>
            Back
          </StyledButton>
        )}
        <h2>{kind === "list" ? "Apps" : name}</h2>
        {kind === "list" && (
          <StyledButton disabled={locked || loading} onClick={refreshAll}>
            Refresh
          </StyledButton>
        )}
      </header>
      {catalogError && (
        <p className="notice error" role="alert">
          {catalogError}
        </p>
      )}
      {updateAllProgress && (
        <section aria-label="Update all" className="download update-all">
          <p role="status">
            {updateAllText(updateAllProgress, download?.progress)}
          </p>
          <progress
            aria-label="Update all progress"
            max={updateAllProgress.total}
            value={updateAllValue(updateAllProgress, download?.progress)}
          />
          <StyledButton
            disabled={updateAllProgress.cancelling}
            onClick={cancelUpdateAll}
          >
            Cancel
          </StyledButton>
        </section>
      )}
      {download && !running && (
        <section aria-label="Download" className="download">
          <p role="status">{downloadText(download)}</p>
          <progress
            aria-label="Download progress"
            max={
              download.progress.phase === "downloading"
                ? Math.max(1, download.progress.total)
                : undefined
            }
            value={
              download.progress.phase === "downloading"
                ? download.progress.loaded
                : undefined
            }
          />
          <StyledButton onClick={cancelDownload}>Cancel</StyledButton>
        </section>
      )}
      {notice && (
        <p className="notice" role="status">
          {notice}
          <button
            aria-label="Dismiss"
            className="dismiss"
            onClick={dismissNotice}
            type="button"
          >
            ×
          </button>
        </p>
      )}
      <div ref={contentRef} className="content" onScroll={keepListScroll}>
        {kind === "list" && (
          <form className="address" onSubmit={submitAddress}>
            <label htmlFor={addressId}>Install from an Autonomi address</label>
            <div>
              <input
                autoComplete="off"
                disabled={locked}
                id={addressId}
                maxLength={MAX_ADDRESS_LENGTH}
                onChange={(event) => setAddressText(event.target.value)}
                placeholder="Autonomi Address"
                spellCheck={false}
                type="text"
                value={addressText}
              />
              <StyledButton
                disabled={locked || addressText.trim() === ""}
                type="submit"
              >
                Install
              </StyledButton>
            </div>
          </form>
        )}
        {body}
        {kind === "list" && (
          <ModelList
            focusRequest={modelsFocus}
            onFocused={clearModelsFocus}
            ready={!loading && osApps !== undefined}
            refreshKey={modelsRefresh}
          />
        )}
        {kind === "list" && (
          <SourceList refreshKey={modelsRefresh} />
        )}
        {kind === "list" && (
          <section aria-labelledby={devId} className="dev">
            <h3 id={devId}>Dev</h3>
            <p className="hint">
              An app from a pack file (.zip) on this computer, to try one you
              are making. It must be signed; its install screen shows the key.
            </p>
            <input
              ref={fileInputRef}
              accept=".zip,application/zip"
              aria-label="Pack file"
              disabled={locked}
              onChange={fileChosen}
              type="file"
              hidden
            />
            <StyledButton disabled={locked} onClick={chooseFile}>
              Choose a pack file…
            </StyledButton>
          </section>
        )}
      </div>
    </StyledAppStore>
  );
};

export default memo(AppStore);
