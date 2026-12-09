import { readFileSync } from "fs";
import { join } from "path";
import { keepUploadOutcome } from "components/system/Apps/SandboxedApp/functions";
import {
  type LaunchFileSystem,
  osMigrationServices,
} from "utils/apps/autoTubeMigration";
import { type UploadOutcome } from "utils/apps/protocol";
import type * as SayInConsole from "utils/sayInConsole";
import { sayInConsole } from "utils/sayInConsole";


jest.mock<typeof SayInConsole>("utils/sayInConsole", () => ({
  KEPT_CONSOLE_METHOD: "info",
  sayInConsole: jest.fn(),
}));

const said = jest.mocked(sayInConsole);
const ROOT = process.cwd();
const CONSOLE_CALL = /\bconsole\s*\.\s*\w+\s*\(/;

const source = (path: string): string => readFileSync(join(ROOT, path), "utf8");

describe("the lines the OS promised to say in the console, where they are said", () => {
  beforeEach(() => {
    said.mockClear();
  });

  it("says what the migration carried and left through the helper", () => {
    osMigrationServices({} as LaunchFileSystem).log(
      "[AutoTube] The OS app's watch history could not be read."
    );

    expect(said).toHaveBeenCalledWith(
      "[AutoTube] The OS app's watch history could not be read."
    );
  });

  it("says that an app's upload outcome could not be kept through the helper", async () => {
    const error = new Error("QuotaExceededError");
    const outcome: UploadOutcome = {
      at: 1,
      name: "clip.mp4",
      requestId: "demo-1",
      size: 4,
    };

    keepUploadOutcome("Demo App", () => Promise.reject(error))(outcome);
    await Promise.resolve();
    await Promise.resolve();

    expect(said).toHaveBeenCalledWith(
      "[Demo App] upload outcome not kept",
      error
    );
  });

  it.each([
    ["utils/apps/autoTubeMigration.ts", "utils/sayInConsole"],
    ["components/apps/Webamp/functions.ts", "utils/sayInConsole"],
    ["components/system/Apps/SandboxedApp/functions.ts", "utils/sayInConsole"],
    ["apps/autotube/pendingUploads.ts", "apps/autotube/sayInConsole"],
  ])(
    "writes no console call of its own in %s, its lines said through %s",
    (path, helper) => {
      const text = source(path);

      expect(text).not.toMatch(CONSOLE_CALL);
      expect(text).toContain(`import { sayInConsole } from "${helper}";`);
    }
  );

  it("gives Webamp its skin data back through giveSkinDataBack, writing no console call of its own", () => {
    const text = source("components/apps/Webamp/useWebamp.ts");

    expect(text).not.toMatch(CONSOLE_CALL);
    expect(text).toContain("giveSkinDataBack(");
  });

  it("keeps an app's upload outcomes through keepUploadOutcome, writing no console call of its own", () => {
    const text = source("components/system/Apps/SandboxedApp/index.tsx");

    expect(text).not.toMatch(CONSOLE_CALL);
    expect(text).toContain("recordOutcome: keepUploadOutcome(manifest.name,");
  });
});
