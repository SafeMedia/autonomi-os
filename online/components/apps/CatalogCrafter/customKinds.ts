import { join } from "path";
import {
  CATALOGS_FOLDER,
  DEFAULT_KIND_FOLDER,
  DEFAULT_KIND_ICON,
  type FieldSpec,
  type KindInfo,
  kindSchemaOf,
  parseKindSchema,
} from "components/apps/CatalogCrafter/kinds";


export const KINDS_FOLDER = `${CATALOGS_FOLDER}/Kinds`;
export const KIND_FILE_VERSION = 1;
export const MAX_KIND_FILE_BYTES = 256 * 1024;
export const NOT_A_KIND_TEXT =
  'The file is not a kind of catalog: it has no "catalogKind": 1 and an "id".';
const MOST_KINDS = 200;

export type KindFileSystem = {
  readdir: (path: string) => Promise<string[]>;
  readFile: (path: string) => Promise<Buffer>;
};

export type DraftField = {
  id: string;
  key: string;
  label: string;
  optionsText: string;
  placeholder: string;
  type: FieldSpec["type"];
  unit?: FieldSpec["unit"];
};

export type KindDraft = {
  appName: string;
  appPid: string;
  existing?: string;
  fields: DraftField[];
  folder: string;
  icon?: string;
  imageKey: string;
  itemName: string;
  itemNamePlural: string;
  itemsKey: string;
  name: string;
};

let nextFieldId = 1;

const fieldId = (): string => {
  const id = `field-${nextFieldId}`;

  nextFieldId += 1;

  return id;
};

const plain = (text: string): string =>
  text.normalize("NFKD").replaceAll(/[\u0300-\u036F]/g, "");

export const slugOf = (name: string): string =>
  plain(name)
    .toLowerCase()
    .replaceAll(/[^\da-z]+/g, "-")
    .replaceAll(/^-+|-+$/g, "")
    .replace(/^[^a-z]+/, "")
    .slice(0, 40);

export const keyOf = (text: string): string => {
  const words = plain(text)
    .replaceAll(/[^\da-z]+/gi, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
  const key = words
    .map((word, index) =>
      index === 0
        ? word.toLowerCase()
        : word[0].toUpperCase() + word.slice(1).toLowerCase()
    )
    .join("")
    .replace(/^\d+/, "");

  return key.slice(0, 40);
};

export const newKindDraft = (): KindDraft => ({
  appName: "",
  appPid: "",
  fields: [],
  folder: DEFAULT_KIND_FOLDER,
  imageKey: "",
  itemName: "",
  itemNamePlural: "",
  itemsKey: "",
  name: "",
});

export const newDraftField = (): DraftField => ({
  id: fieldId(),
  key: "",
  label: "",
  optionsText: "",
  placeholder: "",
  type: "text",
});

export const draftOf = (info: KindInfo): KindDraft => ({
  appName: info.app?.name ?? "",
  appPid: info.app?.pid ?? "",
  existing: info.kind,
  fields: info.fields.map((spec) => ({
    id: fieldId(),
    key: spec.key,
    label: spec.label,
    optionsText: (spec.options ?? []).join(", "),
    placeholder: spec.placeholder ?? "",
    type: spec.type,
    ...(spec.unit && { unit: spec.unit }),
  })),
  folder: info.folder,
  ...(info.icon !== DEFAULT_KIND_ICON && { icon: info.icon }),
  imageKey: info.imageKey,
  itemName: info.itemName,
  itemNamePlural: info.itemNamePlural,
  itemsKey: info.itemsKey,
  name: info.name,
});

export const draftDefaults = (
  draft: KindDraft
): {
  id: string;
  imageKey: string;
  itemNamePlural: string;
  itemsKey: string;
} => {
  const itemNamePlural =
    draft.itemNamePlural.trim() ||
    (draft.itemName.trim() ? `${draft.itemName.trim()}s` : "");

  return {
    id: draft.existing ?? slugOf(draft.name),
    imageKey: draft.imageKey.trim() || "image",
    itemNamePlural,
    itemsKey: draft.itemsKey.trim() || keyOf(itemNamePlural) || "items",
  };
};

export const infoOfDraft = (draft: KindDraft): KindInfo | string => {
  const defaults = draftDefaults(draft);
  const appName = draft.appName.trim();
  const appPid = draft.appPid.trim();

  if (!draft.name.trim()) return "The kind needs a name.";
  if ((appName === "") !== (appPid === "")) {
    return "The app that opens the kind needs both its name and its process id, or neither.";
  }

  return parseKindSchema(defaults.id, {
    ...(appName && { app: { name: appName, pid: appPid } }),
    fields: draft.fields.map((field) => ({
      key: field.key.trim() || keyOf(field.label),
      label: field.label.trim(),
      options: field.optionsText
        .split(",")
        .map((option) => option.trim())
        .filter(Boolean),
      placeholder: field.placeholder.trim(),
      type: field.type,
      ...(field.unit && { unit: field.unit }),
    })),
    folder: draft.folder.trim() || DEFAULT_KIND_FOLDER,
    ...(draft.icon && { icon: draft.icon }),
    imageKey: defaults.imageKey,
    itemName: draft.itemName.trim(),
    itemNamePlural: defaults.itemNamePlural,
    itemsKey: defaults.itemsKey,
    name: draft.name.trim(),
  });
};

export const serializeKind = (info: KindInfo): string =>
  `${JSON.stringify(
    { catalogKind: KIND_FILE_VERSION, id: info.kind, ...kindSchemaOf(info) },
    undefined,
    2
  )}\n`;

export const kindFileName = (info: Pick<KindInfo, "kind">): string =>
  `${info.kind}.json`;

export const kindPath = (info: Pick<KindInfo, "kind">): string =>
  join(KINDS_FOLDER, kindFileName(info));

export const parseKindText = (
  text: string
): { info: KindInfo } | { problem: string } => {
  let json: unknown;

  try {
    json = JSON.parse(text.startsWith("﻿") ? text.slice(1) : text);
  } catch {
    return { problem: "The file is not a JSON file." };
  }
  if (
    typeof json !== "object" ||
    json === null ||
    Array.isArray(json) ||
    (json as Record<string, unknown>).catalogKind !== KIND_FILE_VERSION
  ) {
    return { problem: NOT_A_KIND_TEXT };
  }

  const { catalogKind, id, ...schema } = json as Record<string, unknown>;
  const info = parseKindSchema(id, schema);

  return typeof info === "string" ? { problem: info } : { info };
};

export const findKinds = async (fs: KindFileSystem): Promise<KindInfo[]> => {
  const names = (await fs.readdir(KINDS_FOLDER).catch(() => [] as string[]))
    .filter((name) => name.toLowerCase().endsWith(".json"))
    .sort((one, other) => one.localeCompare(other))
    .slice(0, MOST_KINDS);
  const kinds: KindInfo[] = [];

  for (const name of names) {
    try {
      // eslint-disable-next-line no-await-in-loop
      const bytes = await fs.readFile(join(KINDS_FOLDER, name));
      const parsed =
        bytes.length > MAX_KIND_FILE_BYTES
          ? undefined
          : parseKindText(bytes.toString("utf8"));

      if (
        parsed &&
        "info" in parsed &&
        name === kindFileName(parsed.info) &&
        !kinds.some(({ kind }) => kind === parsed.info.kind)
      ) {
        kinds.push(parsed.info);
      }
    } catch {
      // empty
    }
  }

  return kinds.sort((one, other) => one.name.localeCompare(other.name));
};
