import { readFileSync } from "fs";
import { join } from "path";
import type * as SandboxedFunctions from "components/system/Apps/SandboxedApp/functions";
import {
  type LaunchServices,
  loadAppLaunch,
} from "components/system/Apps/SandboxedApp/useAppLaunch";
import type * as FileSystemContext from "contexts/fileSystem";
import type * as AppStorageModule from "utils/apps/appStorage";
import { validateManifest } from "utils/apps/manifest";
import type * as PackStore from "utils/apps/packStore";
import { type InstalledApp } from "utils/apps/packStore";


const mockOrder: string[] = [];
const mockStorage: Record<string, string> = {};

jest.mock<Partial<typeof FileSystemContext>>("contexts/fileSystem", () => ({
  useFileSystemActions: jest.fn(),
}));
jest.mock<Partial<typeof AppStorageModule>>("utils/apps/appStorage", () => ({
  getAppStorage: () => {
    mockOrder.push("storage read");

    return Promise.resolve({ ...mockStorage });
  },
}));
jest.mock<Partial<typeof PackStore>>("utils/apps/packStore", () => ({
  ...jest.requireActual<typeof PackStore>("utils/apps/packStore"),
  getPackFiles: () => Promise.resolve({ "index.html": new Blob(["<p>"]) }),
}));
jest.mock<Partial<typeof SandboxedFunctions>>(
  "components/system/Apps/SandboxedApp/functions",
  () => ({
    ...jest.requireActual<typeof SandboxedFunctions>(
      "components/system/Apps/SandboxedApp/functions"
    ),
    getBootstrapText: () => Promise.resolve("// bootstrap"),
  })
);

const recordOf = (manifest: unknown): InstalledApp => {
  const validation = validateManifest(manifest);

  if (!validation.ok) throw new Error(validation.errors.join("; "));

  return {
    grants: {},
    identity: validation.manifest.id,
    installedAt: 1,
    manifest: validation.manifest,
    packHash: "1".repeat(64),
    source: "bundled",
    updatedAt: 1,
    version: validation.manifest.version,
  };
};

const AUTOTUBE = recordOf(
  JSON.parse(
    readFileSync(
      join(process.cwd(), "packs", "autotube", "manifest.json"),
      "utf8"
    )
  )
);
const PAINT = recordOf({
  entry: "index.html",
  id: "paint",
  name: "Paint",
  permissions: [],
  publisher: "Tests",
  sdk: 1,
  version: "1.0.0",
});

const servicesFor = (app: InstalledApp): LaunchServices => ({
  getInstalledApp: () => Promise.resolve(app),
  installBuiltInApp: () => Promise.resolve(app),
  isBuiltInApp: () => true,
  migrateAutoTube: () => {
    mockOrder.push("carried over");
    mockStorage.watchState = "carried";

    return Promise.resolve();
  },
});

const readFile = (): Promise<Buffer> => Promise.reject(new Error("ENOENT"));

describe("an app's launch", () => {
  beforeEach(() => {
    mockOrder.length = 0;
    Object.keys(mockStorage).forEach((key) => delete mockStorage[key]);
  });

  it("carries what the OS's own AutoTube kept into its pack's storage before it reads that storage for the frame", async () => {
    const launch = await loadAppLaunch(
      "autotube",
      "",
      readFile,
      servicesFor(AUTOTUBE)
    );

    expect(mockOrder).toStrictEqual(["carried over", "storage read"]);
    expect(launch.info.storage).toStrictEqual({ watchState: "carried" });
  });

  it("carries nothing over for another app", async () => {
    const launch = await loadAppLaunch(
      "paint",
      "",
      readFile,
      servicesFor(PAINT)
    );

    expect(mockOrder).toStrictEqual(["storage read"]);
    expect(launch.info.storage).toStrictEqual({});
  });
});
