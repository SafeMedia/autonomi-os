import { dirname } from "path";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTheme } from "styled-components";
import { type ComponentProcessProps } from "components/system/Apps/RenderComponent";
import FullscreenStrip from "components/system/Apps/SandboxedApp/FullscreenStrip";
import {
  appDialogUi,
  appWindowSizeFor,
  buildAppDocument,
  buildWrapperDocument,
  createNonce,
  dialogsLeavingFullscreen,
  exitFullscreenToApp,
  handshakeFor,
  keepUploadOutcome,
  launchArgumentsFor,
  launchEventFor,
  mayResizeAppWindow,
  openFileEventFor,
  type Relay,
  RELAY_NAME,
  type RelayWindow,
  windowGestureCheck,
  windowRoom,
  windowTitleFor,
} from "components/system/Apps/SandboxedApp/functions";
import PlayPrompt from "components/system/Apps/SandboxedApp/PlayPrompt";
import StyledSandboxedApp from "components/system/Apps/SandboxedApp/StyledSandboxedApp";
import useAppLaunch, {
  type AppLaunch,
  readLaunchFile,
} from "components/system/Apps/SandboxedApp/useAppLaunch";
import useFileDropTarget from "components/system/Apps/SandboxedApp/useFileDropTarget";
import useWindowFullscreen from "components/system/Apps/SandboxedApp/useWindowFullscreen";
import StyledLoading from "components/system/Apps/StyledLoading";
import useAppDialog from "components/system/Dialogs/AppDialog/useAppDialog";
import useAutonomiPriceDialog, {
  useLargeUploadQuestion,
} from "components/system/Dialogs/AutonomiPrice/useAutonomiPriceDialog";
import { type PickFile } from "components/system/Dialogs/FilePicker/types";
import useFilePicker from "components/system/Dialogs/FilePicker/useFilePicker";
import useShareLinkDialog from "components/system/Dialogs/ShareLink/useShareLinkDialog";
import useStorageFullDialog from "components/system/Dialogs/StorageFull/useStorageFullDialog";
import {
  endNotice,
  showNotice,
  updateNotice,
} from "components/system/Notices/functions";
import { useFileSystemActions, useRootFs } from "contexts/fileSystem";
import { isReadOnlyFolder } from "contexts/fileSystem/core";
import { useProcess, useProcessesActions } from "contexts/process";
import {
  useForegroundId,
  useSessionActions,
  useWindowState,
} from "contexts/session";
import useAppUpdateNotice from "hooks/useAppUpdateNotice";
import { focusFrame, noteWindowInteraction } from "hooks/useIFrameFocuser";
import {
  getAppStorageItem,
  getAppStorageKeys,
  getAppStorageSize,
  removeAppStorageItem,
  setAppStorageItem,
} from "utils/apps/appStorage";
import {
  type BridgeCatalogServices,
  type BridgeFileSystem,
  type BridgeHost,
  browserBridgeUi,
  createBridgeHost,
} from "utils/apps/bridgeHost";
import {
  catalogKey,
  defaultCatalogsFor,
  hiddenCatalogIds,
  hideCatalog,
  showCatalog,
  subscribeHiddenCatalogs,
} from "utils/apps/defaultCatalogs";
import { recordAppWrite } from "utils/apps/fileOrigins";
import { isMountedPath } from "utils/apps/folderGrants";
import {
  type AutoAcceptKey,
  type Grants,
  storageQuota,
} from "utils/apps/manifest";
import {
  ackUploadOutcome,
  APPS_CHANGED_EVENT,
  type AppsChangeDetail,
  getInstalledApp,
  grantFolder,
  recordUploadOutcome,
  uploadOutcomesOf,
} from "utils/apps/packStore";
import { type LaunchFile, type LaunchLink } from "utils/apps/protocol";
import { identityFromPid } from "utils/apps/registry";
import { getBuiltInApp } from "utils/apps/registryState";
import { effectiveStorageLimit } from "utils/apps/storageLimit";
import { TRANSITIONS_IN_MILLISECONDS } from "utils/constants";
import { connectWallet } from "utils/wallet";


const BOOT_TIMEOUT_MS = 20_000;

const CATALOG_SERVICES: BridgeCatalogServices = {
  defaults: async (app) =>
    (await defaultCatalogsFor({ app })).map(
      ({ autonomi, id, kind, text, title }) => ({
        ...(autonomi && { autonomi }),
        id,
        kind,
        text,
        title,
      })
    ),
  hidden: hiddenCatalogIds,
  hide: (app, id) => hideCatalog(catalogKey(app, id)),
  show: (app, id) => showCatalog(catalogKey(app, id)),
  subscribe: subscribeHiddenCatalogs,
};

type FrameSession = {
  candidates: BridgeHost[];
  closingSent: boolean;
  disposed: boolean;
  gone: AbortController;
  inner?: HTMLIFrameElement;
  launch: AppLaunch;
  link?: LaunchLink;
  live?: BridgeHost;
  messagesOpen: number;
  url: string;
};

const createSession = (launch: AppLaunch): FrameSession => ({
  candidates: [],
  closingSent: false,
  disposed: false,
  gone: new AbortController(),
  launch,
  messagesOpen: 0,
  url: launch.url,
});

const SandboxedApp: FC<ComponentProcessProps> = ({ id }) => {
  const {
    argument,
    closeWithTransition,
    linkElement,
    minimize,
    open,
    title,
    unsaved,
  } = useProcessesActions();
  const {
    autonomiAddress,
    closing = false,
    componentWindow,
    icon = "",
    link,
    lockAspectRatio = false,
    maximized = false,
    minimized = false,
    url = "",
  } = useProcess(id);
  const { setForegroundId, setWindowStates } = useSessionActions();
  const { position: windowPosition } = useWindowState(id);
  const {
    sizes: { titleBar },
  } = useTheme();
  const {
    deletePath,
    exists,
    mkdirRecursive,
    readdir,
    readFile,
    stat,
    updateFolder,
    writeFile,
  } = useFileSystemActions();
  const pickFile = useFilePicker();
  const showStorageFull = useStorageFullDialog();
  const showShare = useShareLinkDialog();
  const askPrice = useAutonomiPriceDialog();
  const askLargeUpload = useLargeUploadQuestion();
  const askDialog = useAppDialog();
  const rootFs = useRootFs();
  const foregroundId = useForegroundId();
  const isForeground = foregroundId === id;
  const { error: loadError, launch } = useAppLaunch(id, url);
  const [booted, setBooted] = useState(false);
  const [failure, setFailure] = useState<string>();
  const wrapperRef = useRef<HTMLIFrameElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const mediaLayerRef = useRef<HTMLDivElement>(null);
  const [playAsked, setPlayAsked] = useState<HTMLVideoElement>();
  const endPlayPrompt = useCallback((): void => setPlayAsked(undefined), []);
  const sessionRef = useRef<FrameSession>(undefined);
  const urlRef = useRef(url);
  const launchArgumentsRef = useRef(launchArgumentsFor({ autonomiAddress }));
  const autonomiAddressRef = useRef(autonomiAddress);
  const linkRef = useRef(link);
  const foregroundRef = useRef(foregroundId);
  const iconRef = useRef(icon);
  const rootFsRef = useRef(rootFs);
  const grantsRef = useRef<Grants>(undefined);
  const autoAcceptRef = useRef<readonly AutoAcceptKey[]>(undefined);
  const appIdentity = identityFromPid(id);

  useAppUpdateNotice(appIdentity, icon);
  const { fullscreen, setFullscreen } = useWindowFullscreen(
    containerRef,
    (on) => {
      const session = sessionRef.current;

      if (session?.live && !session.disposed) {
        session.live.send({ on, type: "fullscreen" });
      }
    }
  );
  const setFullscreenRef = useRef(setFullscreen);

  setFullscreenRef.current = setFullscreen;

  const resizeRef =
    useRef<
      (size: {
        height: number;
        width: number;
      }) => { height: number; width: number } | undefined
    >(undefined);

  resizeRef.current = (asked) => {
    const sized = mayResizeAppWindow({
      foreground: foregroundId === id,
      fullscreen,
      maximized,
      minimized,
    })
      ? appWindowSizeFor(asked, {
          lockAspectRatio,
          room: windowRoom(
            windowPosition
              ? componentWindow?.getBoundingClientRect()
              : undefined
          ),
          titleBarHeight: titleBar.height,
        })
      : undefined;

    if (sized) {
      setWindowStates((windowStates) => ({
        ...windowStates,
        [id]: { ...windowStates?.[id], size: sized.window },
      }));
    }

    return sized?.content;
  };
  const shippedName = appIdentity ? getBuiltInApp(appIdentity)?.entry.name : "";
  const name = launch?.app.manifest.name || shippedName || appIdentity || id;
  const wrapperDocument = useMemo(
    () => (launch ? buildWrapperDocument(launch.csp) : undefined),
    [launch]
  );

  useEffect(() => {
    urlRef.current = url;
  }, [url]);

  useEffect(() => {
    autonomiAddressRef.current = autonomiAddress;
  }, [autonomiAddress]);

  useEffect(() => {
    foregroundRef.current = foregroundId;
  }, [foregroundId]);

  useEffect(() => {
    iconRef.current = icon;
  }, [icon]);

  useEffect(() => {
    rootFsRef.current = rootFs;
  }, [rootFs]);

  const sendFile = useCallback(
    (session: FrameSession, host: BridgeHost, path: string): void => {
      const fileArguments = launchArgumentsFor({
        autonomiAddress: autonomiAddressRef.current,
      });

      readLaunchFile(readFile, path, session.launch.handles).then((file) => {
        if (file && !session.disposed && session.live === host) {
          host.send(openFileEventFor(file, fileArguments));
        }
      });
    },
    [readFile]
  );

  const deliverDrop = useCallback((files: LaunchFile[]): void => {
    const session = sessionRef.current;

    if (session?.live && !session.disposed) {
      session.live.send({ files, type: "drop" });
    }
  }, []);
  const { dragging, onDragOver, onDrop } = useFileDropTarget(
    launch?.handles,
    deliverDrop
  );

  const focusAppFrame = useCallback((): void => {
    window.setTimeout(() => {
      const session = sessionRef.current;

      if (session?.inner?.isConnected && !session.disposed) {
        noteWindowInteraction(id);
        focusFrame(session.inner);
      }
    }, 0);
  }, [id]);

  const returnToApp = useCallback((): void => {
    if (sessionRef.current && !sessionRef.current.disposed) {
      noteWindowInteraction(id);
      focusAppFrame();
    }
  }, [focusAppFrame, id]);

  const bringForward = useCallback((): void => {
    if (minimized) minimize(id);
    setForegroundId(id);
    returnToApp();
  }, [id, minimize, minimized, returnToApp, setForegroundId]);
  const bringForwardRef = useRef(bringForward);

  bringForwardRef.current = bringForward;

  const exitToApp = useMemo(
    () => exitFullscreenToApp(setFullscreen, returnToApp),
    [returnToApp, setFullscreen]
  );

  const pickFileAndReturn = useCallback<PickFile>(
    async (options) => {
      try {
        return await pickFile(options);
      } finally {
        returnToApp();
      }
    },
    [pickFile, returnToApp]
  );

  const fileSystem = useMemo<BridgeFileSystem>(
    () => ({
      deletePath,
      exists,
      mkdirRecursive,
      readdir,
      readFile,
      stat: async (path) => {
        const stats = await stat(path);

        return {
          isDirectory: stats.isDirectory(),
          modified: stats.mtimeMs,
          size: stats.size,
        };
      },
      updateFolder,
      writeFile: (path, data, overwrite) =>
        writeFile(path, Buffer.from(data), overwrite),
    }),
    [
      deletePath,
      exists,
      mkdirRecursive,
      readdir,
      readFile,
      stat,
      updateFolder,
      writeFile,
    ]
  );

  const startInner = useCallback((): void => {
    const session = sessionRef.current;
    const wrapper = wrapperRef.current;

    if (!session || session.disposed || session.inner || !wrapper) return;

    const wrapperDoc = wrapper.contentDocument;
    const relay = (wrapper.contentWindow as null | RelayWindow)?.[RELAY_NAME];

    if (
      !wrapperDoc ||
      wrapperDoc.readyState !== "complete" ||
      typeof relay !== "function"
    ) {
      return;
    }

    const { app, bootstrap, csp, file, files, frame, info, uploads } =
      session.launch;
    const { autoAccept, grants, identity, manifest } = app;
    const { origin } = window.location;
    const nonce = createNonce();
    const inner = wrapperDoc.createElement("iframe");

    session.inner = inner;
    inner.setAttribute("sandbox", frame.sandbox);
    inner.setAttribute("allow", frame.allow);
    inner.referrerPolicy = "no-referrer";
    inner.title = manifest.name;
    inner.srcdoc = buildAppDocument({ bootstrap, csp, nonce, origin });

    const terminate = (reason: string): void => {
      session.candidates.forEach((host) => host.dispose());
      session.candidates = [];
      session.live = undefined;
      inner.remove();
      setBooted(false);
      setFailure(`${manifest.name} was stopped: ${reason}.`);
      unsaved(id);
    };
    const adopt = (host: BridgeHost): void => {
      if (session.disposed || session.live) return;

      session.live = host;
      session.candidates
        .filter((candidate) => candidate !== host)
        .forEach((candidate) => candidate.dispose());
      session.candidates = [host];
      setBooted(true);
      setFailure(undefined);

      if (urlRef.current && urlRef.current !== session.url) {
        session.url = urlRef.current;
        sendFile(session, host, session.url);
      }
      if (linkRef.current && linkRef.current !== session.link) {
        session.link = linkRef.current;
        host.send({ link: session.link, type: "link" });
      }
    };

    inner.addEventListener("load", () => {
      if (session.disposed || session.live) return;

      const pageUi = browserBridgeUi();
      const channel = new MessageChannel();
      const dialogs = dialogsLeavingFullscreen(
        {
          askLargeUpload: (question, signal) =>
            askLargeUpload(
              question,
              signal,
              iconRef.current || undefined,
              returnToApp
            ),
          askPrice: (question, signal) =>
            askPrice(
              question,
              signal,
              iconRef.current || undefined,
              returnToApp
            ),
          connectWallet: () => connectWallet("payment"),
          message: (message) => {
            session.messagesOpen += 1;

            return askDialog(
              {
                ...message,
                appName: manifest.name,
                icon: iconRef.current || undefined,
                signal: session.gone.signal,
              },
              () =>
                window.setTimeout(() => {
                  if (session.messagesOpen === 0) returnToApp();
                }, 0)
            ).finally(() => {
              session.messagesOpen -= 1;
            });
          },
          openAutonomi: (address) => open("AutonomiBrowser", { url: address }),
          openCatalogEditor: (path) => open("CatalogCrafter", { url: path }),
          pickFile: pickFileAndReturn,
          share: (shareLink) =>
            showShare({
              icon: iconRef.current || undefined,
              identity,
              link: shareLink,
              name: manifest.name,
              onClose: returnToApp,
            }),
          storageFull: ({ limit, used }) =>
            showStorageFull(
              {
                icon: iconRef.current || undefined,
                identity,
                limit,
                name: manifest.name,
                used,
              },
              {
                inFront: foregroundRef.current === id,
                returnFocus: returnToApp,
              }
            ),
        },
        () => setFullscreenRef.current(false)
      );
      const host: BridgeHost = createBridgeHost({
        app: { grants, identity, manifest },
        callbacks: {
          close: () => closeWithTransition(id),
          hello: () => adopt(host),
          resize: (size) => resizeRef.current?.(size),
          setFullscreen: (on) => setFullscreenRef.current(on),
          setPeekImage: (image) => argument(id, "peekImage", image),
          setTitle: (appTitle) =>
            title(id, windowTitleFor(appTitle, manifest.name)),
          storageFull: dialogs.storageFull,
          terminate,
        },
        osOrigin: origin,
        port: channel.port1,
        services: {
          autoAccepted: (key) =>
            (autoAcceptRef.current ?? autoAccept ?? []).includes(key),
          autonomi: {
            acknowledge: (requestId) => ackUploadOutcome(identity, requestId),
            askLargeUpload: dialogs.askLargeUpload,
            askPrice: dialogs.askPrice,
            canKeepRecord: (path) =>
              !isReadOnlyFolder(dirname(path), rootFsRef.current?.mntMap ?? {}),
            connectWallet: dialogs.connectWallet,
            outcomes: () => uploadOutcomesOf(identity),
            recordOutcome: keepUploadOutcome(manifest.name, (outcome) =>
              recordUploadOutcome(identity, outcome)
            ),
          },
          catalogs: CATALOG_SERVICES,
          fileHandles: session.launch.handles,
          files: fileSystem,
          folderHandles: session.launch.folderHandles,
          folders: {
            grant: async (folder) => {
              await grantFolder(identity, folder);
            },
            granted: async () =>
              ((await getInstalledApp(identity))?.folders ?? []).map(
                ({ folder }) => folder
              ),
            isMounted: (path) =>
              isMountedPath(path, rootFsRef.current?.mntMap ?? {}),
          },
          getGrants: () => grantsRef.current ?? grants,
          media: {
            askToPlay: (element) => setPlayAsked(element),
            attach: (element) => mediaLayerRef.current?.append(element),
            detach: (element) => {
              element.remove();
              setPlayAsked((asked) => (asked === element ? undefined : asked));
            },
          },
          readPackFile: (path) =>
            Promise.resolve(
              Object.hasOwn(files, path) ? files[path] : undefined
            ),
          recordWrite: (path) =>
            recordAppWrite({ grants, identity, manifest }, path),
          storage: {
            get: (key) => getAppStorageItem(identity, key),
            keys: () => getAppStorageKeys(identity),
            remove: (key) => removeAppStorageItem(identity, key),
            set: (key, value, otherBytes) =>
              setAppStorageItem(identity, key, value, otherBytes),
            size: () => getAppStorageSize(identity),
          },
          storageLimit: async () => {
            const installed = await getInstalledApp(identity);

            return installed
              ? effectiveStorageLimit(installed)
              : storageQuota(manifest);
          },
        },
        ui: {
          ...pageUi,
          ...appDialogUi(dialogs.message),
          endNotice: (noticeId, end) => endNotice(noticeId, end),
          hasUserActivation: windowGestureCheck({
            activeElement: () => document.activeElement,
            frame: () => wrapperRef.current,
            isForeground: () => foregroundRef.current === id,
            pageHasActivation: pageUi.hasUserActivation,
          }),
          openAutonomi: dialogs.openAutonomi,
          openCatalogEditor: dialogs.openCatalogEditor,
          openFolder: (folder) => open("FileExplorer", { url: folder }),
          pickFile: dialogs.pickFile,
          setUnsaved: (work) => unsaved(id, work),
          share: dialogs.share,
          showNotice: ({
            action,
            id: noticeId,
            onAction,
            onEnd,
            persistent,
            progress,
            text,
          }) => {
            showNotice({
              ...(action && {
                action: {
                  label: action,
                  onClick: onAction ?? (() => bringForwardRef.current()),
                },
              }),
              icon: iconRef.current || undefined,
              id: noticeId,
              onEnd,
              ...(persistent && { persistent }),
              ...(progress !== undefined && { progress }),
              text,
              title: manifest.name,
            });
          },
          updateNotice: (noticeId, patch) => {
            updateNotice(noticeId, patch);
          },
        },
      });

      session.candidates.push(host);
      (relay as Relay)(inner, handshakeFor(nonce), [channel.port2]);
      host.sendInit(info);
      session.link = linkRef.current;
      host.send(
        launchEventFor(file, launchArgumentsRef.current, uploads, session.link)
      );
    });

    wrapperDoc.body.append(inner);
  }, [
    argument,
    askDialog,
    askLargeUpload,
    askPrice,
    closeWithTransition,
    fileSystem,
    id,
    open,
    pickFileAndReturn,
    returnToApp,
    sendFile,
    showShare,
    showStorageFull,
    title,
    unsaved,
  ]);

  useEffect(() => {
    const session = launch ? createSession(launch) : undefined;
    const timer = window.setTimeout(() => {
      if (session && !session.live && !session.disposed) {
        setFailure(`${session.launch.app.manifest.name} did not start.`);
      }
    }, BOOT_TIMEOUT_MS);

    sessionRef.current = session;
    if (session) {
      if (wrapperRef.current) {
        linkElement(id, "peekElement", wrapperRef.current);
      }
      startInner();
    }

    return () => {
      window.clearTimeout(timer);
      if (session) {
        if (session.live && !session.closingSent) {
          session.live.send({ deadlineMs: 0, type: "closing" });
        }
        session.disposed = true;
        session.gone.abort();
        session.candidates.forEach((host) => host.dispose());
        session.candidates = [];
        session.live = undefined;
        session.inner?.remove();
        session.launch.handles.revokeAll();
        session.launch.folderHandles.revokeAll();
      }
      if (sessionRef.current === session) sessionRef.current = undefined;
    };
  }, [id, launch, linkElement, startInner]);

  useEffect(() => {
    const session = sessionRef.current;

    if (closing && session?.live && !session.closingSent) {
      session.closingSent = true;
      session.live.requestClose(TRANSITIONS_IN_MILLISECONDS.WINDOW);
    }
  }, [closing]);

  useEffect(() => {
    const live = sessionRef.current?.live;

    if (booted && live) {
      live.send({ type: foregroundId === id ? "focus" : "blur" });
    }
  }, [booted, foregroundId, id]);

  useEffect(() => {
    const session = sessionRef.current;

    if (session?.live && url && url !== session.url) {
      session.url = url;
      sendFile(session, session.live, url);
    }
  }, [sendFile, url]);

  useEffect(() => {
    linkRef.current = link;

    const session = sessionRef.current;

    if (link && session?.live && !session.disposed && link !== session.link) {
      session.link = link;
      session.live.send({ link, type: "link" });
    }
  }, [link]);

  useEffect(() => {
    const onAppsChanged = (event: Event): void => {
      const { detail } = event as CustomEvent<AppsChangeDetail | undefined>;

      if (
        !appIdentity ||
        detail?.identity !== appIdentity ||
        detail.change === "uninstalled" ||
        detail.change === "uploads" ||
        detail.change === "folders"
      ) {
        return;
      }

      getInstalledApp(appIdentity)
        .then((installed) => {
          const session = sessionRef.current;

          if (installed && detail.change === "grants") {
            grantsRef.current = installed.grants;
            autoAcceptRef.current = installed.autoAccept ?? [];
          }
          if (installed && session?.live && !session.disposed) {
            session.live.send({
              limit: effectiveStorageLimit(installed),
              type: "storage-limit",
            });
          }
        })
        .catch(() => {
          // empty
        });
    };

    window.addEventListener(APPS_CHANGED_EVENT, onAppsChanged);

    return () => window.removeEventListener(APPS_CHANGED_EVENT, onAppsChanged);
  }, [appIdentity]);

  const message = failure ?? loadError;

  return (
    <StyledSandboxedApp
      ref={containerRef}
      $background={!isForeground}
      $booted={booted && !message}
      $fullscreen={fullscreen}
      onPointerDown={isForeground ? undefined : focusAppFrame}
    >
      {fullscreen && <FullscreenStrip name={name} onExit={exitToApp} />}
      {!booted && !message && <StyledLoading />}
      {message && (
        <div className="failure" role="alert">
          {message}
        </div>
      )}
      <div ref={mediaLayerRef} className="media-layer" />
      {playAsked && (
        <PlayPrompt
          element={playAsked}
          name={name}
          onDone={endPlayPrompt}
          returnToApp={returnToApp}
        />
      )}
      {dragging && booted && !message && (
        <div
          aria-hidden="true"
          className="drop-catcher"
          onDragOver={onDragOver}
          onDrop={onDrop}
        />
      )}
      <iframe
        ref={wrapperRef}
        aria-busy={!booted || undefined}
        onLoad={startInner}
        referrerPolicy="no-referrer"
        srcDoc={wrapperDocument}
        title={name}
      />
    </StyledSandboxedApp>
  );
};

export default memo(SandboxedApp);
