import {
  BACKUP_EXTENSION,
  BACKUP_NOT_WRITTEN_TEXT,
  type Catalog,
  MAX_CATALOG_BYTES,
  NOT_WRITTEN_TEXT,
  parseCatalog,
  type SavedCatalog,
  serializeCatalog,
  sourceKey,
  TOO_LARGE_TEXT,
  UNREADABLE_TEXT,
  updateTracks,
} from "apps/automusic/catalog";
import {
  applyHeld,
  dropHeld,
  hold,
  type Learned,
  withLearned,
} from "apps/automusic/held";
import {
  createFile,
  errorCode,
  errorText,
  readFile,
  statFile,
  writeFile,
} from "apps/automusic/os";


const isGone = (error: unknown): boolean =>
  errorCode(error) === "denied" || errorCode(error) === "not-found";

export const unreadableText = (error: unknown): string =>
  isGone(error) && errorText(error)
    ? `${UNREADABLE_TEXT.replace(/\.$/, "")}: ${errorText(error)}.`
    : UNREADABLE_TEXT;
export const notSavedText = (error: unknown, otherwise: string): string =>
  isGone(error) && errorText(error)
    ? `The catalog was not saved: ${errorText(error)}.`
    : otherwise;

export const KEPT_AS_IT_WAS_TEXT =
  "You kept the catalog as it was when the OS asked: AutoMusic saves no change to it in this window. Open it again to save changes.";
export const BACKUP_STORAGE_FULL_TEXT =
  "The catalog was not saved: the copy of the version before could not be kept, as AutoMusic's storage is full (raise its limit in the App Store, or clear its cover cache).";

export type CatalogShown = {
  catalog?: Catalog;
  loading: boolean;
  problem?: string;
  readOnly: boolean;
};

export type CatalogFileOptions = {
  backup?: (bytes: Uint8Array) => Promise<void>;
  bytes?: ArrayBuffer | Uint8Array;
  handle: string;
  made?: boolean;
  name: string;
  onGone?: (error: unknown) => void;
};

const settled = (): void => undefined;

const textOf = (bytes: Uint8Array): string =>
  new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes);

export const backupName = (name: string): string => {
  const safe = [...name]
    .map((character) =>
      String.raw`\/:*?"<>|`.includes(character) ||
      (character.codePointAt(0) ?? 0) < 32
        ? "_"
        : character
    )
    .join("")
    .replace(/^[\s.]+/, "")
    .slice(0, 190)
    .replace(/[\s.]+$/, "");

  return `${safe || "catalog.json"}${BACKUP_EXTENSION}`;
};

const catalogIn = (
  bytes: Uint8Array
): { catalog: Catalog; text: string } | { problem: string } => {
  if (bytes.length > MAX_CATALOG_BYTES) return { problem: TOO_LARGE_TEXT };

  const text = textOf(bytes);
  const parsed = parseCatalog(text);

  return "problem" in parsed ? parsed : { catalog: parsed.catalog, text };
};

const readBytes = async (
  handle: string
): Promise<{ problem: string } | Uint8Array> => {
  const { size } = await statFile(handle);

  if (size > MAX_CATALOG_BYTES) return { problem: TOO_LARGE_TEXT };

  return readFile(handle);
};

export class CatalogFile {
  public readonly handle: string;

  public readonly name: string;

  private readonly backup?: (bytes: Uint8Array) => Promise<void>;

  private readonly onGone?: (error: unknown) => void;

  private file?: Catalog;

  private readonly listeners = new Set<() => void>();

  private queue: Promise<unknown> = Promise.resolve();

  private shown: CatalogShown;

  private written: boolean;

  public constructor({
    backup,
    bytes,
    handle,
    made = false,
    name,
    onGone,
  }: CatalogFileOptions) {
    this.backup = backup;
    this.onGone = onGone;
    this.handle = handle;
    this.name = name;
    this.written = made;
    this.shown = { loading: true, readOnly: false };

    if (bytes) {
      this.show(catalogIn(new Uint8Array(bytes)));
    } else {
      this.reload();
    }
  }

  public get writable(): boolean {
    return this.written && !this.shown.readOnly;
  }

  public change(
    changeOf: (current: Catalog) => Catalog
  ): Promise<SavedCatalog> {
    return this.queued(() => this.save(changeOf));
  }

  public getState(): CatalogShown {
    return this.shown;
  }

  public learn(key: string, learned: Learned): void {
    const listed =
      this.file?.tracks.some(({ source }) => sourceKey(source) === key) ??
      false;

    if (this.writable && listed) {
      this.change((current) =>
        updateTracks(current, key, (track) => withLearned(track, learned))
      );
      return;
    }

    hold(key, learned);
    if (this.file && listed) this.show({ catalog: this.file });
  }

  public reload(): Promise<void> {
    this.update({ loading: true });

    return this.queued(async () => {
      try {
        const bytes = await readBytes(this.handle);

        this.show("problem" in bytes ? bytes : catalogIn(bytes));
      } catch (error) {
        this.show({ problem: unreadableText(error) });
        this.gone(error);
      }
    });
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);

    return () => this.listeners.delete(listener);
  }

  private gone(error: unknown): void {
    if (isGone(error)) this.onGone?.(error);
  }

  private queued<T>(work: () => Promise<T>): Promise<T> {
    const run = this.queue.then(work, work);

    this.queue = run.then(settled, settled);

    return run;
  }

  private async save(
    changeOf: (current: Catalog) => Catalog
  ): Promise<SavedCatalog> {
    if (this.shown.readOnly) {
      return { problem: KEPT_AS_IT_WAS_TEXT, state: "refused" };
    }

    let bytes: Uint8Array;

    try {
      const read = await readBytes(this.handle);

      if ("problem" in read) return { problem: read.problem, state: "refused" };

      bytes = read;
    } catch (error) {
      this.gone(error);

      return { problem: unreadableText(error), state: "failed" };
    }

    const read = catalogIn(bytes);

    if ("problem" in read) return { problem: read.problem, state: "refused" };

    const current = read.catalog;
    const next = changeOf(current);

    if (next === current) {
      this.show({ catalog: current });

      return { catalog: current, state: "unchanged" };
    }

    const { catalog: toWrite, keys } = applyHeld(next);
    const text = serializeCatalog(toWrite);
    const written = new TextEncoder().encode(text);

    if (written.length > MAX_CATALOG_BYTES) {
      return { problem: TOO_LARGE_TEXT, state: "refused" };
    }

    const reread = parseCatalog(text);

    if ("problem" in reread) {
      return { problem: reread.problem, state: "refused" };
    }

    try {
      await (this.backup
        ? this.backup(bytes)
        : createFile(backupName(this.name), bytes));
    } catch (error) {
      if (isGone(error)) {
        this.gone(error);

        return {
          problem: notSavedText(error, BACKUP_NOT_WRITTEN_TEXT),
          state: "failed",
        };
      }

      return {
        problem:
          errorCode(error) === "quota"
            ? BACKUP_STORAGE_FULL_TEXT
            : BACKUP_NOT_WRITTEN_TEXT,
        state: "failed",
      };
    }

    try {
      await writeFile(this.handle, written);
    } catch (error) {
      if (errorCode(error) !== "denied" || this.written) {
        this.gone(error);

        return {
          problem: notSavedText(error, NOT_WRITTEN_TEXT),
          state: "failed",
        };
      }

      this.update({ readOnly: true });

      return { problem: KEPT_AS_IT_WAS_TEXT, state: "refused" };
    }

    this.written = true;
    dropHeld(keys);
    this.show({ catalog: reread.catalog });

    return { catalog: reread.catalog, state: "saved" };
  }

  private show(read: { catalog: Catalog } | { problem: string }): void {
    if ("problem" in read) {
      this.file = undefined;
      this.update({
        catalog: undefined,
        loading: false,
        problem: read.problem,
      });
    } else {
      this.file = read.catalog;
      this.update({
        catalog: applyHeld(read.catalog).catalog,
        loading: false,
        problem: undefined,
      });
    }
  }

  private update(changes: Partial<CatalogShown>): void {
    this.shown = { ...this.shown, ...changes };
    this.listeners.forEach((listener) => {
      try {
        listener();
      } catch {
        // empty
      }
    });
  }
}
