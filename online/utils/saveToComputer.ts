import { MILLISECONDS_IN_SECOND, SHORTCUT_EXTENSION } from "utils/constants";
import { bufferToUrl, cleanUpBufferUrl, getExtension } from "utils/functions";


export type ComputerSave =
  | { how: "cancelled" }
  | { how: "chosen"; name: string }
  | { how: "downloaded"; late?: true; name: string };

const clickStillCounts = (): boolean =>
  (navigator as { userActivation?: UserActivation }).userActivation?.isActive ??
  true;

const errorNamed = (error: unknown, name: string): boolean =>
  (error as { name?: unknown } | undefined)?.name === name;

const handToDownloads = (contents: Buffer, name: string): void => {
  const link = document.createElement("a");
  const href = bufferToUrl(contents);

  link.href = href;
  link.download = name;

  link.click();
  link.remove();

  setTimeout(() => cleanUpBufferUrl(href), MILLISECONDS_IN_SECOND);
};

export const computerFileName = (fileName?: string): string =>
  fileName
    ? getExtension(fileName)
      ? fileName
      : `${fileName}.zip`
    : "download.zip";

export const saveToComputer = async (
  contents: Buffer,
  fileName?: string
): Promise<ComputerSave> => {
  const name = computerFileName(fileName);
  const extension = getExtension(name);

  if (!window.showSaveFilePicker || extension === SHORTCUT_EXTENSION) {
    handToDownloads(contents, name);

    return { how: "downloaded", name };
  }
  if (!clickStillCounts()) {
    handToDownloads(contents, name);

    return { how: "downloaded", late: true, name };
  }

  let handle: FileSystemFileHandle;

  try {
    handle = await window.showSaveFilePicker({
      id: "SaveFilePicker",
      startIn: "desktop",
      suggestedName: name,
    });
  } catch (error) {
    if (errorNamed(error, "AbortError")) return { how: "cancelled" };

    handToDownloads(contents, name);

    return errorNamed(error, "SecurityError")
      ? { how: "downloaded", late: true, name }
      : { how: "downloaded", name };
  }

  const writer = await handle.createWritable();

  try {
    await writer.write(contents as BufferSource);
    await writer.close();
  } catch (error) {
    await writer.abort().catch(() => {
      // empty
    });

    throw error;
  }

  return { how: "chosen", name: handle.name || name };
};

export const notSavedOnComputerText = (error: unknown): string => {
  const { message } = (error ?? {}) as { message?: unknown };
  const why =
    typeof message === "string"
      ? message.replace(/^Error:\s*/, "").replace(/\.$/, "")
      : "";

  return why
    ? `Not saved on this computer: ${why}.`
    : "Not saved on this computer.";
};
