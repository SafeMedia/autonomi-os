import type * as AntSdk from "@withautonomi/ant-browser-sdk";
import type * as AntCoreModule from "ant-core-wasm";


type Sdk = typeof AntSdk;

export type AntCoreGlue = Pick<
  typeof AntCoreModule,
  | "BrowserNetworkClient"
  | "decodeMerklePaymentReceipt"
  | "encryptPublicFile"
  | "initSync"
  | "parseWebRtcDirectMultiaddr"
  | "pointerAddress"
>;

export type AntCore = { glue: AntCoreGlue; sdk: Sdk };

export const ANT_CORE_ERROR_NAME = "AntCoreError";
export const GLUE_NOT_READY_TEXT =
  "The Autonomi core the OS snapshot needs did not start here, so nothing was done.";
export const CORE_NOT_LOADED_TEXT =
  "The Autonomi core could not be loaded, so nothing was done.";

const antCoreError = (text: string, cause?: unknown): Error =>
  Object.assign(new Error(text, cause === undefined ? undefined : { cause }), {
    name: ANT_CORE_ERROR_NAME,
  });

export const isAntCoreError = (error: unknown): error is Error =>
  error instanceof Error && error.name === ANT_CORE_ERROR_NAME;

const isGlueInitialised = (glue: Pick<AntCoreGlue, "initSync">): boolean => {
  try {
    return Boolean(glue.initSync(undefined as never));
  } catch {
    return false;
  }
};

let loading: Promise<AntCore> | undefined;

const load = async (): Promise<AntCore> => {
  let sdk: Sdk;
  let glue: AntCoreGlue;

  try {
    sdk = await import("@withautonomi/ant-browser-sdk");
    await sdk.initializeWasm();
    glue = await import("ant-core-wasm");
  } catch (error) {
    throw antCoreError(CORE_NOT_LOADED_TEXT, error);
  }

  if (!isGlueInitialised(glue)) throw antCoreError(GLUE_NOT_READY_TEXT);

  return { glue, sdk };
};

export const loadAntCore = (): Promise<AntCore> => {
  if (!loading) {
    const next = load();

    loading = next;
    next.catch(() => {
      if (loading === next) loading = undefined;
    });
  }

  return loading;
};

export const resetAntCore = (): void => {
  loading = undefined;
};
