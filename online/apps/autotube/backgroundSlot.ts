
export type SlotKind = "frame" | "picture";

type Waiter = {
  kind: SlotKind;
  resolve: (release: () => void) => void;
};

let taken = false;
const waiting: Waiter[] = [];

const handOn = (): void => {
  const next = waiting.find(({ kind }) => kind === "picture") ?? waiting.at(0);

  if (!next) {
    taken = false;
    return;
  }

  waiting.splice(waiting.indexOf(next), 1);
  // eslint-disable-next-line no-use-before-define
  next.resolve(releaser());
};

const releaser = (): (() => void) => {
  let released = false;

  return () => {
    if (released) return;

    released = true;
    handOn();
  };
};

export const backgroundSlot = (
  kind: SlotKind,
  signal?: AbortSignal
): Promise<() => void> => {
  if (signal?.aborted) return Promise.reject(signal.reason as Error);
  if (!taken) {
    taken = true;

    return Promise.resolve(releaser());
  }

  return new Promise((resolve, reject) => {
    const waiter: Waiter = { kind, resolve };
    const onAbort = (): void => {
      const at = waiting.indexOf(waiter);

      if (at !== -1) waiting.splice(at, 1);
      reject(signal?.reason as Error);
    };

    waiter.resolve = (release) => {
      signal?.removeEventListener("abort", onAbort);
      resolve(release);
    };
    signal?.addEventListener("abort", onAbort, { once: true });
    waiting.push(waiter);
  });
};

export const resetBackgroundSlot = (): void => {
  taken = false;
  waiting.length = 0;
};
