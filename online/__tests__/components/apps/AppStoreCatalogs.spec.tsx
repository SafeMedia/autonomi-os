import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ThemeProvider } from "styled-components";
import {
  installServedFetch,
  serveCatalogs,
} from "__tests__/utils/apps/servedCatalogs";
import AppDetails from "components/apps/AppStore/AppDetails";
import {
  DEFAULT_CATALOGS_HEADING,
  HIDDEN_TEXT,
} from "components/apps/AppStore/DefaultCatalogs";
import { type StoreApp } from "components/apps/AppStore/functions";
import type * as InstalledAppsModule from "hooks/useInstalledApps";
import type * as IconModule from "styles/common/Icon";
import defaultTheme from "styles/defaultTheme";
import {
  HIDDEN_CATALOGS_KEY,
  resetDefaultCatalogs,
} from "utils/apps/defaultCatalogs";
import { type AppManifest, validateManifest } from "utils/apps/manifest";


jest.mock<Partial<typeof InstalledAppsModule>>(
  "hooks/useInstalledApps",
  () => ({
    loadAppIcon: () => Promise.resolve(undefined),
  })
);
jest.mock<Partial<typeof IconModule>>("styles/common/Icon", () => ({
  __esModule: true,
  default: ({ src }: { src?: string }) => <img alt="" data-icon={src} />,
}));

const manifestOf = (value: unknown): AppManifest => {
  const validation = validateManifest(value);

  if (!validation.ok) throw new Error(validation.errors.join("; "));

  return validation.manifest;
};

const RADIO = manifestOf({
  catalogs: [
    {
      id: "classics",
      kind: "music",
      path: "catalogs/classics.json",
      title: "Classics",
    },
    {
      id: "free-music",
      kind: "music",
      path: "catalogs/free.json",
      title: "Not listed",
    },
  ],
  entry: "index.html",
  id: "radio-app",
  name: "Radio",
  permissions: [],
  publisher: "Tests",
  sdk: 1,
  version: "1.0.0",
});

const storeApp = (manifest: AppManifest): StoreApp => ({
  icon: "/System/Icons/automusic.webp",
  id: manifest.id,
  installed: {
    grants: {},
    identity: manifest.id,
    installedAt: 1,
    manifest,
    packHash: "0".repeat(64),
    updatedAt: 1,
    version: manifest.version,
  },
  name: manifest.name,
  publisher: manifest.publisher,
  state: "installed",
  version: manifest.version,
});

let container: HTMLDivElement;
let root: Root;
let removeFetch: () => void;

const settle = async (): Promise<void> => {
  for (let round = 0; round < 4; round += 1) {
    // eslint-disable-next-line no-await-in-loop
    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 0);
      });
    });
  }
};

const render = async (app: StoreApp): Promise<void> => {
  act(() => {
    root.render(
      <ThemeProvider theme={defaultTheme}>
        <AppDetails
          app={app}
          busy={false}
          onAutoAcceptChange={jest.fn()}
          onChooseFolder={jest.fn()}
          onClearData={jest.fn()}
          onForgetFolder={jest.fn()}
          onGrantsChange={jest.fn()}
          onOpen={jest.fn()}
          onStorageLimitChange={jest.fn()}
          onUninstall={jest.fn()}
          onUpdate={jest.fn()}
        />
      </ThemeProvider>
    );
  });
  await settle();
};

const listed = (): string[][] =>
  [...container.querySelectorAll(".default-catalogs li")].map((item) =>
    [...item.children].map(({ textContent }) => textContent ?? "")
  );

const press = async (label: string): Promise<void> => {
  const button = container.querySelector<HTMLButtonElement>(
    `button[aria-label='${label}']`
  );

  if (!button) throw new Error(`No button "${label}"`);

  act(() => button.click());
  await settle();
};

describe("the App Store's details of an app's default catalogs", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    localStorage.removeItem(HIDDEN_CATALOGS_KEY);
    resetDefaultCatalogs();
    serveCatalogs([
      {
        app: "radio-app",
        id: "free-music",
        kind: "music",
        text: '{"version":1,"title":"Free music","tracks":[]}',
        title: "Free music",
      },
      {
        app: "ruffle",
        id: "open-flash",
        kind: "flash",
        text: '{"version":1,"kind":"flash","movies":[]}',
        title: "Open Flash",
      },
    ]);
    removeFetch = installServedFetch();
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    removeFetch();
  });

  it("lists the OS's for the app's id, then its manifest's, each id once, each with Hide", async () => {
    await render(storeApp(RADIO));

    expect(container.textContent).toContain(DEFAULT_CATALOGS_HEADING);
    expect(listed()).toStrictEqual([
      ["Free music", "Hide"],
      ["Classics", "Hide"],
    ]);
  });

  it("hides one, kept in this browser as the app reads it, and shows it again", async () => {
    await render(storeApp(RADIO));
    await press("Hide Free music");

    expect(listed()[0]).toStrictEqual(["Free music", HIDDEN_TEXT, "Show"]);
    expect(
      JSON.parse(localStorage.getItem(HIDDEN_CATALOGS_KEY) ?? "{}")
    ).toStrictEqual({ "radio-app:free-music": true });

    await press("Show Free music");

    expect(listed()[0]).toStrictEqual(["Free music", "Hide"]);
    expect(localStorage.getItem(HIDDEN_CATALOGS_KEY)).toBeNull();
  });

  it("lists nothing for an app with none", async () => {
    await render(storeApp(manifestOf({ ...RADIO, catalogs: [], id: "plain" })));

    expect(container.textContent).not.toContain(DEFAULT_CATALOGS_HEADING);
  });
});
