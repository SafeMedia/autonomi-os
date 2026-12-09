import {
  BACKGROUND_DONE_KEY,
  BACKGROUND_OFF_KEY,
  type BackgroundInstall,
  backgroundInstalls,
  resetBackgroundInstalls,
  startBackgroundInstalls,
  subscribeBackgroundInstalls,
} from "components/system/Apps/SandboxedApp/backgroundInstalls";
import { type InstallProgress } from "components/system/Apps/SandboxedApp/lazyInstall";
import {
  APPS_CHANGED_EVENT,
  type AppsChangeDetail,
} from "utils/apps/packStore";
import { type BuiltInApp } from "utils/apps/registryState";


const builtIn = (...ids: string[]): BuiltInApp[] =>
  ids.map((id) => ({ entry: { id } }) as unknown as BuiltInApp);

const done = (): string[] =>
  JSON.parse(localStorage.getItem(BACKGROUND_DONE_KEY) ?? "[]") as string[];

const fakeInstall = (
  fail: ReadonlySet<string> = new Set()
): jest.Mock<Promise<unknown>, [string, (step: InstallProgress) => void]> =>
  jest.fn((id: string, onProgress: (step: InstallProgress) => void) => {
    onProgress({ loaded: 5, phase: "downloading", total: 10 });
    onProgress({ phase: "installing" });

    return fail.has(id)
      ? Promise.reject(new Error("unreachable"))
      : Promise.resolve();
  });

describe("background installs of the apps the OS ships", () => {
  beforeEach(() => {
    localStorage.clear();
    resetBackgroundInstalls();
  });

  it("installs the shipped apps that are not installed, one after another, in catalog order", async () => {
    const install = fakeInstall();

    await startBackgroundInstalls(
      builtIn("paint", "vim", "monaco"),
      new Set(["vim"]),
      {
        install,
      }
    );

    expect(install.mock.calls.map(([id]) => id)).toStrictEqual([
      "paint",
      "monaco",
    ]);
    expect(done().sort()).toStrictEqual(["monaco", "paint", "vim"]);
    expect(backgroundInstalls().size).toBe(0);
  });

  it("does not bring back an app done before (the user uninstalled it)", async () => {
    localStorage.setItem(BACKGROUND_DONE_KEY, JSON.stringify(["paint"]));
    const install = fakeInstall();

    await startBackgroundInstalls(builtIn("paint", "vim"), new Set(), {
      install,
    });

    expect(install.mock.calls.map(([id]) => id)).toStrictEqual(["vim"]);
  });

  it("leaves out an app installed or uninstalled meanwhile, here or in another tab of the OS", async () => {
    const install = jest.fn((id: string) => {
      if (id === "paint") {
        window.dispatchEvent(
          new CustomEvent<AppsChangeDetail>(APPS_CHANGED_EVENT, {
            detail: { change: "uninstalled", identity: "vim" },
          })
        );
        localStorage.setItem(
          BACKGROUND_DONE_KEY,
          JSON.stringify([...done(), "monaco"])
        );
      }

      return Promise.resolve();
    });

    await startBackgroundInstalls(
      builtIn("paint", "vim", "monaco", "ruffle"),
      new Set(),
      { install }
    );

    expect(install.mock.calls.map(([id]) => id)).toStrictEqual([
      "paint",
      "ruffle",
    ]);
    expect(done().sort()).toStrictEqual(["monaco", "paint", "ruffle", "vim"]);
  });

  it("leaves an app installed while its own install is on the way done, also when that install then drops its pack", async () => {
    const install = jest.fn((id: string) => {
      if (id !== "paint") return Promise.resolve();

      (["installed", "uninstalled"] as const).forEach((change) =>
        window.dispatchEvent(
          new CustomEvent<AppsChangeDetail>(APPS_CHANGED_EVENT, {
            detail: { change, identity: "paint" },
          })
        )
      );

      return Promise.reject(
        new Error("Paint could not be installed: it was uninstalled meanwhile")
      );
    });

    await startBackgroundInstalls(builtIn("paint", "vim"), new Set(), {
      install,
    });

    expect(install.mock.calls.map(([id]) => id)).toStrictEqual([
      "paint",
      "vim",
    ]);
    expect(done().sort()).toStrictEqual(["paint", "vim"]);
    expect(backgroundInstalls().size).toBe(0);
  });

  it("tries a failed app again on the next start (it is not marked done)", async () => {
    const install = fakeInstall(new Set(["paint"]));

    await startBackgroundInstalls(builtIn("paint", "vim"), new Set(), {
      install,
    });

    expect(done()).toStrictEqual(["vim"]);
    expect(backgroundInstalls().size).toBe(0);
  });

  it("publishes each app's place: queued, then its install's progress, then gone", async () => {
    const seen: [string, BackgroundInstall | undefined][] = [];
    const unsubscribe = subscribeBackgroundInstalls(() => {
      seen.push(["vim", backgroundInstalls().get("vim")]);
    });

    await startBackgroundInstalls(builtIn("paint", "vim"), new Set(), {
      install: fakeInstall(),
    });
    unsubscribe();

    expect(seen.map(([, step]) => step?.phase)).toStrictEqual([
      "queued",
      "queued",
      "queued",
      "queued",
      "queued",
      "connecting",
      "downloading",
      "installing",
      undefined,
    ]);
  });

  it("runs once per page, and not at all while switched off", async () => {
    const install = fakeInstall();

    localStorage.setItem(BACKGROUND_OFF_KEY, "true");
    await startBackgroundInstalls(builtIn("paint"), new Set(), { install });
    localStorage.removeItem(BACKGROUND_OFF_KEY);
    await startBackgroundInstalls(builtIn("paint"), new Set(), { install });
    await startBackgroundInstalls(builtIn("vim"), new Set(), { install });

    expect(install.mock.calls.map(([id]) => id)).toStrictEqual(["paint"]);
  });
});
