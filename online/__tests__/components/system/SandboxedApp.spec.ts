import {
  type AppDialogs,
  appDialogUi,
  type AppMessage,
  appWindowSizeFor,
  BOOTSTRAP_PATH,
  bootstrapUrl,
  buildAppDocument,
  buildWrapperDocument,
  createNonce,
  dialogsLeavingFullscreen,
  escapeHtml,
  escapeInlineScript,
  exitFullscreenToApp,
  getBootstrapText,
  grantedFoldersFor,
  grantsFor,
  handshakeFor,
  isNonce,
  launchArgumentsFor,
  launchEventFor,
  launchInfoFor,
  launchUploadsFor,
  mayResizeAppWindow,
  openFileEventFor,
  RELAY_NAME,
  toInlineJson,
  toLaunchFile,
  windowGestureCheck,
  windowRoom,
  windowTitleFor,
} from "components/system/Apps/SandboxedApp/functions";
import { type AppDialogAnswer } from "components/system/Dialogs/AppDialog/types";
import { createFolderHandleTable } from "utils/apps/folderGrants";
import { type AppManifest, validateManifest } from "utils/apps/manifest";
import { type InstalledApp } from "utils/apps/packStore";
import { buildCsp } from "utils/apps/policy";
import { BRIDGE_VERSION, HANDSHAKE_TYPE } from "utils/apps/protocol";

const manifestOf = (value: unknown): AppManifest => {
  const result = validateManifest(value);

  if (!result.ok) throw new Error(result.errors.join("; "));

  return result.manifest;
};

const MANIFEST = manifestOf({
  adapter: "os/adapter.js",
  bootstrap: { emscripten: true },
  entry: "index.html",
  icon: "icon.png",
  id: "demo-app",
  name: "Demo App",
  permissions: [
    { key: "storage" },
    { key: "pointerLock" },
    { hosts: ["cdn.example"], key: "internet.hosts" },
  ],
  publisher: "Tests",
  sdk: 1,
  version: "2.0.0",
});

const APP: InstalledApp = {
  grants: { "internet.hosts": false, pointerLock: true, storage: true },
  identity: "demo-app",
  installedAt: 1,
  manifest: MANIFEST,
  packHash: "b".repeat(64),
  source: "bundled",
  updatedAt: 1,
  version: "2.0.0",
};

const CSP = buildCsp(MANIFEST, APP.grants);
const NONCE = "0123456789abcdef0123456789abcdef";
const ORIGIN = "https://os.example";
const BOOTSTRAP = `(() => { const t = "${HANDSHAKE_TYPE}"; /* </script> inside */ })();`;

const parse = (html: string): Document =>
  new DOMParser().parseFromString(html, "text/html");

const cspOf = (doc: Document): null | string | undefined =>
  doc
    .querySelector('meta[http-equiv="Content-Security-Policy"]')
    ?.getAttribute("content");

describe("createNonce", () => {
  it("makes 32 hex characters that differ each time", () => {
    const first = createNonce();

    expect(isNonce(first)).toBe(true);
    expect(createNonce()).not.toBe(first);
    expect(isNonce("0123456789abcdef0123456789abcdeg")).toBe(false);
    expect(isNonce(NONCE.toUpperCase())).toBe(false);
  });
});

describe("escaping", () => {
  it("escapes attribute text", () => {
    expect(escapeHtml(`<a href="x">'&`)).toBe(
      "&lt;a href=&quot;x&quot;&gt;&#39;&amp;"
    );
  });

  it("keeps inline JSON inside its script element", () => {
    const separator = String.fromCodePoint(0x20_28);

    expect(toInlineJson({ a: `</script><b>&${separator}` })).toBe(
      String.raw`{"a":"\u003c/script\u003e\u003cb\u003e\u0026\u2028"}`
    );
    expect(JSON.parse(toInlineJson({ a: "</script>" }))).toStrictEqual({
      a: "</script>",
    });
  });

  it("keeps inline script text inside its script element", () => {
    expect(escapeInlineScript('x = "</script>"; y = "</SCRIPT>"')).toBe(
      String.raw`x = "<\/script>"; y = "<\/SCRIPT>"`
    );
  });
});

describe("buildWrapperDocument", () => {
  it("carries the policy, fills the window and defines the relay", () => {
    const html = buildWrapperDocument(CSP);
    const doc = parse(html);

    expect(html.startsWith("<!doctype html>")).toBe(true);
    expect(cspOf(doc)).toBe(CSP);
    expect(doc.querySelector("script")?.textContent).toContain(
      `window.${RELAY_NAME}=function(frame,message,transfer){frame.contentWindow.postMessage(message,"*",transfer)}`
    );
    expect(doc.querySelector("style")?.textContent).toContain("height:100%");
    expect(doc.body.children).toHaveLength(0);
  });

  it("cannot be broken out of by the policy text", () => {
    const doc = parse(buildWrapperDocument('x"><script>alert(1)</script>'));

    expect(doc.querySelectorAll("script")).toHaveLength(1);
    expect(cspOf(doc)).toBe('x"><script>alert(1)</script>');
  });
});

describe("buildAppDocument", () => {
  const html = buildAppDocument({
    bootstrap: BOOTSTRAP,
    csp: CSP,
    nonce: NONCE,
    origin: ORIGIN,
  });
  const doc = parse(html);

  it("starts with the doctype and the policy", () => {
    expect(html.startsWith("<!doctype html>")).toBe(true);
    expect(cspOf(doc)).toBe(CSP);
    expect(doc.querySelector("base")).toBeNull();
    expect(doc.body.children).toHaveLength(0);
  });

  it("holds the OS config and then the bootstrap, nothing else", () => {
    const [config, bootstrap, ...rest] = doc.querySelectorAll("script");

    expect(config.textContent).toBe(
      `window.__OS={"nonce":"${NONCE}","origin":"${ORIGIN}"};`
    );
    expect(bootstrap.textContent).toBe(
      BOOTSTRAP.replace("</script>", String.raw`<\/script>`)
    );
    expect(rest).toHaveLength(0);
  });

  it.each([
    ["nonce", { nonce: "short", origin: ORIGIN }],
    ["origin", { nonce: NONCE, origin: "null" }],
    ["origin", { nonce: NONCE, origin: "https://os.example/path" }],
  ])("refuses a bad %s", (field, options) => {
    expect(() =>
      buildAppDocument({ bootstrap: "", csp: CSP, ...options })
    ).toThrow(field);
  });
});

describe("windowTitleFor", () => {
  it("falls back to the app name for an empty title", () => {
    expect(windowTitleFor("", "Paint")).toBe("Paint");
    expect(windowTitleFor("  ", "Paint")).toBe("Paint");
  });

  it("appends the app name unless the title names it as a part", () => {
    expect(windowTitleFor("Paint", "Paint")).toBe("Paint");
    expect(windowTitleFor("untitled - Paint", "Paint")).toBe(
      "untitled - Paint"
    );
    expect(windowTitleFor("Ruffle - movie", "Ruffle")).toBe("Ruffle - movie");
    expect(windowTitleFor("Level 3", "Space Cadet")).toBe(
      "Level 3 - Space Cadet"
    );
  });

  it.each([
    ["Autonomi OS - Unlock wallet", "e", "Autonomi OS - Unlock wallet - e"],
    ["Sign in to Paintball", "Paint", "Sign in to Paintball - Paint"],
    [
      "ClassiCube (Singleplayer)",
      "ClassiCube",
      "ClassiCube (Singleplayer) - ClassiCube",
    ],
  ])("still names the app when %s merely contains %s", (title, name, shown) => {
    expect(windowTitleFor(title, name)).toBe(shown);
  });
});

describe("windowGestureCheck", () => {
  const appFrame = document.createElement("iframe");
  const otherFrame = document.createElement("iframe");
  const check = (
    focused: Element | undefined,
    foreground: boolean,
    activation: boolean,
    frame: Element | undefined = appFrame
  ): boolean =>
    windowGestureCheck({
      activeElement: () => focused,
      frame: () => frame,
      isForeground: () => foreground,
      pageHasActivation: () => activation,
    })();

  it("counts a gesture in the app's own window", () => {
    expect(check(appFrame, true, true)).toBe(true);
  });

  it.each([
    ["another app's frame", otherFrame],
    ["the OS page itself", document.body],
    ["nothing", undefined],
  ])(
    "ignores a gesture while the focus is in %s",
    (_label, focused: Element | undefined) => {
      expect(check(focused, true, true)).toBe(false);
    }
  );

  it("ignores a gesture while the window is in the background", () => {
    expect(check(appFrame, false, true)).toBe(false);
  });

  it("needs a recent gesture", () => {
    expect(check(appFrame, true, false)).toBe(false);
  });

  it("refuses once the window's frame is gone", () => {
    expect(check(undefined, true, true, undefined)).toBe(false);
  });
});

describe("handshake and launch info", () => {
  it("builds the handshake the bootstrap checks", () => {
    expect(handshakeFor(NONCE)).toStrictEqual({
      nonce: NONCE,
      type: HANDSHAKE_TYPE,
      version: BRIDGE_VERSION,
    });
  });

  it("reports every requested permission with its grant", () => {
    expect(grantsFor(MANIFEST, APP.grants)).toStrictEqual({
      "internet.hosts": false,
      pointerLock: true,
      storage: true,
    });
    expect(grantsFor(MANIFEST, { gamepad: true })).toStrictEqual({
      "internet.hosts": false,
      pointerLock: false,
      storage: false,
    });
  });

  it("hands over only the manifest fields the bootstrap needs", () => {
    const files = { "index.html": new Blob(["<p>hi</p>"]) };

    expect(launchInfoFor(APP, files, { theme: "dark" })).toStrictEqual({
      appId: "demo-app",
      files,
      folders: [],
      grants: { "internet.hosts": false, pointerLock: true, storage: true },
      manifest: {
        adapter: "os/adapter.js",
        bootstrap: { emscripten: true },
        entry: "index.html",
        name: "Demo App",
      },
      storage: { theme: "dark" },
      storageLimit: 50 * 1024 * 1024,
      type: "init",
    });
  });

  it("hands over the storage limit the user set in place of the manifest's", () => {
    const limit = 200 * 1024 * 1024;

    expect(
      launchInfoFor({ ...APP, storageLimitBytes: limit }, {}, {}).storageLimit
    ).toBe(limit);
    expect(
      launchInfoFor(
        {
          ...APP,
          manifest: {
            ...MANIFEST,
            permissions: [{ key: "storage", quota: 5 }],
          },
        },
        {},
        {}
      ).storageLimit
    ).toBe(5);
  });

  it("hands over the folders the user granted, each with the launch's handle", () => {
    const handles = createFolderHandleTable();
    const app: InstalledApp = {
      ...APP,
      folders: [
        { at: 1, folder: "/Users/Public/Videos" },
        { at: 2, folder: "/Users/Public/Music" },
      ],
      grants: { ...APP.grants, "files.folder": true },
      manifest: {
        ...MANIFEST,
        permissions: [...MANIFEST.permissions, { key: "files.folder" }],
      },
    };
    const folders = grantedFoldersFor(app, handles);

    expect(folders.map(({ folder }) => folder)).toStrictEqual([
      "/Users/Public/Videos",
      "/Users/Public/Music",
    ]);
    expect(handles.resolve(folders[0].handle)).toBe("/Users/Public/Videos");
    expect(launchInfoFor(app, {}, {}, folders).folders).toBe(folders);
  });

  it("hands over no folder while files.folder is off", () => {
    const app: InstalledApp = {
      ...APP,
      folders: [{ at: 1, folder: "/Users/Public/Videos" }],
      grants: { ...APP.grants, "files.folder": false },
      manifest: {
        ...MANIFEST,
        permissions: [...MANIFEST.permissions, { key: "files.folder" }],
      },
    };

    expect(grantedFoldersFor(app, createFolderHandleTable())).toStrictEqual([]);
  });

  it("copies file bytes into a buffer of their own and keeps the handle", () => {
    const backing = new Uint8Array([9, 8, 7, 6, 5]);
    const handle = createNonce();
    const file = toLaunchFile("save.dat", backing.subarray(1, 4), handle);

    expect(file.name).toBe("save.dat");
    expect(file.handle).toBe(handle);
    expect([...new Uint8Array(file.bytes)]).toStrictEqual([8, 7, 6]);
    expect(file.bytes).not.toBe(backing.buffer);
  });
});

describe("launch arguments", () => {
  const ADDRESS =
    "52af8a181c6171f8e12896ca734cdf60839c3b324dfbeadf857226dfc7cb453b";

  it("gives an Autonomi address the window was opened at as a link to it", () => {
    expect(
      launchArgumentsFor({ autonomiAddress: ADDRESS.toUpperCase() })
    ).toStrictEqual([`autonomi://${ADDRESS}`]);
    expect(
      launchArgumentsFor({ autonomiAddress: `ant://${ADDRESS}` })
    ).toStrictEqual([`autonomi://${ADDRESS}`]);
  });

  it("gives nothing for no address, or text that is none", () => {
    expect(launchArgumentsFor({})).toStrictEqual([]);
    expect(launchArgumentsFor({ autonomiAddress: "not one" })).toStrictEqual(
      []
    );
    expect(launchArgumentsFor({ autonomiAddress: 42 })).toStrictEqual([]);
  });

  it("puts the file and the arguments in the launch, each only when there is one", () => {
    const file = toLaunchFile("a.json", new Uint8Array([1]), createNonce());

    expect(launchEventFor(undefined, [])).toStrictEqual({ type: "launch" });
    expect(launchEventFor(file, [`autonomi://${ADDRESS}`])).toStrictEqual({
      arguments: [`autonomi://${ADDRESS}`],
      file,
      type: "launch",
    });
  });

  it("puts what the link that opened the window names in the launch, its address among the arguments too", () => {
    const link = { address: ADDRESS, start: 90, title: "Talk" };

    expect(
      launchEventFor(
        undefined,
        launchArgumentsFor({ autonomiAddress: ADDRESS }),
        [],
        link
      )
    ).toStrictEqual({
      arguments: [`autonomi://${ADDRESS}`],
      link,
      type: "launch",
    });
    expect(
      launchEventFor(undefined, [], [], { playlist: ADDRESS })
    ).toStrictEqual({ link: { playlist: ADDRESS }, type: "launch" });
  });

  it("gives another file for a window open already with the address it was kept from, as the launch has it (H1, RESULTS-55)", () => {
    const file = toLaunchFile(
      "DBViewer-52af8a18.sqlite",
      new Uint8Array([1]),
      createNonce()
    );

    expect(
      openFileEventFor(file, launchArgumentsFor({ autonomiAddress: ADDRESS }))
    ).toStrictEqual({
      arguments: [`autonomi://${ADDRESS}`],
      file,
      type: "open-file",
    });
  });

  it("gives another file with no arguments at all when it came with no address", () => {
    const file = toLaunchFile("cities.csv", new Uint8Array([1]), createNonce());

    expect(openFileEventFor(file, launchArgumentsFor({}))).toStrictEqual({
      file,
      type: "open-file",
    });
    expect(
      openFileEventFor(file, launchArgumentsFor({ autonomiAddress: "not one" }))
    ).not.toHaveProperty("arguments");
  });
});

describe("upload outcomes at launch", () => {
  const OUTCOME = {
    address: "c".repeat(64),
    at: 1,
    name: "film.mp4",
    requestId: "up-1",
    size: 9,
  };
  const uploader: InstalledApp = {
    ...APP,
    grants: { ...APP.grants, "autonomi.upload": true },
    manifest: {
      ...MANIFEST,
      permissions: [...MANIFEST.permissions, { key: "autonomi.upload" }],
    },
    uploads: [OUTCOME],
  };

  it("gives the app the outcomes it has not acknowledged, in its launch", () => {
    const uploads = launchUploadsFor(uploader);

    expect(uploads).toStrictEqual([OUTCOME]);
    expect(launchEventFor(undefined, [], uploads)).toStrictEqual({
      type: "launch",
      uploads: [OUTCOME],
    });
  });

  it("gives none while the app may not upload", () => {
    expect(
      launchUploadsFor({
        ...uploader,
        grants: { ...uploader.grants, "autonomi.upload": false },
      })
    ).toStrictEqual([]);
  });
});

describe("bootstrapUrl", () => {
  it("asks for the bootstrap by the hash of its content", () => {
    expect(bootstrapUrl("0123456789abcdef")).toBe(
      `${BOOTSTRAP_PATH}?v=0123456789abcdef`
    );
  });

  it("asks for the path alone where the build gave no hash", () => {
    expect(bootstrapUrl("")).toBe(BOOTSTRAP_PATH);
  });
});

describe("getBootstrapText", () => {
  it("rejects a failed fetch and text that is not the bootstrap", async () => {
    const failing = jest.fn(() => Promise.reject(new Error("offline")));
    const wrong = jest.fn(() => Promise.resolve("console.log(1)"));

    await expect(getBootstrapText(failing)).rejects.toThrow("offline");
    await expect(getBootstrapText(wrong)).rejects.toThrow(
      "not the OS bootstrap"
    );
  });

  it("fetches once and keeps the text", async () => {
    const fetchText = jest.fn(() => Promise.resolve(BOOTSTRAP));

    await expect(getBootstrapText(fetchText)).resolves.toBe(BOOTSTRAP);
    await expect(getBootstrapText(fetchText)).resolves.toBe(BOOTSTRAP);
    expect(fetchText).toHaveBeenCalledTimes(1);
    expect(fetchText).toHaveBeenCalledWith(bootstrapUrl());
  });
});

const COST = { kind: "estimate" } as unknown as Parameters<
  AppDialogs["askPrice"]
>[0]["cost"];
const QUESTION = { appName: "Demo", cost: COST, name: "a.mp4", size: 5 };
const PICK = { mode: "open" } as unknown as Parameters<
  AppDialogs["pickFile"]
>[0];

const dialogsOf = (
  leave: () => Promise<unknown> = () => Promise.resolve(false)
): {
  dialogs: AppDialogs;
  order: string[];
  shown: Record<keyof AppDialogs, jest.Mock>;
} => {
  const order: string[] = [];
  const note = (name: keyof AppDialogs, result: unknown): jest.Mock =>
    jest.fn(() => {
      order.push(name);

      return result;
    });
  const shown = {
    askLargeUpload: note("askLargeUpload", Promise.resolve(true)),
    askPrice: note("askPrice", Promise.resolve(true)),
    connectWallet: note("connectWallet", Promise.resolve("0xabc")),
    message: note("message", Promise.resolve({ ok: true })),
    openAutonomi: note("openAutonomi", undefined),
    openCatalogEditor: note("openCatalogEditor", undefined),
    pickFile: note("pickFile", Promise.resolve(["/a.mp4"])),
    share: note("share", undefined),
    storageFull: note("storageFull", undefined),
  };
  const dialogs = dialogsLeavingFullscreen(shown, async () => {
    await leave();
    order.push("left full screen");
  });

  return { dialogs, order, shown };
};

const settle = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 0);
  });

describe("the OS dialogs and windows an app opens from full screen", () => {
  it.each<[keyof AppDialogs, unknown[]]>([
    ["pickFile", [PICK]],
    ["askPrice", [QUESTION, new AbortController().signal]],
    [
      "askLargeUpload",
      [
        { appName: "AutoTube", name: "film.mp4", size: 300_000_000 },
        new AbortController().signal,
      ],
    ],
    ["connectWallet", []],
    ["message", [{ kind: "confirm", message: "Demo App says:\n\nSure?" }]],
    ["storageFull", [{ limit: 10, used: 12 }]],
    ["openAutonomi", ["ab".repeat(32)]],
    ["openCatalogEditor", ["/Users/Public/Music/AutoMusic.json"]],
    ["share", [{ address: "ab".repeat(32), title: "Talk" }]],
  ])(
    "open %s once the window has left full screen, as the app asked",
    async (name, args) => {
      const { dialogs, order, shown } = dialogsOf();

      await (dialogs[name] as (...given: unknown[]) => unknown)(...args);
      await settle();

      expect(order).toStrictEqual(["left full screen", name]);
      expect(shown[name]).toHaveBeenCalledWith(...args);
    }
  );

  it("wait for the window to have left full screen", async () => {
    const leaving: { done?: () => void } = {};
    const { dialogs, shown } = dialogsOf(
      () =>
        new Promise<void>((resolve) => {
          leaving.done = resolve;
        })
    );
    const answer = dialogs.pickFile(PICK);

    await settle();

    const before = shown.pickFile.mock.calls.length;

    leaving.done?.();

    await expect(answer).resolves.toStrictEqual(["/a.mp4"]);
    expect(before).toBe(0);
  });

  it("give the app the dialog's answer", async () => {
    const { dialogs } = dialogsOf();

    await expect(
      Promise.all([
        dialogs.askPrice(QUESTION, new AbortController().signal),
        dialogs.connectWallet(),
        dialogs.pickFile(PICK),
      ])
    ).resolves.toStrictEqual([true, "0xabc", ["/a.mp4"]]);
  });

  it("show the dialog all the same when the window could not leave full screen", async () => {
    const { dialogs, shown } = dialogsOf(() =>
      Promise.reject(new Error("not allowed"))
    );

    await expect(dialogs.pickFile(PICK)).resolves.toStrictEqual(["/a.mp4"]);
    dialogs.storageFull({ limit: 10, used: 12 });
    await settle();

    expect(shown.storageFull).toHaveBeenCalledTimes(1);
  });
});

describe("the app's dialogs, drawn by the OS", () => {
  it("shows the app's alert, confirm and prompt as the OS's window, each answered as the browser's were", async () => {
    const ask = jest.fn((message: AppMessage) =>
      Promise.resolve<AppDialogAnswer>(
        message.kind === "prompt" ? { ok: true, value: "typed" } : { ok: true }
      )
    );
    const ui = appDialogUi(ask);

    await ui.alert("Demo App says:\n\nSaved.");

    await expect(ui.confirm("Demo App says:\n\nSure?")).resolves.toBe(true);
    await expect(ui.prompt("Demo App says:\n\nName?", "a")).resolves.toBe(
      "typed"
    );
    expect(ask.mock.calls.map(([message]) => message)).toStrictEqual([
      { kind: "alert", message: "Demo App says:\n\nSaved." },
      { kind: "confirm", message: "Demo App says:\n\nSure?" },
      { defaultValue: "a", kind: "prompt", message: "Demo App says:\n\nName?" },
    ]);
  });

  it("answers Cancel as the browser did: false, and null for a prompt", async () => {
    const ui = appDialogUi(() => Promise.resolve({ ok: false }));

    await expect(ui.confirm("Sure?")).resolves.toBe(false);
    await expect(ui.prompt("Name?", "a")).resolves.toBeNull();
  });

  it("asks the OS's questions about what the app asked for with their yes named, and the act inside its click", async () => {
    const ask = jest.fn((_message: AppMessage) =>
      Promise.resolve<AppDialogAnswer>({ ok: true })
    );
    const onYes = jest.fn();

    await expect(
      appDialogUi(ask).confirm("Demo App wants to open a link", {
        onYes,
        yes: "Open",
      })
    ).resolves.toBe(true);
    expect(ask).toHaveBeenCalledWith({
      kind: "question",
      message: "Demo App wants to open a link",
      onYes,
      yes: "Open",
    });
  });

  it("leaves full screen from the strip's Exit, then gives the app's frame the focus", async () => {
    const order: string[] = [];

    await exitFullscreenToApp(
      (on) => {
        order.push(`full screen ${String(on)}`);

        return Promise.resolve(false);
      },
      () => order.push("the app")
    )();

    expect(order).toStrictEqual(["full screen false", "the app"]);
  });
});

describe("an app's window resized at its request (window.resize)", () => {
  const SHOWN = {
    foreground: true,
    fullscreen: false,
    maximized: false,
    minimized: false,
  };

  it("is resized only in front, and neither maximized, minimized nor full screen", () => {
    expect(mayResizeAppWindow(SHOWN)).toBe(true);
    expect(
      [
        { foreground: false },
        { fullscreen: true },
        { maximized: true },
        { minimized: true },
      ].map((state) => mayResizeAppWindow({ ...SHOWN, ...state }))
    ).toStrictEqual([false, false, false, false]);
  });

  it("has the work area above the taskbar, less what lies before the window's corner", () => {
    expect(windowRoom()).toStrictEqual({ height: 738, width: 1024 });
    expect(windowRoom({ x: 224, y: 138 })).toStrictEqual({
      height: 600,
      width: 800,
    });
    expect(windowRoom({ x: -40, y: -10 })).toStrictEqual({
      height: 738,
      width: 1024,
    });
  });

  it("puts the title bar above the content, within the room and the OS's smallest window", () => {
    const options = {
      lockAspectRatio: false,
      room: { height: 500, width: 700 },
      titleBarHeight: 30,
    };

    expect(
      appWindowSizeFor({ height: 300, width: 400 }, options)
    ).toStrictEqual({
      content: { height: 300, width: 400 },
      window: { height: 330, width: 400 },
    });
    expect(
      appWindowSizeFor({ height: 900, width: 900 }, options)
    ).toStrictEqual({
      content: { height: 470, width: 700 },
      window: { height: 500, width: 700 },
    });
    expect(
      appWindowSizeFor({ height: 100, width: 100 }, options).window.width
    ).toBe(166);
  });
});
