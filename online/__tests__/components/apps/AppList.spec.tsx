import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ThemeProvider } from "styled-components";
import AppList, {
  actionLabel,
  appGroup,
  NO_OTHER_APPS,
  SHIPPED_FROM_NETWORK,
  SHIPPED_FROM_OS,
} from "components/apps/AppStore/AppList";
import {
  type InstalledAppLike,
  mergeCatalog,
  NOT_PUBLISHED,
  parseCatalog,
  type StoreApp,
} from "components/apps/AppStore/functions";
import {
  resetBackgroundInstalls,
  startBackgroundInstalls,
} from "components/system/Apps/SandboxedApp/backgroundInstalls";
import type * as ProcessContext from "contexts/process";
import type * as InstalledApps from "hooks/useInstalledApps";
import type * as IconModule from "styles/common/Icon";
import defaultTheme from "styles/defaultTheme";
import { validateManifest } from "utils/apps/manifest";
import { setBuiltInApps } from "utils/apps/registryState";


const mockOpen = jest.fn();
const PACK_ICON = "data:image/png;base64,QQ==";
const mockLoadAppIcon = jest.fn(() => Promise.resolve(PACK_ICON));

jest.mock<Partial<typeof ProcessContext>>("contexts/process", () => ({
  useProcessesActions: () =>
    ({ open: mockOpen }) as unknown as ReturnType<
      typeof ProcessContext.useProcessesActions
    >,
}));
jest.mock<Partial<typeof InstalledApps>>("hooks/useInstalledApps", () => ({
  loadAppIcon: () => mockLoadAppIcon(),
}));
jest.mock<Partial<typeof IconModule>>("styles/common/Icon", () => ({
  __esModule: true,
  default: ({ src }: { src?: string }) => <img alt="" data-icon={src} />,
}));

const catalogEntry = (id: string, name: string): Record<string, unknown> => ({
  file: `/packs/${id}.zip`,
  icon: "/System/Icons/paint.webp",
  id,
  name,
  permissions: [],
  publisher: "Tests",
  sha256: "a".repeat(64),
  size: 2048,
  version: "1.0.0",
});

const installedOf = (id: string, name: string): InstalledAppLike => {
  const result = validateManifest({
    entry: "index.html",
    id,
    name,
    permissions: [],
    publisher: "Tests",
    sdk: 1,
    version: "1.0.0",
  });

  if (!result.ok) throw new Error(result.errors.join("; "));

  return {
    grants: {},
    identity: id,
    manifest: result.manifest,
    version: "1.0.0",
  };
};

const CATALOG = parseCatalog([
  catalogEntry("paint", "Paint"),
  catalogEntry("vim", "Vim"),
  catalogEntry("store-game", "Store Game"),
]);
const SHIPPED = new Set(["paint", "vim"]);
const KEY = "aoDkDQLvfpFBVvZZ8fsPUVUmmqwsviX6Qye147Y346M";

let container: HTMLDivElement;
let root: Root;
const onAction = jest.fn<void, [StoreApp]>();
const onSelect = jest.fn<void, [StoreApp]>();

const render = (apps: StoreApp[]): void => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => {
    root.render(
      <ThemeProvider theme={defaultTheme}>
        <AppList
          apps={apps}
          busy={false}
          onAction={onAction}
          onSelect={onSelect}
        />
      </ThemeProvider>
    );
  });
};

const button = (label: string): HTMLButtonElement => {
  const match = [...container.querySelectorAll("button")].find(
    (element) => element.getAttribute("aria-label") === label
  );

  if (!match) throw new Error(`No button "${label}"`);

  return match;
};

const metaOf = (name: string): string[] => {
  const row = [...container.querySelectorAll("button.row")].find(
    (element) => element.querySelector(".name")?.textContent === name
  );

  if (!row) throw new Error(`No row for ${name}`);

  return [...row.querySelectorAll(".meta")].map(
    (element) => element.textContent ?? ""
  );
};

const click = (element: Element): void => {
  act(() => {
    element.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true })
    );
  });
};

describe("appGroup and actionLabel", () => {
  it.each([
    [{ id: "paint" }, "other", "Install"],
    [{ id: "store-game" }, "other", "Install"],
    [
      { id: "paint", installed: installedOf("paint", "Paint") },
      "installed",
      "Open",
    ],
    [
      { id: "store-game", installed: installedOf("store-game", "Store Game") },
      "installed",
      "Open",
    ],
  ] as const)("puts %p in %s with %s", (app, group, label) => {
    expect(appGroup(app)).toBe(group);
    expect(actionLabel(app)).toBe(label);
  });
});

describe("the list with built-in apps", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    jest.clearAllMocks();
    setBuiltInApps(
      CATALOG.filter(({ id }) => SHIPPED.has(id)).map((entry) => ({ entry }))
    );
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    setBuiltInApps([]);
  });

  it("lists the installed apps under Installed, the others under Other apps, the OS's own among them", () => {
    render(mergeCatalog(CATALOG, [installedOf("vim", "Vim")]));

    expect(
      [...container.querySelectorAll(".group h3")].map(
        (element) => element.textContent
      )
    ).toStrictEqual(["Installed (1)", "Other apps (2)"]);
    expect(container.querySelectorAll(".badge")).toHaveLength(0);
    expect(button("Open Vim")).toBeDefined();
    expect(button("Install Paint")).toBeDefined();
    expect(button("Install Store Game")).toBeDefined();
  });

  it("shows Other apps with a note while the catalog lists none", () => {
    render(
      mergeCatalog(
        CATALOG.filter(({ id }) => SHIPPED.has(id)),
        [installedOf("paint", "Paint"), installedOf("vim", "Vim")]
      )
    );

    expect(
      [...container.querySelectorAll(".group h3")].map(
        (element) => element.textContent
      )
    ).toStrictEqual(["Installed (2)", "Other apps (0)"]);
    expect(container.querySelector(".group .hint")?.textContent).toBe(
      NO_OTHER_APPS
    );
  });

  it("says an app listed before it is on the Autonomi network is not published yet", () => {
    const listed = parseCatalog([
      {
        ...catalogEntry("later", "Later Game"),
        file: undefined,
        sha256: undefined,
        shipped: false,
      },
    ]);

    render(mergeCatalog([...CATALOG, ...listed], []));

    const meta = [...container.querySelectorAll("button.row")]
      .find((element) => element.textContent?.startsWith("Later Game"))
      ?.querySelector(".meta");

    expect(meta?.textContent).toContain(`${NOT_PUBLISHED} · Version 1.0.0`);
    expect(button("Install Later Game")).toBeDefined();
  });

  it("offers no update of an installed app whose entry is not on the network yet", () => {
    const listed = parseCatalog([
      {
        ...catalogEntry("later", "Later Game"),
        file: undefined,
        sha256: undefined,
        shipped: false,
        version: "1.0.1",
      },
    ]);

    expect(
      mergeCatalog(listed, [installedOf("later", "Later Game")]).map(
        ({ state }) => state
      )
    ).toStrictEqual(["installed"]);
  });

  it("shows the pack's own icon for an installed app the catalog has no picture for", async () => {
    const fromFile = {
      ...installedOf("from-file", "From File"),
      packHash: "f".repeat(64),
    };

    fromFile.manifest = { ...fromFile.manifest, icon: "icon.png" };
    render(mergeCatalog(CATALOG, [fromFile]));
    await act(async () => {
      await Promise.resolve();
    });

    const icon = [...container.querySelectorAll("button.row")]
      .find((element) => element.textContent?.startsWith("From File"))
      ?.querySelector("img");

    expect(icon?.dataset.icon).toBe(PACK_ICON);
    expect(mockLoadAppIcon).toHaveBeenCalledTimes(1);
  });

  it("shows a shipped app's background install as a progress bar in place of its button", async () => {
    let finish: (() => void) | undefined;
    const running = startBackgroundInstalls(
      [{ entry: CATALOG.find(({ id }) => id === "paint") }] as never,
      new Set(),
      {
        install: (_id, onProgress) => {
          onProgress({ loaded: 50, phase: "downloading", total: 100 });

          return new Promise<void>((resolve) => {
            finish = resolve;
          });
        },
      }
    );

    render(mergeCatalog(CATALOG, []));

    const bar = container.querySelector("progress.background");

    expect(bar?.getAttribute("aria-label")).toBe("Paint: Downloading 50%");
    expect(container.querySelector('[aria-label="Install Paint"]')).toBeNull();

    await act(async () => {
      finish?.();
      await running;
    });

    expect(container.querySelector("progress.background")).toBeNull();
    expect(button("Install Paint")).toBeDefined();
    resetBackgroundInstalls();
  });

  it("offers Install for an app the OS ships that is not installed, saying it comes with the OS", () => {
    render(mergeCatalog(CATALOG, []));
    click(button("Install Paint"));

    expect(onAction.mock.calls.map(([app]) => app.id)).toStrictEqual(["paint"]);
    expect(mockOpen).not.toHaveBeenCalled();
    expect(metaOf("Paint")[1]).toBe(SHIPPED_FROM_OS);
    expect(metaOf("Store Game")).toHaveLength(1);
  });

  it("says Install downloads it from the Autonomi network when its entry has an address and a key", () => {
    const listed = parseCatalog([
      {
        ...catalogEntry("paint", "Paint"),
        autonomi: "b".repeat(64),
        publicKey: KEY,
      },
      catalogEntry("vim", "Vim"),
    ]);

    render(mergeCatalog(listed, [installedOf("vim", "Vim")]));

    expect(metaOf("Paint")).toHaveLength(2);
    expect(metaOf("Paint")[1]).toBe(SHIPPED_FROM_NETWORK);
    expect(metaOf("Vim")).toHaveLength(1);
  });

  it("leaves Open of an installed app and Install of a store app to the store", () => {
    render(mergeCatalog(CATALOG, [installedOf("vim", "Vim")]));
    click(button("Open Vim"));
    click(button("Install Store Game"));

    expect(mockOpen).not.toHaveBeenCalled();
    expect(onAction.mock.calls.map(([app]) => app.id)).toStrictEqual([
      "vim",
      "store-game",
    ]);
  });

  it("still leads a built-in row to its install screen", () => {
    render(mergeCatalog(CATALOG, []));

    const row = [...container.querySelectorAll("button.row")].find((element) =>
      element.textContent?.startsWith("Paint")
    );

    if (!row) throw new Error("No row for Paint");

    click(row);

    expect(onSelect.mock.calls[0][0].id).toBe("paint");
  });
});
