import { loadAntCore } from "utils/apps/antCore";
import { normalizeAutonomiAddress } from "utils/apps/autonomiSource";
import { deriveListKeys, type ListKeys } from "utils/apps/listKey";
import {
  type BackupQuestion,
  fileSaveTexts,
  publishList,
  readListAddress,
} from "utils/apps/listPointer";


export const APP_POINTER_DOMAIN = "autonomi-os/app-pointer/v1";
const ID_PATTERN = /^[\da-f]{32}$/;

export type AppPointerSave = {
  appId: string;
  appName: string;
  bytes: Uint8Array;
  confirm: (question: BackupQuestion) => Promise<boolean>;
  contentType: string;
  id?: string;
  name: string;
  onStatus?: (text: string) => void;
  signal: AbortSignal;
};

export type AppPointerSaved = {
  address: string;
  id: string;
  pointer: string;
};

export const isPointerId = (value: unknown): value is string =>
  typeof value === "string" && ID_PATTERN.test(value);

export const newPointerId = (): string =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, "0")
  ).join("");

const utf8 = (text: string): Uint8Array =>
  Uint8Array.from(Buffer.from(text, "utf8"));

export const appPointerKeys = async (
  appId: string,
  id: string,
  onStatus?: (text: string) => void
): Promise<ListKeys> => {
  const wallet = await deriveListKeys({ onStatus });
  const parts = [
    utf8(APP_POINTER_DOMAIN),
    wallet.ownerSeed,
    utf8(appId),
    Uint8Array.of(0),
    utf8(id),
  ];
  const joined = new Uint8Array(
    parts.reduce((total, part) => total + part.length, 0)
  );
  let at = 0;

  for (const part of parts) {
    joined.set(part, at);
    at += part.length;
  }

  const ownerSeed = new Uint8Array(
    await crypto.subtle.digest("SHA-256", joined)
  );

  joined.fill(0);

  const { glue } = await loadAntCore();
  const pointerAddress = normalizeAutonomiAddress(
    glue.pointerAddress(ownerSeed)
  );

  if (!pointerAddress) {
    ownerSeed.fill(0);
    throw new Error("The pointer's address could not be worked out.");
  }

  return Object.freeze({
    listKey: wallet.listKey,
    ownerSeed,
    pointerAddress,
    wallet: wallet.wallet,
  });
};

export const saveAppPointerVersion = async ({
  appId,
  appName,
  bytes,
  confirm,
  contentType,
  id = newPointerId(),
  name,
  onStatus,
  signal,
}: AppPointerSave): Promise<AppPointerSaved> => {
  const keys = await appPointerKeys(appId, id, onStatus);

  try {
    const outcome = await publishList(
      bytes,
      keys,
      {
        confirm,
        onStatus: (text) => onStatus?.(text),
        signal,
      },
      {
        contentType,
        fileName: name,
        source: appName,
        texts: fileSaveTexts(name),
      }
    );

    if (outcome.status !== "published") {
      const error = new Error(outcome.text);

      error.name = outcome.status === "cancelled" ? "AbortError" : "Error";
      throw error;
    }

    return { address: outcome.listAddress, id, pointer: keys.pointerAddress };
  } finally {
    keys.ownerSeed.fill(0);
  }
};

export const resolvePointerAddress = async (
  pointer: string,
  signal?: AbortSignal
): Promise<string | undefined> =>
  (await readListAddress(pointer, { signal })) ?? undefined;
