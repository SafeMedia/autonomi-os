import {
  type Catalog,
  MAX_CATALOG_BYTES,
  MAX_TITLE_LENGTH,
  parseCatalog,
} from "apps/autotube/catalog";
import { inOs, os, type Os, type OsDefaultCatalog } from "apps/autotube/os";


export const VIDEOS_KIND = "videos";

export type DefaultCatalog = {
  address?: string;
  catalog: Catalog;
  from: string;
  hidden: boolean;
  id: string;
  title: string;
};

const ADDRESS = /^[\da-f]{64}$/;

const NOTHING = (): void => {
  // empty
};

const unsupported = (message: string): Error =>
  Object.assign(new Error(message), { code: "unsupported" });

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const catalogsOf = (): Os["catalogs"] => (inOs() ? os().catalogs : undefined);

export const hasDefaults = (): boolean =>
  inOs() && typeof os().catalogs?.defaults === "function";

const listOf = (answer: unknown): unknown[] => {
  if (Array.isArray(answer)) return answer;

  return isRecord(answer) && Array.isArray(answer.catalogs)
    ? answer.catalogs
    : [];
};

const defaultOf = (given: unknown): DefaultCatalog | undefined => {
  if (!isRecord(given)) return undefined;

  const { address, from, hidden, id, kind, text, title } = given as Partial<
    Record<keyof OsDefaultCatalog, unknown>
  >;

  if (
    kind !== VIDEOS_KIND ||
    typeof id !== "string" ||
    !id ||
    typeof text !== "string" ||
    text.length > MAX_CATALOG_BYTES
  ) {
    return undefined;
  }

  const parsed = parseCatalog(text);

  if ("problem" in parsed) return undefined;

  const named = typeof title === "string" ? title.trim() : "";

  return {
    ...(typeof address === "string" && ADDRESS.test(address) && { address }),
    catalog: parsed.catalog,
    from: typeof from === "string" ? from : "os",
    hidden: hidden === true,
    id,
    title: (named || parsed.catalog.title || id).slice(0, MAX_TITLE_LENGTH),
  };
};

export const readDefaults = async (): Promise<DefaultCatalog[]> => {
  const catalogs = catalogsOf();

  if (typeof catalogs?.defaults !== "function") return [];

  let answer: unknown;

  try {
    answer = await catalogs.defaults();
  } catch {
    return [];
  }

  const seen = new Set<string>();

  return listOf(answer).flatMap((given) => {
    const read = defaultOf(given);

    if (!read || seen.has(read.id)) return [];

    seen.add(read.id);

    return [read];
  });
};

export const hideDefault = async (id: string): Promise<void> => {
  const catalogs = catalogsOf();

  if (typeof catalogs?.hide === "function") {
    await catalogs.hide(id);
    return;
  }

  throw unsupported("This version of the OS hides no catalog");
};

export const showDefault = async (id: string): Promise<void> => {
  const catalogs = catalogsOf();

  if (typeof catalogs?.show === "function") {
    await catalogs.show(id);
    return;
  }

  throw unsupported("This version of the OS shows no catalog");
};

export const onDefaultsChange = (listener: () => void): (() => void) => {
  const catalogs = hasDefaults() ? catalogsOf() : undefined;

  if (typeof catalogs?.onChange !== "function") return NOTHING;

  try {
    const stop = catalogs.onChange(() => listener());

    return typeof stop === "function" ? stop : NOTHING;
  } catch {
    return NOTHING;
  }
};
