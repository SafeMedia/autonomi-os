import { basename } from "path";
import { useEffect, useRef, useState } from "react";
import {
  BOOT_CD_FD_HD,
  BOOT_FD_CD_HD,
  startConfig,
} from "components/apps/V86/config";
import { getImageType, type V86ImageConfig } from "components/apps/V86/image";
import {
  compressState,
  discardState,
  expandState,
  noteSaving,
  saveNameOf,
  savePathOf,
} from "components/apps/V86/saveState";
import {
  type NavigatorWithMemory,
  type V86Config,
  type V86Starter,
} from "components/apps/V86/types";
import useV86ScreenSize, {
  type ScreenSizeControls,
} from "components/apps/V86/useV86ScreenSize";
import { type ContainerHookProps } from "components/system/Apps/AppContainer";
import useTitle from "components/system/Window/useTitle";
import { useFileSystemActions } from "contexts/fileSystem";
import { fs9pV4ToV3 } from "contexts/fileSystem/core";
import { hasProcess, useProcess, useProcessesActions } from "contexts/process";
import { useForegroundId } from "contexts/session";
import { useSnapshots } from "hooks/useSnapshots";
import { BASE_PATH } from "utils/basePath";
import { TRANSITIONS_IN_MILLISECONDS } from "utils/constants";
import {
  bufferToUrl,
  cleanUpBufferUrl,
  dataUrlToBuffer,
  getExtension,
  getHtmlToImage,
  loadFiles,
} from "utils/functions";


if (typeof window !== "undefined") {
  window.DEBUG = false;
}

type Boot = { url: string };

export const lockPointer = (): void => {
  try {
    Promise.resolve(document.body.requestPointerLock()).catch(() => {
      // empty
    });
  } catch {
    // empty
  }
};

export type V86Controls = ScreenSizeControls & {
  askFresh: () => void;
  askingFresh: boolean;
  cancelFresh: () => void;
  showLibrary: () => void;
  startFresh: () => void;
};

const useV86 = ({
  containerRef,
  id,
  loading,
  setLoading,
  url,
}: ContainerHookProps): V86Controls => {
  const process = useProcess(id);
  const { argument } = useProcessesActions();
  const foregroundId = useForegroundId();
  const { closing, libs = [], minimized } = process;
  const { appendFileToTitle } = useTitle(id);
  const shutdown = useRef(false);
  const booted = useRef<Boot>(undefined);
  const saving = useRef<Promise<void>>(Promise.resolve());
  const [emulator, setEmulator] = useState<
    Record<string, undefined | V86Starter>
  >({});
  const [askingFresh, setAskingFresh] = useState(false);
  const fs = useFileSystemActions();
  const { exists, readFile } = fs;
  const saveStateAsync = (diskImageUrl: string): Promise<ArrayBuffer> =>
    new Promise((resolve, reject) => {
      emulator[diskImageUrl]?.save_state().then(resolve).catch(reject);
    });
  const { createSnapshot } = useSnapshots();
  const closeDiskImage = async (
    diskImageUrl: string,
    screenshot?: Buffer
  ): Promise<void> => {
    const saved = (async (): Promise<void> => {
      const state = new Uint8Array(await saveStateAsync(diskImageUrl));

      await createSnapshot(
        saveNameOf(diskImageUrl),
        await compressState(state),
        screenshot
      );
    })();

    noteSaving(savePathOf(diskImageUrl), saved);
    await saved;

    if (emulator[diskImageUrl]) {
      try {
        emulator[diskImageUrl].destroy();
      } catch {
        // empty
      }
    }
  };
  const takeScreenshot = async (
    fileUrl: string
  ): Promise<Buffer | undefined> => {
    let screenshot: string | undefined;

    if (emulator[fileUrl]?.v86.cpu.devices.vga.graphical_mode) {
      screenshot = (
        containerRef.current?.querySelector("canvas") as HTMLCanvasElement
      )?.toDataURL("image/png");
    } else if (containerRef.current instanceof HTMLElement) {
      const htmlToImage = await getHtmlToImage();

      if (htmlToImage) {
        try {
          screenshot = await htmlToImage.toPng(containerRef.current, {
            skipAutoScale: true,
          });
        } catch {
          // empty
        }
      }
    }

    return screenshot ? dataUrlToBuffer("image/png", screenshot) : undefined;
  };
  const readSavedState = async (
    savePath: string
  ): Promise<Buffer | undefined> => {
    try {
      return await expandState(await readFile(savePath));
    } catch {
      return undefined;
    }
  };
  const loadDiskImage = async (): Promise<void> => {
    const boot: Boot = { url };
    const isCurrent = (): boolean => booted.current === boot;

    booted.current = boot;
    setAskingFresh(false);

    const [currentUrl] = Object.keys(emulator);

    if (typeof currentUrl === "string" && emulator[currentUrl]) {
      await closeDiskImage(currentUrl, await takeScreenshot(currentUrl));
      setEmulator({ [url]: undefined });
    }

    await saving.current;

    if (!isCurrent()) return;

    const savePath = savePathOf(url);
    const [imageContents, hasSavedState] = await Promise.all([
      readFile(url),
      exists(savePath),
    ]);
    const ext = getExtension(url);
    const isISO = ext === ".iso";
    const imageType = isISO ? "cdrom" : getImageType(ext, imageContents.length);
    const { deviceMemory = 0.25 } = navigator as NavigatorWithMemory;
    const memBase = Math.min(deviceMemory || 0.25, 8);
    const saveContents = hasSavedState
      ? await readSavedState(savePath)
      : undefined;

    if (!isCurrent()) return;

    const bufferUrl = bufferToUrl(imageContents);
    const v86ImageConfig: V86ImageConfig = {
      [imageType]: {
        async: false,
        size: imageContents.length,
        url: bufferUrl,
        use_parts: false,
      },
    };
    const v86StarterConfig: V86Config = {
      boot_order: isISO ? BOOT_CD_FD_HD : BOOT_FD_CD_HD,
      memory_size: memBase * 128 * 1024 * 1024,
      screen_container: containerRef.current,
      vga_memory_size: memBase * 8 * 1024 * 1024,
      ...v86ImageConfig,
      ...startConfig(),
    };

    if (saveContents) {
      v86StarterConfig.initial_state = { url: bufferToUrl(saveContents) };
    }

    v86StarterConfig.filesystem = {
      basefs: URL.createObjectURL(
        new Blob([JSON.stringify(fs9pV4ToV3())], { type: "application/json" })
      ),
      baseurl: window.location?.origin
        ? `${window.location.origin}${BASE_PATH}`
        : "/",
    };

    const v86 = new window.V86Starter(v86StarterConfig);

    v86.add_listener("emulator-loaded", () => {
      cleanUpBufferUrl(bufferUrl);

      if (v86StarterConfig.initial_state) {
        cleanUpBufferUrl(v86StarterConfig.initial_state.url);
      }

      if (v86StarterConfig.filesystem) {
        cleanUpBufferUrl(v86StarterConfig.filesystem.basefs);
      }

      if (shutdown.current || !isCurrent()) {
        v86.destroy();
        return;
      }

      appendFileToTitle(basename(url));
      containerRef.current?.addEventListener("click", lockPointer);

      setEmulator({ [url]: v86 });
    });
  };

  const showLibrary = (): void => {
    const left = booted.current?.url;

    booted.current = undefined;
    setAskingFresh(false);

    if (left !== undefined && emulator[left]) {
      emulator[left].keyboard_set_status(false);
      saving.current = closeDiskImage(left).catch(() => {
        // empty
      });
    }

    setEmulator({});
    appendFileToTitle("");
    argument(id, "url", "");
  };

  const startFresh = (): void => {
    const image = booted.current?.url ?? url;

    setAskingFresh(false);

    if (!image) return;

    booted.current = undefined;

    if (emulator[image]) {
      try {
        emulator[image].destroy();
      } catch {
        // empty
      }
    }

    saving.current = discardState(fs, image).catch(() => {
      // empty
    });
    setEmulator({});
  };

  const { actualSize, sizeWindow, userSized } = useV86ScreenSize(
    id,
    containerRef,
    emulator[url]
  );

  useEffect(() => {
    if (loading) {
      loadFiles(libs).then(() => {
        if (window.V86Starter) setLoading(false);
      });
    }
  }, [libs, loading, setLoading]);

  useEffect(() => {
    const isActiveInstance = foregroundId === id && !minimized && !askingFresh;

    Object.values(emulator).forEach((emulatorInstance) =>
      emulatorInstance?.keyboard_set_status(isActiveInstance)
    );
  }, [askingFresh, emulator, foregroundId, id, minimized]);

  useEffect(() => {
    if (
      hasProcess(process) &&
      !closing &&
      !loading &&
      url &&
      booted.current?.url !== url
    ) {
      loadDiskImage();
    }

    return () => {
      if (closing && !shutdown.current) {
        shutdown.current = true;

        const [running = url] = Object.keys(emulator);

        if (running && emulator[running]) {
          const scheduleSaveState = (screenshot?: Buffer): void => {
            window.setTimeout(
              () => closeDiskImage(running, screenshot),
              TRANSITIONS_IN_MILLISECONDS.WINDOW
            );
          };

          takeScreenshot(running)
            .then(scheduleSaveState)
            .catch(scheduleSaveState);
        } else {
          emulator[running]?.destroy();
        }
      }
    };
  }, [
    closeDiskImage,
    closing,
    emulator,
    loadDiskImage,
    loading,
    process,
    takeScreenshot,
    url,
  ]);

  return {
    actualSize,
    askFresh: () => setAskingFresh(true),
    askingFresh,
    cancelFresh: () => setAskingFresh(false),
    showLibrary,
    sizeWindow,
    startFresh,
    userSized,
  };
};

export default useV86;
