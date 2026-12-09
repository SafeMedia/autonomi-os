import { basename, dirname, extname } from "path";
import { type Unzipped } from "fflate";
import { useEffect, useRef } from "react";
import { getConfig } from "components/apps/BoxedWine/config";
import { type ContainerHookProps } from "components/system/Apps/AppContainer";
import useEmscriptenMount from "components/system/Files/FileManager/useEmscriptenMount";
import useTitle from "components/system/Window/useTitle";
import { useFileSystemActions } from "contexts/fileSystem";
import { type EmscriptenFS } from "contexts/fileSystem/useAsyncFs";
import { useProcess, useProcessesActions } from "contexts/process";
import { getExtension, isCanvasDrawn, loadFiles } from "utils/functions";
import { loadZipFunctions } from "utils/loaders";

type WineFS = EmscriptenFS & {
  close: (stream: { path?: string }) => void;
};

const WINE_LOADER = "/root/base/bin/wine";

type WineModule = { pauseMainLoop?: () => void };

declare global {
  interface Window {
    BoxedWineConfig: {
      consoleLog?: (log: string) => void;
      isRunning?: boolean;
      urlParams: string;
    };
    BoxedWineShell: (onLoad: () => void) => void;
  }
}

export const programParams = (exe: string): Record<string, string> => {
  const folder = dirname(exe);

  return folder === "." || /[&=]/.test(exe)
    ? { p: exe }
    : { p: basename(exe), work: `d:/${folder}` };
};

const getExeName = (files: Unzipped): string => {
  const fileList = Object.entries(files);
  const [[fileName] = []] = fileList
    .filter(([name]) => name.toLowerCase().endsWith(".exe"))
    .sort(([, aFile], [, bFile]) => bFile.length - aFile.length);

  return fileName || "";
};

const useBoxedWine = ({
  containerRef,
  id,
  setLoading,
  url,
}: ContainerHookProps): void => {
  const { appendFileToTitle } = useTitle(id);
  const { libs = [] } = useProcess(id);
  const { argument } = useProcessesActions();
  const { readFile } = useFileSystemActions();
  const mountEmFs = useEmscriptenMount();
  const loadedUrl = useRef<string>(undefined);
  const blankCanvasCheckerTimer = useRef(0);
  const loadEmulator = async (): Promise<void> => {
    const isCurrent = (): boolean => loadedUrl.current === url;
    let dynamicConfig = {};
    const [initialPayload, { zipAsync }] = await Promise.all([
      url ? readFile(url) : Promise.resolve(Buffer.from("")),
      loadZipFunctions(),
    ]);
    let appPayload = initialPayload;
    const extension = getExtension(url);
    const isExecutable = extension === ".exe";
    let appName = basename(url, extension);
    const zippedPayload = async (): Promise<Buffer> => {
      const fileName = basename(url);

      return Buffer.from(await zipAsync({ [fileName]: appPayload }));
    };

    if (isExecutable) {
      appPayload = await zippedPayload();
    } else if (url) {
      const { unzip } = await loadZipFunctions();

      try {
        appName = getExeName(await unzip(appPayload));
      } catch {
        appPayload = await zippedPayload();
        appName = "";
      }
    }

    if (!isCurrent()) return;

    dynamicConfig = {
      ...(appPayload ? { "app-payload": appPayload.toString("base64") } : {}),
      ...(appName ? programParams(appName) : {}),
    };

    if (!blankCanvasCheckerTimer.current) {
      const consoleList = document.createElement("ol");

      consoleList.setAttribute("aria-label", "Boot log");
      containerRef.current?.prepend(consoleList);
      blankCanvasCheckerTimer.current = window.setInterval(() => {
        if (isCanvasDrawn(containerRef.current?.querySelector("canvas"))) {
          clearInterval(blankCanvasCheckerTimer.current);
          blankCanvasCheckerTimer.current = 0;
          containerRef.current?.querySelector("ol")?.remove();
        }
      }, 100);
    }

    window.BoxedWineConfig = {
      ...window.BoxedWineConfig,
      consoleLog: (log: string) => {
        const consoleElement = containerRef.current?.querySelector("ol");

        if (consoleElement) {
          const consoleEntry = document.createElement("li");

          consoleEntry.textContent = log;
          consoleElement.append(consoleEntry);
          consoleElement.scrollTop = consoleElement.scrollHeight;
          setTimeout(
            () => consoleElement.scrollTo(0, consoleElement.scrollHeight),
            10
          );
        }
      },
      urlParams: getConfig(dynamicConfig),
    };

    loadFiles(libs).then(() => {
      if (!isCurrent()) return;
      if (url) appendFileToTitle(appName || basename(url));
      try {
        window.BoxedWineShell(() => {
          if (!isCurrent()) {
            (window as { Module?: WineModule }).Module?.pauseMainLoop?.();
            return;
          }

          const wineFs = window.FS as WineFS;
          const { close } = wineFs;

          wineFs.close = (stream) => {
            close(stream);

            if (
              appName &&
              isCurrent() &&
              stream.path === WINE_LOADER &&
              !blankCanvasCheckerTimer.current
            ) {
              argument(id, "url", "");
            }
          };

          setLoading(false);
          mountEmFs(
            wineFs,
            url ? `BoxedWine_${basename(url, extname(url))}` : id
          );
        });
      } catch {
        // empty
      }
    });
  };

  useEffect(() => {
    if (url) {
      if (loadedUrl.current !== url) {
        loadedUrl.current = url;
        loadEmulator();
      }
    } else if (loadedUrl.current) {
      loadedUrl.current = undefined;
      clearInterval(blankCanvasCheckerTimer.current);
      blankCanvasCheckerTimer.current = 0;
      (window as { Module?: WineModule }).Module?.pauseMainLoop?.();
      appendFileToTitle("");
      setLoading(false);
    }

    return () => {
      window.BoxedWineConfig = {
        ...window.BoxedWineConfig,
        isRunning: false,
      };
    };
  }, [appendFileToTitle, loadEmulator, setLoading, url]);
};

export default useBoxedWine;
