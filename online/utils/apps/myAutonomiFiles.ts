import { basename } from "path";
import {
  antDisplayName,
  type AntEntry,
  type AntManifest,
  decodeManifest,
  singleSourceOf,
} from "utils/apps/antManifest";
import { manifestLinkOf, privateLinkOf } from "utils/apps/autonomiLinks";
import { type SyncRecord } from "utils/apps/fileSync";
import {
  type ListedAntFile,
  MAX_ANT_FILE_BYTES,
} from "utils/apps/privateAntFiles";
import {
  isPrivateUpload,
  type UploadedFile,
  uploadedFileOf,
  uploadedFileOfSource,
  uploadKeyOf,
} from "utils/apps/uploadedFile";
import { type UploadItem } from "utils/apps/uploads";


export type MyFileKind = "private" | "public" | "unread";

export type UnreadReason = "large" | "unreadable";

export type MyFile = {
  address?: string;
  antBytes?: Uint8Array;
  antPaths: string[];
  count?: number;
  from?: string;
  id: string;
  kind: MyFileKind;
  name: string;
  paths: string[];
  record?: { name: string; size: number; uploaded: UploadedFile };
  size?: number;
  source?: string;
  unread?: UnreadReason;
  uploadedAt?: number;
};

export type MyFilesFilter = "all" | "ant" | "private" | "public";

export const MY_FILES_FILTERS: readonly {
  id: MyFilesFilter;
  label: string;
}[] = [
  { id: "all", label: "All" },
  { id: "public", label: "Public" },
  { id: "private", label: "Private" },
  { id: "ant", label: "Autonomi files (.ant)" },
];

const ADDRESS = /^[\da-f]{64}$/;
const byNameOrder = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: "base",
});

const byPath = (a: { path: string }, b: { path: string }): number =>
  a.path < b.path ? -1 : a.path > b.path ? 1 : 0;

const sizeOf = (entry: AntEntry): number | undefined => {
  const { size } = entry;

  if (typeof size === "bigint") {
    return size <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(size) : undefined;
  }

  return typeof size === "number" && Number.isSafeInteger(size) && size >= 0
    ? size
    : undefined;
};

const manifestOf = (bytes: Uint8Array): AntManifest | undefined => {
  try {
    return decodeManifest(bytes);
  } catch {
    return undefined;
  }
};

const uploadOf = (entry: AntEntry): undefined | UploadedFile => {
  try {
    return uploadedFileOfSource(entry.source);
  } catch {
    return undefined;
  }
};

export const myFilesOf = ({
  antFiles,
  history,
  records,
}: {
  antFiles: readonly ListedAntFile[];
  history: readonly UploadItem[];
  records: ReadonlyMap<string, SyncRecord>;
}): MyFile[] => {
  const byKey = new Map<string, MyFile>();
  const ownRows: MyFile[] = [];

  const rowOf = (uploaded: UploadedFile, name: string): MyFile => {
    const key = uploadKeyOf(uploaded);
    const known = byKey.get(key);

    if (known) return known;

    const row: MyFile = isPrivateUpload(uploaded)
      ? { antPaths: [], id: key, kind: "private", name, paths: [] }
      : {
          address: uploaded.address,
          antPaths: [],
          id: key,
          kind: "public",
          name,
          paths: [],
        };

    byKey.set(key, row);

    return row;
  };

  for (const record of [...records.values()].sort(byPath)) {
    const uploaded = uploadedFileOf(record);
    const row = rowOf(uploaded, record.name);

    row.paths.push(record.path);
    row.size ??= record.size;
    row.uploadedAt = Math.max(row.uploadedAt ?? 0, record.uploadedAt);
    if (isPrivateUpload(uploaded)) {
      row.record ??= { name: record.name, size: record.size, uploaded };
    }
  }

  for (const item of history) {
    if (
      item.state === "uploaded" &&
      item.address !== undefined &&
      ADDRESS.test(item.address)
    ) {
      const row = rowOf({ address: item.address }, item.name);

      row.size ??= item.size;
      row.source ??= item.source;
      row.uploadedAt ??= item.finishedAt;
      if (row.paths.length === 0 && item.path !== undefined) {
        row.from ??= item.path;
      }
    }
  }

  for (const { bytes, path, size } of [...antFiles].sort(byPath)) {
    const manifest = bytes && manifestOf(bytes);
    const source = manifest && singleSourceOf(manifest);
    const [entry] = manifest?.entries ?? [];
    const uploaded = source && entry && uploadOf(entry);

    if (uploaded && entry) {
      const row = rowOf(
        uploaded,
        entry.path ? basename(entry.path) : antDisplayName(path)
      );

      row.antPaths.push(path);
      row.antBytes ??= bytes;
      row.size ??= sizeOf(entry);
    } else if (manifest && bytes) {
      ownRows.push({
        antBytes: bytes,
        antPaths: [path],
        count: manifest.entries.length,
        id: `ant:${path}`,
        kind: manifest.entries.some(
          (listed) => listed.source.kind === "embedded"
        )
          ? "private"
          : "public",
        name: manifest.name ?? antDisplayName(path),
        paths: [],
      });
    } else {
      ownRows.push({
        antPaths: [path],
        id: `ant:${path}`,
        kind: "unread",
        name: antDisplayName(path),
        paths: [],
        unread: size > MAX_ANT_FILE_BYTES ? "large" : "unreadable",
      });
    }
  }

  return [...byKey.values(), ...ownRows].sort(
    (a, b) => byNameOrder.compare(a.name, b.name) || (a.id < b.id ? -1 : 1)
  );
};

const isShownBy = (file: MyFile, filter: MyFilesFilter): boolean => {
  switch (filter) {
    case "ant":
      return file.antPaths.length > 0;
    case "private":
    case "public":
      return file.kind === filter;
    default:
      return true;
  }
};

export const myFilesShown = (
  files: readonly MyFile[],
  filter: MyFilesFilter,
  query: string
): MyFile[] => {
  const text = query.trim().toLowerCase();

  return files.filter(
    (file) =>
      isShownBy(file, filter) &&
      (text === "" ||
        [file.name, file.address ?? "", ...file.paths, ...file.antPaths].some(
          (said) => said.toLowerCase().includes(text)
        ))
  );
};

export const myFilesCounts = (
  files: readonly MyFile[]
): Record<MyFilesFilter, number> => ({
  all: files.length,
  ant: files.filter((file) => isShownBy(file, "ant")).length,
  private: files.filter((file) => isShownBy(file, "private")).length,
  public: files.filter((file) => isShownBy(file, "public")).length,
});

export const linkOf = (file: MyFile): string | undefined => {
  if (file.address !== undefined) return undefined;

  if (file.record) {
    try {
      return privateLinkOf(
        file.record.name,
        file.record.size,
        file.record.uploaded
      );
    } catch {
      // empty
    }
  }

  return file.antBytes ? manifestLinkOf(file.antBytes) : undefined;
};
