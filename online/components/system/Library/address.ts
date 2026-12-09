import { loadAntCore } from "utils/apps/antCore";
import { readAutonomiHead } from "utils/apps/autonomiMedia";
import {
  isAutonomiDownloadError,
  normalizeAutonomiAddress,
} from "utils/apps/autonomiSource";


export const NOT_ADDRESSED_TEXT = "The file's address could not be worked out.";

export const addressOfBytes = async (bytes: Uint8Array): Promise<string> => {
  const { glue } = await loadAntCore();
  const address = normalizeAutonomiAddress(
    (glue.encryptPublicFile(bytes) as { address?: unknown }).address
  );

  if (!address) throw new Error(NOT_ADDRESSED_TEXT);

  return address;
};

export const existsOnAutonomi = async (
  address: string,
  signal?: AbortSignal
): Promise<boolean> => {
  try {
    await readAutonomiHead(address, { signal });

    return true;
  } catch (error) {
    if (isAutonomiDownloadError(error) && error.reason === "not-found") {
      return false;
    }

    throw error;
  }
};
