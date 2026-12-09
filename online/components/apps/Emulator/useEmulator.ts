import { basename, extname, join } from "path";
import { useEffect, useRef } from "react";
import { type Core, emulatorCores } from "components/apps/Emulator/config";
import {
  type Emulator,
  type OnGameStart,
  type OnSaveState,
} from "components/apps/Emulator/types";
import { type ContainerHookProps } from "components/system/Apps/AppContainer";
import useEmscriptenMount from "components/system/Files/FileManager/useEmscriptenMount";
import useTitle from "components/system/Window/useTitle";
import { useFileSystemActions } from "contexts/fileSystem";
import { type EmscriptenFS } from "contexts/fileSystem/useAsyncFs";
import { useProcess, useProcessesActions } from "contexts/process";
import useIsolatedContentWindow from "hooks/useIsolatedContentWindow";
import { useSnapshots } from "hooks/useSnapshots";
import { withBasePath } from "utils/basePath";
import { SAVE_PATH } from "utils/constants";
import { bufferToUrl, getExtension, loadFiles } from "utils/functions";
import { zipAsync } from "utils/zipFunctions";

const getCore = (extension: string): [string, Core] =>
  (Object.entries(emulatorCores).find(([, { ext }]) =>
    ext.includes(extension)
  ) || []) as [string, Core];

const SAVE_TIMEOUT_MS = 5000;

const stopGame = (contentWindow?: Window): void => {
  if (!contentWindow?.EJS_terminate) return;

  // eslint-disable-next-line no-param-reassign
  contentWindow.EJS_RESET_VARS = false;

  try {
    contentWindow.EJS_terminate();
  } catch {
    // empty
  }
};

// eslint-disable-next-line @typescript-eslint/no-unsafe-function-type
const withWindowConstructor = <F extends Function>(
  fn: F,
  context: Window
): F => {
  if ("Function" in context) {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-function-type, no-param-reassign
    fn.constructor = context.Function as Function;
  }

  return fn;
};

const useEmulator = ({
  containerRef,
  id,
  loading,
  setLoading,
  url,
}: ContainerHookProps): void => {
  const { exists, readFile } = useFileSystemActions();
  const { createSnapshot } = useSnapshots();
  const mountEmFs = useEmscriptenMount();
  const { linkElement } = useProcessesActions();
  const { closing, libs = [] } = useProcess(id);
  const { prependFileToTitle } = useTitle(id);
  const emulatorRef = useRef<Emulator>(undefined);
  const getContentWindow = useIsolatedContentWindow(id, containerRef);
  const loadedUrl = useRef<string>(undefined);
  const contentWindowRef = useRef<Window>(undefined);
  const savingRef = useRef<Promise<void>>(undefined);
  const onSavedRef = useRef<() => void>(undefined);
  const loadRom = async (fileUrl: string): Promise<void> => {
    if (!getContentWindow) return;

    loadedUrl.current = fileUrl;

    setLoading(true);

    await savingRef.current;

    const isCurrent = (): boolean => loadedUrl.current === fileUrl;

    if (!isCurrent()) return;

    const contentWindow = getContentWindow();

    if (!contentWindow) return;

    contentWindowRef.current = contentWindow;

    containerRef.current?.classList.remove("drop");
    stopGame(contentWindow);

    [...contentWindow.document.body.children].forEach((child) =>
      child.remove()
    );
    const div = contentWindow.document.createElement("div");
    div.id = "emulator";
    div.style.placeContent = "center";
    contentWindow.document.body.append(div);

    contentWindow.EJS_gameName = basename(fileUrl, extname(fileUrl));

    const [consoleName, { core = "", zip = false } = {}] = getCore(
      getExtension(fileUrl)
    );
    const rom = await readFile(fileUrl);
    const romName = basename(fileUrl);
    const gameData = zip
      ? Buffer.from(await zipAsync({ [romName]: rom }))
      : rom;

    if (!isCurrent()) return;

    contentWindow.EJS_gameUrl = bufferToUrl(gameData);
    contentWindow.EJS_core = core;

    const saveName = `${romName}.sav`;
    const savePath = join(SAVE_PATH, saveName);

    contentWindow.EJS_onGameStart = withWindowConstructor<OnGameStart>(
      ({ detail: { emulator: currentEmulator } }) => {
        const loadState = async (): Promise<void> => {
          if (!isCurrent()) return;

          if (await exists(savePath)) {
            currentEmulator.loadState?.(await readFile(savePath));
          }

          setLoading(false);
          mountEmFs(
            contentWindow.FS as EmscriptenFS,
            `EmulatorJs_${contentWindow.EJS_gameName}`
          );
          emulatorRef.current = currentEmulator;

          const canvas =
            currentEmulator.elements?.container?.querySelector("canvas");

          if (canvas) {
            canvas.setAttribute("role", "img");
            canvas.setAttribute("aria-label", "Screen");
            linkElement(id, "peekElement", canvas);
          }
        };

        loadState();
      },
      contentWindow
    );
    contentWindow.EJS_onSaveState = withWindowConstructor<OnSaveState>(
      ({ screenshot, state }) => {
        stopGame(contentWindow);

        const saved = state
          ? createSnapshot(
              saveName,
              Buffer.from(state),
              Buffer.from(screenshot)
            )
          : Promise.resolve("");

        saved.finally(() => onSavedRef.current?.());
      },
      contentWindow
    );
    contentWindow.EJS_player = "#emulator";
    contentWindow.EJS_biosUrl = "";
    contentWindow.EJS_pathtodata = withBasePath("/Program Files/EmulatorJs/");
    contentWindow.EJS_startOnLoaded = true;
    contentWindow.EJS_Buttons = {
      cacheManage: false,
      loadState: false,
      quickLoad: false,
      quickSave: false,
      saveState: false,
      screenRecord: false,
      screenshot: false,
    };

    await loadFiles(libs, undefined, undefined, undefined, contentWindow);

    if (!isCurrent()) return;

    prependFileToTitle(`${contentWindow.EJS_gameName} (${consoleName})`);
  };

  useEffect(() => {
    if (url) {
      if (url !== loadedUrl.current) loadRom(url);
    } else if (!closing) {
      if (loadedUrl.current) {
        const contentWindow = contentWindowRef.current;
        const saveButton = emulatorRef.current?.elements.buttons.saveState;
        const leave = (): void => {
          stopGame(contentWindow);
          contentWindow?.frameElement?.remove();
        };

        loadedUrl.current = undefined;
        emulatorRef.current = undefined;

        if (saveButton) {
          savingRef.current = new Promise<void>((resolve) => {
            const timeout = window.setTimeout(resolve, SAVE_TIMEOUT_MS);

            onSavedRef.current = () => {
              window.clearTimeout(timeout);
              resolve();
            };
          }).then(() => {
            onSavedRef.current = undefined;
            savingRef.current = undefined;
            leave();
          });
          saveButton.click();
        } else leave();
      }
      setLoading(false);
      containerRef.current?.classList.add("drop");
    }
  }, [closing, containerRef, loadRom, setLoading, url]);

  useEffect(
    () => () => {
      if (!loading && closing) {
        emulatorRef.current?.elements.buttons.saveState?.click();
      }
    },
    [closing, loading]
  );
};

export default useEmulator;
