import {
  installBuiltInApp,
  type InstallProgress,
} from "components/system/Apps/SandboxedApp/lazyInstall";
import {
  APPS_CHANGED_EVENT,
  type AppsChangeDetail,
} from "utils/apps/packStore";
import { type BuiltInApp } from "utils/apps/registryState";


export const BACKGROUND_DONE_KEY = "autonomi-os-background-installs";
export const BACKGROUND_OFF_KEY = "autonomi-os-background-installs-off";

export type BackgroundInstall = { phase: "queued" } | InstallProgress;

type Listener = () => void;

const progress = new Map<string, BackgroundInstall>();
let snapshot: ReadonlyMap<string, BackgroundInstall> = new Map();
const listeners = new Set<Listener>();
let started = false;

const publish = (): void => {
  snapshot = new Map(progress);
  listeners.forEach((listener) => listener());
};

export const subscribeBackgroundInstalls = (
  listener: Listener
): (() => void) => {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
};

export const backgroundInstalls = (): ReadonlyMap<string, BackgroundInstall> =>
  snapshot;

const readIds = (key: string): Set<string> => {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");

    return new Set(
      Array.isArray(value)
        ? value.filter((id): id is string => typeof id === "string")
        : []
    );
  } catch {
    return new Set();
  }
};

const writeIds = (key: string, ids: ReadonlySet<string>): void => {
  try {
    localStorage.setItem(
      key,
      JSON.stringify([...new Set([...readIds(key), ...ids])])
    );
  } catch {
    // empty
  }
};

const isOff = (): boolean => {
  try {
    return localStorage.getItem(BACKGROUND_OFF_KEY) === "true";
  } catch {
    return false;
  }
};

export type BackgroundServices = {
  install: (
    identity: string,
    onProgress: (progress: InstallProgress) => void
  ) => Promise<unknown>;
};

const SERVICES: BackgroundServices = {
  install: (identity, onProgress) =>
    installBuiltInApp(identity, undefined, onProgress),
};

export const startBackgroundInstalls = async (
  builtIn: readonly BuiltInApp[],
  installedIds: ReadonlySet<string>,
  services: BackgroundServices = SERVICES
): Promise<void> => {
  if (started || isOff()) return;

  started = true;

  const done = readIds(BACKGROUND_DONE_KEY);

  builtIn.forEach(({ entry }) => {
    if (installedIds.has(entry.id)) done.add(entry.id);
  });
  writeIds(BACKGROUND_DONE_KEY, done);

  const queue = builtIn
    .map(({ entry }) => entry.id)
    .filter((id) => !done.has(id));
  const markDone = (id: string): void => {
    done.add(id);
    writeIds(BACKGROUND_DONE_KEY, done);
  };
  const changed = (event: Event): void => {
    const { detail } = event as CustomEvent<AppsChangeDetail | undefined>;

    if (!detail || !queue.includes(detail.identity)) return;

    markDone(detail.identity);

    if (progress.get(detail.identity)?.phase === "queued") {
      progress.delete(detail.identity);
      publish();
    }
  };

  queue.forEach((id) => progress.set(id, { phase: "queued" }));
  publish();
  window.addEventListener(APPS_CHANGED_EVENT, changed);

  try {
    for (const id of queue) {
      readIds(BACKGROUND_DONE_KEY).forEach((doneId) => {
        done.add(doneId);
      });

      if (!done.has(id)) {
        progress.set(id, { phase: "connecting" });
        publish();

        try {
          // eslint-disable-next-line no-await-in-loop
          await services.install(id, (step) => {
            progress.set(id, step);
            publish();
          });
          markDone(id);
        } catch {
          // empty
        }
      }

      progress.delete(id);
      publish();
    }
  } finally {
    window.removeEventListener(APPS_CHANGED_EVENT, changed);
  }
};

export const resetBackgroundInstalls = (): void => {
  started = false;
  progress.clear();
  publish();
};
