
export type FileChange =
  | { folder: string; newFile?: string; oldFile?: string; type: "folder" }
  | { from: string; to: string; type: "moved" }
  | { path: string; type: "changed" }
  | { path: string; type: "removed" };

export type FileChangeListener = (change: FileChange) => void;

const listeners = new Set<FileChangeListener>();

export const subscribeFileChanges = (
  listener: FileChangeListener
): (() => void) => {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
};

export const noteFileChange = (change: FileChange): void => {
  listeners.forEach((listener) => {
    try {
      listener(change);
    } catch (error) {
      console.error("A listener of file changes failed", error);
    }
  });
};
