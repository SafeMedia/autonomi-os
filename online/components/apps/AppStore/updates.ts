import {
  importedEntries,
  mergeCatalog,
  PACKS_INDEX_URL,
  parseCatalog,
} from "components/apps/AppStore/functions";
import { importedCatalogs } from "utils/apps/importedCatalogs";
import { listInstalledApps } from "utils/apps/packStore";
import { isShippedAppId } from "utils/apps/registryState";
import { withBasePath } from "utils/basePath";


export type AppUpdate = { id: string; name: string; version: string };

const osCatalog = async (): Promise<{
  entries: ReturnType<typeof parseCatalog>;
  ids: Set<string>;
}> => {
  const response = await fetch(withBasePath(PACKS_INDEX_URL), {
    cache: "no-cache",
  });

  if (!response.ok) throw new Error(`HTTP ${response.status}`);

  const json: unknown = await response.json();

  if (!Array.isArray(json)) throw new Error("not a list of apps");

  return {
    entries: parseCatalog(json),
    ids: new Set(
      json.flatMap((entry: unknown) =>
        typeof entry === "object" &&
        entry !== null &&
        typeof (entry as { id?: unknown }).id === "string"
          ? [(entry as { id: string }).id]
          : []
      )
    ),
  };
};

export const availableUpdates = async (): Promise<AppUpdate[]> => {
  const [{ entries, ids }, installed] = await Promise.all([
    osCatalog(),
    listInstalledApps(),
  ]);
  const imported = importedEntries(
    importedCatalogs(),
    (id) => ids.has(id) || isShippedAppId(id),
    installed
  );

  return mergeCatalog([...entries, ...imported.entries], installed)
    .filter(({ state }) => state === "update")
    .map(({ id, name, version }) => ({ id, name, version }))
    .sort((a, b) => a.name.localeCompare(b.name));
};
