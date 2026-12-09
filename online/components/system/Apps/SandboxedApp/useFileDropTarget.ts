import { basename, join } from "path";
import { useCallback, useEffect, useRef, useState } from "react";
import { toLaunchFile } from "components/system/Apps/SandboxedApp/functions";
import { getEventData } from "components/system/Files/FileManager/functions";
import { useFileSystemActions } from "contexts/fileSystem";
import { type FileHandleTable, isProtectedPath } from "utils/apps/fileHandles";
import { type LaunchFile } from "utils/apps/protocol";
import { DESKTOP_PATH } from "utils/constants";
import { haltEvent } from "utils/functions";


export const DROP_MAX_FILES = 16;
export const DROP_MAX_BYTES = 64 * 1024 * 1024;
const DRAG_IDLE_MS = 250;

export type FileDropTarget = {
  dragging: boolean;
  onDragOver: React.DragEventHandler<HTMLElement>;
  onDrop: React.DragEventHandler<HTMLElement>;
};

type DeliverFiles = (files: LaunchFile[]) => void;

export const droppedPaths = (text: string): string[] => {
  let parsed: unknown;

  try {
    parsed = JSON.parse(text);
  } catch {
    return [];
  }

  if (!Array.isArray(parsed)) return [];

  return [
    ...new Set(
      parsed.filter(
        (path): path is string =>
          typeof path === "string" && path.startsWith("/")
      )
    ),
  ].slice(0, DROP_MAX_FILES);
};

export const carriesFiles = (dataTransfer: DataTransfer | null): boolean =>
  Boolean(dataTransfer) &&
  [...(dataTransfer as DataTransfer).types].some(
    (type) => type === "Files" || type === "application/json"
  );

const useFileDropTarget = (
  handles: FileHandleTable | undefined,
  deliver: DeliverFiles
): FileDropTarget => {
  const { createPath, readFile, stat, updateFolder } = useFileSystemActions();
  const [dragging, setDragging] = useState(false);
  const idleTimer = useRef(0);

  useEffect(() => {
    const stop = (): void => {
      window.clearTimeout(idleTimer.current);
      idleTimer.current = 0;
      setDragging(false);
    };
    const onDragOver = (event: DragEvent): void => {
      if (!carriesFiles(event.dataTransfer)) return;

      setDragging(true);
      window.clearTimeout(idleTimer.current);
      idleTimer.current = window.setTimeout(stop, DRAG_IDLE_MS);
    };

    document.addEventListener("dragover", onDragOver, { passive: true });
    document.addEventListener("drop", stop, { capture: true, passive: true });
    document.addEventListener("dragend", stop, { passive: true });

    return () => {
      document.removeEventListener("dragover", onDragOver);
      document.removeEventListener("drop", stop, { capture: true });
      document.removeEventListener("dragend", stop);
      window.clearTimeout(idleTimer.current);
    };
  }, []);

  const fromPaths = useCallback(
    async (paths: string[]): Promise<LaunchFile[]> => {
      if (!handles) return [];

      const files: LaunchFile[] = [];

      for (const path of paths) {
        if (!isProtectedPath(path)) {
          try {
            // eslint-disable-next-line no-await-in-loop
            const stats = await stat(path);

            if (!stats.isDirectory() && stats.size <= DROP_MAX_BYTES) {
              files.push(
                toLaunchFile(
                  basename(path),
                  // eslint-disable-next-line no-await-in-loop
                  await readFile(path),
                  handles.create(path, { writable: false })
                )
              );
            }
          } catch {
            // empty
          }
        }
      }

      return files;
    },
    [handles, readFile, stat]
  );

  const fromOutside = useCallback(
    async (dropped: File[]): Promise<LaunchFile[]> => {
      if (!handles) return [];

      const files: LaunchFile[] = [];

      for (const file of dropped.slice(0, DROP_MAX_FILES)) {
        if (file.size <= DROP_MAX_BYTES) {
          try {
            // eslint-disable-next-line no-await-in-loop
            const bytes = Buffer.from(await file.arrayBuffer());
            // eslint-disable-next-line no-await-in-loop
            const saved = await createPath(file.name, DESKTOP_PATH, bytes);

            if (saved) {
              const path = join(DESKTOP_PATH, saved);

              updateFolder(DESKTOP_PATH, saved);
              files.push(
                toLaunchFile(
                  saved,
                  bytes,
                  handles.create(path, { writable: false })
                )
              );
            }
          } catch {
            // empty
          }
        }
      }

      return files;
    },
    [createPath, handles, updateFolder]
  );

  const onDrop = useCallback<React.DragEventHandler<HTMLElement>>(
    (event) => {
      haltEvent(event);
      setDragging(false);

      const { files, text } = getEventData(event);
      let pending: Promise<LaunchFile[]>;

      if (text) {
        pending = fromPaths(droppedPaths(text));
      } else {
        const dropped =
          files instanceof FileList
            ? [...files]
            : [...files]
                .map((item) =>
                  "getAsFile" in item ? item.getAsFile() : undefined
                )
                .filter((file): file is File => file instanceof File);

        pending = fromOutside(dropped);
      }

      pending.then((launchFiles) => {
        if (launchFiles.length > 0) deliver(launchFiles);
      });
    },
    [deliver, fromOutside, fromPaths]
  );

  return { dragging, onDragOver: haltEvent, onDrop };
};

export default useFileDropTarget;
