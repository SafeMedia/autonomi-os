import { readFileSync } from "fs";
import { join } from "path";


type Request = jest.Mock<Promise<unknown>, [string, unknown, unknown[]?]>;
type Handler = (event: Record<string, unknown>) => void;
type FakeOs = { handlers: Map<string, Handler>; request: Request };
type Hooks = Record<string, jest.Mock>;
type SaveOptions = {
  getBlob: jest.Mock;
  savedCallbackUnreliable: jest.Mock;
} & Record<string, unknown>;
type Network = {
  connection: { nick: string; port: number; server: string; tls: boolean };
  name: string;
};

// eslint-disable-next-line unicorn/prefer-module
const PACKS_DIR = join(__dirname, "../../packs");
const PAINT_ADAPTER = readFileSync(join(PACKS_DIR, "paint/adapter.js"), "utf8");
const KIWI_ADAPTER = readFileSync(
  join(PACKS_DIR, "kiwi-irc/adapter.js"),
  "utf8"
);
const KIWI_MANIFEST = JSON.parse(
  readFileSync(join(PACKS_DIR, "kiwi-irc/manifest.json"), "utf8")
) as { permissions: { hosts?: string[]; key: string }[] };
const FORMATS = [
  { extensions: ["png"], formatID: "image/png", mimeType: "image/png" },
  { extensions: ["bmp", "dib"], formatID: "image/bmp", mimeType: "image/bmp" },
  { extensions: ["BAD EXT"], formatID: "x", mimeType: "x" },
];
const testWindow = window as unknown as Record<string, unknown>;

const bridgeError = (code: string): Error =>
  Object.assign(new Error(code), { code });

const runScript = (source: string): void => {
  // eslint-disable-next-line no-eval
  (0, eval)(source);
};

const flush = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 20);
  });

const encode = (text: string): ArrayBuffer =>
  Uint8Array.from(text, (character) => character.codePointAt(0) ?? 0).buffer;
const decode = (bytes: ArrayBuffer): string =>
  String.fromCodePoint(...new Uint8Array(bytes));

const readBlob = (blob: Blob): Promise<ArrayBuffer> =>
  new Promise((resolve) => {
    const reader = new FileReader();

    reader.addEventListener("load", () =>
      resolve(reader.result as ArrayBuffer)
    );
    // eslint-disable-next-line unicorn/prefer-blob-reading-methods
    reader.readAsArrayBuffer(blob);
  });

const saveOptions = (): SaveOptions => ({
  defaultFileFormatID: "image/png",
  defaultFileName: "current.png",
  dialogTitle: "Save As",
  formats: FORMATS,
  getBlob: jest.fn(() =>
    Promise.resolve(new Blob(["png-bytes"], { type: "image/png" }))
  ),
  savedCallbackUnreliable: jest.fn(),
});

const seededNetworks = (): Network[] =>
  (
    JSON.parse(window.localStorage.getItem("kiwiirc") ?? "{}") as {
      networks: Network[];
    }
  ).networks;

describe("pack adapters", () => {
  beforeAll(() => {
    if (typeof Blob.prototype.arrayBuffer !== "function") {
      Blob.prototype.arrayBuffer = function arrayBuffer(this: Blob) {
        return readBlob(this);
      };
    }
  });

  afterEach(() => {
    for (const key of [
      "os",
      "systemHooks",
      "systemHookDefaults",
      "save_as_prompt",
      "saveAs",
      "open_from_file",
      "file_name",
      "storage_quota_exceeded",
      "kiwi",
    ]) {
      delete testWindow[key];
    }
    window.localStorage.clear();
    document.title = "";
  });

  describe("the Paint adapter", () => {
    let os: FakeOs;
    let defaults: Hooks;
    let hooks: Hooks;

    const install = (): void => {
      const handlers = new Map<string, Handler>();

      os = {
        handlers,
        request: jest.fn<Promise<unknown>, [string, unknown, unknown[]?]>(),
      };
      defaults = {
        setWallpaperCentered: jest.fn(),
        setWallpaperTiled: jest.fn(),
        showOpenFileDialog: jest.fn(() => Promise.resolve({ file: "default" })),
        showSaveFileDialog: jest.fn(),
        writeBlobToHandle: jest.fn(),
      };
      hooks = { ...defaults };
      Object.assign(testWindow, {
        file_name: "current.png",
        open_from_file: jest.fn(),
        os: {
          on: (type: string, handler: Handler) => handlers.set(type, handler),
          request: os.request,
        },
        save_as_prompt: jest.fn(() =>
          Promise.resolve({
            newFileFormatID: "image/png",
            newFileName: "pic.png",
          })
        ),
        saveAs: jest.fn(),
        systemHookDefaults: defaults,
        systemHooks: hooks,
      });
      runScript(PAINT_ADAPTER);
    };

    const answer = (answers: Record<string, unknown>): void => {
      os.request.mockImplementation((method) => {
        const result = answers[method];

        return result instanceof Error
          ? Promise.reject(result)
          : Promise.resolve(result);
      });
    };

    const requestedMethods = (): string[] =>
      os.request.mock.calls.map(([method]) => method);

    it("does nothing without the OS bridge", () => {
      testWindow.systemHooks = { showOpenFileDialog: "untouched" };
      runScript(PAINT_ADAPTER);

      expect(
        (testWindow.systemHooks as Record<string, unknown>).showOpenFileDialog
      ).toBe("untouched");
    });

    it("does nothing without jspaint's hooks", () => {
      testWindow.os = { request: () => Promise.resolve() };

      expect(() => runScript(PAINT_ADAPTER)).not.toThrow();
    });

    it("replaces the file and wallpaper hooks", () => {
      install();

      for (const name of Object.keys(defaults)) {
        expect(hooks[name]).not.toBe(defaults[name]);
      }
    });

    it("shows File > Save As again (the OS picker places the copy) and Help > Help Topics with its separator (the help is our own)", () => {
      install();

      const styles = [...document.head.querySelectorAll("style")]
        .map(({ textContent }) => textContent)
        .join("\n");

      expect(styles).toContain(
        'tr.menu-item[aria-label="Save As"] { display: table-row; }'
      );
      expect(styles).toContain(
        'tr.menu-item[aria-label="Help Topics"] { display: table-row; }'
      );
      expect(styles).toContain(
        'tr.menu-item[aria-label="Help Topics"] + .menu-row { display: table-row; }'
      );
    });

    it("quiets the storage warning and listens for files from the OS", () => {
      install();

      expect(
        (testWindow.storage_quota_exceeded as () => unknown)()
      ).toBeUndefined();
      expect([...os.handlers.keys()].sort()).toStrictEqual([
        "drop",
        "launch",
        "open-file",
      ]);
    });

    it("opens through pick.open with the formats' extensions", async () => {
      install();
      answer({
        "pick.open": {
          bytes: encode("picture"),
          handle: "h1",
          name: "photo.png",
        },
      });

      const result = (await hooks.showOpenFileDialog({ formats: FORMATS })) as {
        file: File;
        fileHandle: string;
      };

      expect(os.request).toHaveBeenCalledWith("pick.open", {
        types: [".png", ".bmp", ".dib"],
      });
      expect(result.fileHandle).toBe("h1");
      expect(result.file.name).toBe("photo.png");
      expect(decode(await readBlob(result.file))).toBe("picture");
      expect(defaults.showOpenFileDialog).not.toHaveBeenCalled();
    });

    it("stays pending when the OS picker is cancelled", async () => {
      install();
      answer({ "pick.open": undefined });

      const settled = jest.fn();

      (hooks.showOpenFileDialog({ formats: FORMATS }) as Promise<unknown>)
        .then(settled)
        .catch(settled);
      await flush();

      expect(settled).not.toHaveBeenCalled();
    });

    it.each(["unsupported", "denied"])(
      "falls back to jspaint's own open dialog when the OS answers %s",
      async (code) => {
        install();
        answer({ "pick.open": bridgeError(code) });

        await expect(
          hooks.showOpenFileDialog({ formats: FORMATS })
        ).resolves.toStrictEqual({ file: "default" });
        await hooks.showOpenFileDialog({ formats: FORMATS });

        expect(defaults.showOpenFileDialog).toHaveBeenCalledTimes(2);
        expect(os.request).toHaveBeenCalledTimes(1);
      }
    );

    it("passes other errors on to jspaint", async () => {
      install();
      answer({ "pick.open": bridgeError("internal") });

      await expect(
        hooks.showOpenFileDialog({ formats: FORMATS })
      ).rejects.toThrow("internal");
      expect(defaults.showOpenFileDialog).not.toHaveBeenCalled();
    });

    it("saves through pick.save after jspaint's own name prompt", async () => {
      install();
      answer({ "pick.save": { handle: "h2", name: "pic (1).png" } });

      const options = saveOptions();

      await hooks.showSaveFileDialog(options);

      expect(testWindow.save_as_prompt).toHaveBeenCalledWith({
        defaultFileFormatID: "image/png",
        defaultFileName: "current.png",
        dialogTitle: "Save As",
        formats: FORMATS,
      });
      expect(options.getBlob).toHaveBeenCalledWith("image/png");
      expect(options.savedCallbackUnreliable).toHaveBeenCalledWith({
        newBlob: expect.any(Blob) as Blob,
        newFileFormatID: "image/png",
        newFileHandle: "h2",
        newFileName: "pic (1).png",
      });
      expect(testWindow.saveAs).not.toHaveBeenCalled();
    });

    it("sends the picture's bytes to pick.save as a transferable", async () => {
      install();
      answer({ "pick.save": { handle: "h2", name: "pic.png" } });

      await hooks.showSaveFileDialog(saveOptions());

      const [method, params, transfer] = os.request.mock.calls[0] as [
        string,
        { bytes: ArrayBuffer; name: string; type: string },
        unknown[],
      ];

      expect(method).toBe("pick.save");
      expect(params.name).toBe("pic.png");
      expect(params.type).toBe("image/png");
      expect(decode(params.bytes)).toBe("png-bytes");
      expect(transfer).toStrictEqual([params.bytes]);
    });

    it("saves a copy through download.save when there is no picker", async () => {
      install();
      answer({
        "download.save": true,
        "pick.save": bridgeError("unsupported"),
      });

      const options = saveOptions();

      await hooks.showSaveFileDialog(options);

      expect(requestedMethods()).toStrictEqual(["pick.save", "download.save"]);
      expect((os.request.mock.calls[1][1] as { name: string }).name).toBe(
        "pic.png"
      );
      expect(options.savedCallbackUnreliable).toHaveBeenCalledWith(
        expect.objectContaining({
          newFileHandle: undefined,
          newFileName: "pic.png",
        })
      );
    });

    it("treats a declined download as a cancelled save", async () => {
      install();
      answer({
        "download.save": false,
        "pick.save": bridgeError("denied"),
      });

      const options = saveOptions();

      await hooks.showSaveFileDialog(options);

      expect(options.savedCallbackUnreliable).not.toHaveBeenCalled();
      expect(testWindow.saveAs).not.toHaveBeenCalled();
    });

    it("uses jspaint's own saving when the OS offers neither method", async () => {
      install();
      answer({
        "download.save": bridgeError("unsupported"),
        "pick.save": bridgeError("unsupported"),
      });

      const options = saveOptions();

      await hooks.showSaveFileDialog(options);

      expect(testWindow.saveAs).toHaveBeenCalledWith(
        expect.any(Blob),
        "pic.png"
      );
      expect(options.savedCallbackUnreliable).toHaveBeenCalledWith(
        expect.objectContaining({
          newFileHandle: undefined,
          newFileName: "pic.png",
        })
      );
    });

    it("hands later saves to jspaint's own dialog once both are refused", async () => {
      install();
      answer({
        "download.save": bridgeError("unsupported"),
        "pick.save": bridgeError("unsupported"),
      });
      await hooks.showSaveFileDialog(saveOptions());

      const again = saveOptions();

      await hooks.showSaveFileDialog(again);

      expect(defaults.showSaveFileDialog).toHaveBeenCalledWith(again);
      expect(again.getBlob).not.toHaveBeenCalled();
      expect(os.request).toHaveBeenCalledTimes(2);
    });

    it("writes back to a handle through pick.save with the handle prefilled", async () => {
      install();
      answer({ "pick.save": { handle: "h3", name: "current.png" } });

      await hooks.writeBlobToHandle(
        "h3",
        new Blob(["new"], { type: "image/png" })
      );

      const [method, params] = os.request.mock.calls[0] as [
        string,
        { handle: string; name: string },
      ];

      expect(method).toBe("pick.save");
      expect(params.handle).toBe("h3");
      expect(params.name).toBe("current.png");
      expect(defaults.writeBlobToHandle).not.toHaveBeenCalled();
    });

    it("falls back to jspaint's own write when the OS has no way to save", async () => {
      install();
      answer({
        "download.save": bridgeError("unsupported"),
        "pick.save": bridgeError("unsupported"),
      });

      const blob = new Blob(["new"], { type: "image/png" });

      await hooks.writeBlobToHandle("h3", blob);

      expect(defaults.writeBlobToHandle).toHaveBeenCalledWith("h3", blob);
    });

    it("sets the wallpaper through the OS", async () => {
      install();
      answer({ "session.setWallpaper": undefined });

      const canvas = {
        toBlob: (callback: (blob: Blob) => void, type: string) =>
          callback(new Blob(["canvas"], { type })),
      };

      hooks.setWallpaperTiled(canvas);
      await flush();

      const [method, params] = os.request.mock.calls[0] as [
        string,
        { fit: string; type: string },
      ];

      expect(method).toBe("session.setWallpaper");
      expect(params.fit).toBe("tile");
      expect(params.type).toBe("image/png");
      expect(defaults.setWallpaperTiled).not.toHaveBeenCalled();
    });

    it("falls back to jspaint's own wallpaper hooks", async () => {
      install();
      answer({ "session.setWallpaper": bridgeError("unsupported") });

      const canvas = {
        toBlob: (callback: (blob: Blob) => void, type: string) =>
          callback(new Blob(["canvas"], { type })),
      };

      hooks.setWallpaperCentered(canvas);
      await flush();

      expect(defaults.setWallpaperCentered).toHaveBeenCalledWith(canvas);
    });

    it("opens files the OS launches, hands over or drops", () => {
      install();

      const file = { bytes: encode("abc"), handle: "h4", name: "a.png" };
      const openFromFile = jest.mocked(
        testWindow.open_from_file as (opened: File, handle: string) => void
      );

      os.handlers.get("launch")?.({ type: "launch" });
      os.handlers.get("launch")?.({ file, type: "launch" });
      os.handlers.get("open-file")?.({ file, type: "open-file" });
      os.handlers.get("drop")?.({ files: [file], type: "drop" });
      os.handlers.get("drop")?.({ files: [], type: "drop" });
      os.handlers.get("drop")?.({ files: [{ name: 1 }], type: "drop" });

      expect(openFromFile).toHaveBeenCalledTimes(3);
      for (const [opened, handle] of openFromFile.mock.calls) {
        expect(`${opened.name} ${handle}`).toBe("a.png h4");
      }
    });
  });

  describe("the Kiwi IRC adapter", () => {
    it("seeds the saved networks", () => {
      testWindow.kiwi = { on: jest.fn() };
      runScript(KIWI_ADAPTER);

      const networks = seededNetworks();

      expect(networks.map(({ name }) => name)).toStrictEqual([
        "Libera.Chat",
        "ErgoTestnet",
        "InspIRCd Testnet",
      ]);
      for (const { connection } of networks) {
        expect(`${connection.nick} ${connection.tls}`).toMatch(
          /^Guest\d{4} true$/
        );
      }
    });

    it("leaves saved networks alone", () => {
      window.localStorage.setItem("kiwiirc", '{"networks":[]}');
      runScript(KIWI_ADAPTER);

      expect(window.localStorage.getItem("kiwiirc")).toBe('{"networks":[]}');
    });

    it("only connects to hosts the manifest asks for", () => {
      runScript(KIWI_ADAPTER);

      const hosts =
        KIWI_MANIFEST.permissions.find(({ key }) => key === "internet.hosts")
          ?.hosts ?? [];

      for (const { connection } of seededNetworks()) {
        const [host] = connection.server.split("/");

        expect(hosts).toContain(
          connection.port === 443 ? host : `${host}:${connection.port}`
        );
      }
    });

    it("lists joined channels in the title", () => {
      const handlers = new Map<string, (...args: unknown[]) => void>();

      testWindow.kiwi = {
        on: (event: string, handler: (...args: unknown[]) => void) =>
          handlers.set(event, handler),
      };
      runScript(KIWI_ADAPTER);

      expect([...handlers.keys()].sort()).toStrictEqual([
        "irc.join",
        "irc.part",
      ]);

      handlers.get("irc.join")?.({ channel: "#kiwi" }, { name: "Libera.Chat" });
      expect(document.title).toBe("IRC - #kiwi/Libera.Chat");
      handlers.get("irc.join")?.({ channel: "#test" }, { name: "ErgoTestnet" });
      expect(document.title).toBe("IRC - #kiwi/Libera.Chat, #test/ErgoTestnet");
      handlers.get("irc.part")?.({ channel: "#kiwi" }, { name: "Libera.Chat" });
      expect(document.title).toBe("IRC - #test/ErgoTestnet");
      handlers.get("irc.part")?.({ channel: "#test" }, { name: "ErgoTestnet" });
      expect(document.title).toBe("IRC");
    });

    it("copes without the kiwi global", () => {
      expect(() => runScript(KIWI_ADAPTER)).not.toThrow();
      expect(seededNetworks()).toHaveLength(3);
    });
  });
});
