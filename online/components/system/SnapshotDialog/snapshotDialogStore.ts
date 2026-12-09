
let open = false;
let fromWelcome = false;
const listeners = new Set<() => void>();

const set = (next: boolean): void => {
  if (open === next) return;
  open = next;
  listeners.forEach((listener) => listener());
};

export const openSnapshotDialog = ({
  from,
}: { from?: "welcome" } = {}): void => {
  fromWelcome = from === "welcome";
  set(true);
};

export const openedFromWelcome = (): boolean => fromWelcome;
export const closeSnapshotDialog = (): void => set(false);
export const snapshotDialogOpen = (): boolean => open;
export const serverSnapshotDialogOpen = (): boolean => false;

export const subscribeSnapshotDialog = (listener: () => void): (() => void) => {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
};
