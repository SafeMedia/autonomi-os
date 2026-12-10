import { useCallback, useEffect, useRef, useState } from "react";
import { Fingerprinter } from "components/apps/AutoScan/fingerprint";
import {
  BYTES_ANSWER_MS,
  failureText,
  type Fingerprint,
  NETWORK_ANSWER_MS,
  NOT_ADDRESSED_TEXT,
  privateDataMapOf,
  readBlob,
  recordFound,
  type ScanItem,
  type ScanOutcome,
  sizeProblemOf,
  STOPPED_TEXT,
  UNREADABLE_TEXT,
} from "components/apps/AutoScan/functions";
import { useFileSystemActions } from "contexts/fileSystem";
import { readAutonomiHead } from "utils/apps/autonomiMedia";
import {
  type AutonomiFileRef,
  isAutonomiDownloadError,
} from "utils/apps/autonomiSource";


export const TIMED_OUT_TEXT =
  "The network did not answer within a minute: try again.";

type Asked =
  | { kind: "absent" }
  | { kind: "failed"; text: string }
  | { kind: "found"; size: number };

export type AutoScan = {
  addFiles: (files: readonly File[]) => void;
  addPaths: (paths: readonly string[]) => Promise<number>;
  clear: () => void;
  items: readonly ScanItem[];
  retry: (key: string) => void;
  running: boolean;
  stop: () => void;
};

const useAutoScan = (): AutoScan => {
  const { readFile, stat } = useFileSystemActions();
  const [items, setItems] = useState<readonly ScanItem[]>([]);
  const [running, setRunning] = useState(false);
  const itemsRef = useRef<readonly ScanItem[]>([]);
  const queueRef = useRef<string[]>([]);
  const busyRef = useRef(false);
  const counterRef = useRef(0);
  const controllerRef = useRef(new AbortController());
  const fingerprinterRef = useRef<Fingerprinter | undefined>(undefined);
  const mountedRef = useRef(true);

  const setList = useCallback(
    (next: (list: readonly ScanItem[]) => readonly ScanItem[]): void => {
      itemsRef.current = next(itemsRef.current);
      if (mountedRef.current) setItems(itemsRef.current);
    },
    []
  );
  const update = useCallback(
    (key: string, patch: Partial<ScanItem>): void =>
      setList((list) =>
        list.map((item) => (item.key === key ? { ...item, ...patch } : item))
      ),
    [setList]
  );
  const ask = useCallback(
    async (
      file: AutonomiFileRef,
      signal: AbortSignal,
      within = NETWORK_ANSWER_MS
    ): Promise<Asked> => {
      const bounded = new AbortController();
      const onStop = (): void => bounded.abort();
      const timer = setTimeout(() => bounded.abort(), within);

      signal.addEventListener("abort", onStop, { once: true });

      try {
        const { size } = await readAutonomiHead(file, {
          signal: bounded.signal,
        });

        return { kind: "found", size };
      } catch (error) {
        if (signal.aborted) return { kind: "failed", text: STOPPED_TEXT };
        if (isAutonomiDownloadError(error) && error.reason === "not-found") {
          return { kind: "absent" };
        }

        return {
          kind: "failed",
          text: bounded.signal.aborted ? TIMED_OUT_TEXT : failureText(error),
        };
      } finally {
        clearTimeout(timer);
        signal.removeEventListener("abort", onStop);
      }
    },
    []
  );
  const scanOne = useCallback(
    async (item: ScanItem, signal: AbortSignal): Promise<Partial<ScanItem>> => {
      update(item.key, {
        outcome: undefined,
        readFraction: 0,
        step: "reading",
        stepAt: Date.now(),
      });

      let bytes: Uint8Array;
      let seenAt: number | undefined;

      try {
        if (!item.file && item.path) seenAt = (await stat(item.path)).mtimeMs;
        bytes = item.file
          ? await readBlob(item.file, (readFraction) =>
              update(item.key, { readFraction })
            )
          : await readFile(item.path ?? "");
      } catch {
        return { outcome: { kind: "failed", text: UNREADABLE_TEXT } };
      }

      const readSize = bytes.length;
      const problem = sizeProblemOf(readSize);

      if (problem) return { problem, size: readSize };
      if (signal.aborted) {
        return { outcome: { kind: "failed", text: STOPPED_TEXT } };
      }

      update(item.key, {
        size: readSize,
        step: "addressing",
        stepAt: Date.now(),
      });

      let fingerprint: Fingerprint;

      try {
        fingerprinterRef.current ??= new Fingerprinter();
        fingerprint = await fingerprinterRef.current.run(bytes);
      } catch {
        return {
          outcome: {
            kind: "failed",
            text: signal.aborted ? STOPPED_TEXT : NOT_ADDRESSED_TEXT,
          },
        };
      }

      update(item.key, { fingerprint, step: "public", stepAt: Date.now() });

      const atAddress = await ask(fingerprint.address, signal);

      if (atAddress.kind === "found" && item.path && seenAt !== undefined) {
        await recordFound(stat, item.path, fingerprint, {
          mtimeMs: seenAt,
          size: readSize,
        });
      }

      if (atAddress.kind !== "absent") {
        return { fingerprint, outcome: atAddress };
      }

      update(item.key, { step: "private", stepAt: Date.now() });

      const throughKey = await ask(
        { dataMap: privateDataMapOf(fingerprint.chunks) },
        signal,
        BYTES_ANSWER_MS
      );

      if (signal.aborted) {
        return { fingerprint, outcome: { kind: "failed", text: STOPPED_TEXT } };
      }

      const outcome: ScanOutcome =
        throughKey.kind === "found"
          ? { kind: "private" }
          : throughKey.kind === "absent"
            ? { kind: "absent" }
            : { bytesUntold: true, kind: "absent" };

      return { fingerprint, outcome };
    },
    [ask, readFile, stat, update]
  );
  const pump = useCallback(async (): Promise<void> => {
    if (busyRef.current) return;

    busyRef.current = true;
    setRunning(true);

    while (queueRef.current.length > 0 && mountedRef.current) {
      const key = queueRef.current.shift() as string;
      const item = itemsRef.current.find((listed) => listed.key === key);

      if (item) {
        const { signal } = controllerRef.current;
        let patch: Partial<ScanItem>;

        try {
          // eslint-disable-next-line no-await-in-loop
          patch = await scanOne(item, signal);
        } catch (error) {
          patch = { outcome: { kind: "failed", text: failureText(error) } };
        }

        update(key, { ...patch, step: undefined });
      }
    }

    fingerprinterRef.current?.close();
    fingerprinterRef.current = undefined;
    busyRef.current = false;
    if (mountedRef.current) setRunning(false);
  }, [scanOne, update]);
  const enqueue = useCallback(
    (added: readonly ScanItem[]): void => {
      setList((list) => [...list, ...added]);
      queueRef.current.push(
        ...added.filter((item) => !item.problem).map(({ key }) => key)
      );
      pump().catch(() => {
        // empty
      });
    },
    [pump, setList]
  );
  const keyOf = useCallback((name: string): string => {
    counterRef.current += 1;

    return `${counterRef.current}:${name}`;
  }, []);
  const addFiles = useCallback(
    (files: readonly File[]): void =>
      enqueue(
        files.map((file) => ({
          file,
          key: keyOf(file.name),
          name: file.name,
          problem: sizeProblemOf(file.size),
          size: file.size,
        }))
      ),
    [enqueue, keyOf]
  );
  const addPaths = useCallback(
    async (paths: readonly string[]): Promise<number> => {
      const added: ScanItem[] = [];
      let folders = 0;

      for (const path of paths) {
        try {
          // eslint-disable-next-line no-await-in-loop
          const stats = await stat(path);

          if (stats.isDirectory()) folders += 1;
          else {
            added.push({
              key: keyOf(path),
              name: path.slice(path.lastIndexOf("/") + 1),
              path,
              problem: sizeProblemOf(stats.size),
              size: stats.size,
            });
          }
        } catch {
          added.push({
            key: keyOf(path),
            name: path.slice(path.lastIndexOf("/") + 1),
            path,
            problem: UNREADABLE_TEXT,
            size: 0,
          });
        }
      }

      if (added.length > 0) enqueue(added);

      return folders;
    },
    [enqueue, keyOf, stat]
  );
  const stop = useCallback((): void => {
    const waiting = new Set(queueRef.current);

    queueRef.current = [];
    controllerRef.current.abort();
    controllerRef.current = new AbortController();
    fingerprinterRef.current?.close();
    fingerprinterRef.current = undefined;
    setList((list) =>
      list.map((item) =>
        waiting.has(item.key)
          ? { ...item, outcome: { kind: "failed", text: STOPPED_TEXT } }
          : item
      )
    );
  }, [setList]);
  const clear = useCallback((): void => {
    stop();
    setList(() => []);
  }, [setList, stop]);
  const retry = useCallback(
    (key: string): void => {
      if (queueRef.current.includes(key)) return;

      update(key, { outcome: undefined });
      queueRef.current.push(key);
      pump().catch(() => {
        // empty
      });
    },
    [pump, update]
  );

  useEffect(() => {
    mountedRef.current = true;
    controllerRef.current = new AbortController();

    return () => {
      mountedRef.current = false;
      queueRef.current = [];
      controllerRef.current.abort();
      fingerprinterRef.current?.close();
      fingerprinterRef.current = undefined;
    };
  }, []);

  return { addFiles, addPaths, clear, items, retry, running, stop };
};

export default useAutoScan;
