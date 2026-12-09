import { type LaunchFile, pickOpen } from "apps/automusic/os";


const chosen = new Map<string, string>();

export const chosenFile = (path: string): string | undefined =>
  chosen.get(path);

export const fileName = (path: string): string =>
  path.slice(path.lastIndexOf("/") + 1);

const extensionOf = (path: string): string => {
  const name = fileName(path);
  const dot = name.lastIndexOf(".");
  const extension = dot > 0 ? name.slice(dot).toLowerCase() : "";

  return /^\.[\da-z]{1,10}$/.test(extension) ? extension : "";
};

export const chooseFile = async (
  path: string
): Promise<LaunchFile | undefined> => {
  const extension = extensionOf(path);
  const picked = await pickOpen(extension ? [extension] : []);

  if (!picked) return undefined;

  chosen.set(path, picked.handle);

  return picked;
};

export const forgetChosenFiles = (): void => chosen.clear();
