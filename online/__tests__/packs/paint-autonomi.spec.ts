import { readFileSync } from "fs";
import { join } from "path";


type Item = { action?: () => unknown; item?: string } | string;
type Request = jest.Mock<
  Promise<unknown>,
  [string, Record<string, unknown>, unknown?]
>;

const ADAPTER = readFileSync(
  // eslint-disable-next-line unicorn/prefer-module
  join(__dirname, "../../packs/paint/adapter.js"),
  "utf8"
);
const POINTER = "b".repeat(64);
const FILE = "c".repeat(64);
const testWindow = window as unknown as Record<string, unknown>;

const PNG = Uint8Array.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44,
  0x52, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 0x1f, 0x15, 0xc4, 0x89, 0, 0, 0,
  0, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
]);

const pngWith = (...texts: string[]): Uint8Array => {
  const chunks = texts.map((value) => {
    const text = Uint8Array.from(
      value,
      (character) => character.codePointAt(0) ?? 0
    );
    const chunk = new Uint8Array(12 + text.length);

    new DataView(chunk.buffer).setUint32(0, text.length);
    chunk.set([0x74, 0x45, 0x58, 0x74], 4);
    chunk.set(text, 8);

    return chunk;
  });
  const length = chunks.reduce((total, chunk) => total + chunk.length, 0);
  const png = new Uint8Array(PNG.length + length);
  let at = 33;

  png.set(PNG.subarray(0, 33));
  for (const chunk of chunks) {
    png.set(chunk, at);
    at += chunk.length;
  }
  png.set(PNG.subarray(33), at);

  return png;
};

const textOf = (bytes: ArrayBuffer): string =>
  String.fromCodePoint(...new Uint8Array(bytes));

const flush = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 10);
  });

let fileMenu: Item[];
let request: Request;
let openFromFile: jest.Mock;
let oldBar: { closeMenus: jest.Mock; setKeyboardScope: jest.Mock };
let newBar: { closeMenus: jest.Mock; setKeyboardScope: jest.Mock };
let osHandlers: Map<string, (event: Record<string, unknown>) => void>;
let messages: string[];
let dialogs: { buttons: Map<string, () => void>; input: HTMLInputElement }[];

class FakeDialogWindow {
  public readonly $main;

  public readonly center = jest.fn();

  public readonly close = jest.fn();

  public readonly title = jest.fn();

  private readonly dialog = {
    buttons: new Map<string, () => void>(),
    input: document.createElement("input"),
  };

  public constructor() {
    const { dialog } = this;

    dialogs.push(dialog);
    this.$main = {
      find: () => ({
        0: dialog.input,
        on: (type: string, handler: EventListener) =>
          dialog.input.addEventListener(type, handler),
        val: () => dialog.input.value,
      }),
      html: (html: string) => html,
    };
  }

  public $Button(label: string, action: () => void): void {
    this.dialog.buttons.set(label, action);
  }

  public addClass(): this {
    return this;
  }
}

const install = (): void => {
  fileMenu = [
    { item: "&Open" },
    { item: "Save &As" },
    { item: "&Load From URL" },
  ];
  messages = [];
  dialogs = [];
  openFromFile = jest.fn();
  request = jest.fn<
    Promise<unknown>,
    [string, Record<string, unknown>, unknown?]
  >();
  const oldMenuBar = document.createElement("div");

  oldBar = { closeMenus: jest.fn(), setKeyboardScope: jest.fn() };
  newBar = { closeMenus: jest.fn(), setKeyboardScope: jest.fn() };
  osHandlers = new Map();
  document.body.append(oldMenuBar);
  Object.assign(testWindow, {
    $DialogWindow: FakeDialogWindow,
    file_open: jest.fn(),
    image_formats: [{ extensions: ["png"] }],
    localize: (text: string) => text,
    main_canvas: {
      toBlob: (callback: (blob: unknown) => void) =>
        callback({
          arrayBuffer: () => Promise.resolve(Uint8Array.from(PNG).buffer),
        }),
    },
    menu_bar: { element: oldMenuBar, ...oldBar },
    MENU_DIVIDER: "divider",
    MenuBar: () => ({ element: document.createElement("nav"), ...newBar }),
    menus: { "&File": fileMenu },
    open_from_file: openFromFile,
    os: {
      on: (type: string, handler: (event: Record<string, unknown>) => void) =>
        osHandlers.set(type, handler),
      request,
    },
    showMessageBox: ({ messageHTML }: { messageHTML: string }) =>
      messages.push(messageHTML),
    systemHooks: {},
  });
  // eslint-disable-next-line no-eval
  (0, eval)(ADAPTER);
};

const action = (label: string): (() => unknown) => {
  const found = fileMenu.find(
    (entry): entry is { action: () => unknown; item: string } =>
      typeof entry === "object" && entry.item === label
  );

  if (!found) throw new Error(`No ${label}`);

  return found.action;
};

const sentId = (call: number): string =>
  String(
    request.mock.calls.filter(
      ([method]) => method === "autonomi.pointer.update"
    )[call][1].id
  );

describe("paint's drawings on Autonomi", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    install();
    request.mockImplementation((method, params) => {
      if (method === "autonomi.pointer.update") {
        return Promise.resolve({
          address: FILE,
          id: params.id,
          pointer: POINTER,
        });
      }
      if (method === "autonomi.pointer.resolve") {
        return Promise.resolve({ address: FILE });
      }

      return Promise.reject(new Error(`unexpected ${method}`));
    });
  });

  afterEach(() => {
    for (const key of [
      "$DialogWindow",
      "file_open",
      "image_formats",
      "main_canvas",
      "menu_bar",
      "MenuBar",
      "menus",
      "os",
      "open_from_file",
      "showMessageBox",
      "systemHooks",
    ]) {
      delete testWindow[key];
    }
  });

  it("adds Open from Autonomi, Save new and Update to the File menu after Save As, and makes the menu bar again", () => {
    expect(
      fileMenu.map((entry) => (typeof entry === "object" ? entry.item : entry))
    ).toStrictEqual([
      "&Open",
      "Save &As",
      "divider",
      "Open from Au&tonomi…",
      "Save ne&w to Autonomi",
      "&Update on Autonomi",
      "&Load From URL",
    ]);
    expect(document.querySelector("nav")).not.toBeNull();
  });

  it("takes the old menu bar's keyboard scope away and closes the new bar's menus through menu_bar", () => {
    const menuBar = testWindow.menu_bar as typeof oldBar;

    expect(oldBar.setKeyboardScope).toHaveBeenCalledWith();

    menuBar.closeMenus();

    expect(newBar.closeMenus).toHaveBeenCalledTimes(1);
    expect(oldBar.closeMenus).not.toHaveBeenCalled();
  });

  it("forgets the Autonomi drawing when File > Open opens a picture without an id", async () => {
    const id = "0123456789abcdef0123456789abcdef";

    Object.defineProperty(Blob.prototype, "arrayBuffer", {
      configurable: true,
      value(this: Blob) {
        return new Promise((resolve) => {
          const reader = new FileReader();

          reader.addEventListener("load", () => resolve(reader.result));
          // eslint-disable-next-line unicorn/prefer-blob-reading-methods -- This is the stand-in for Blob#arrayBuffer itself.
          reader.readAsArrayBuffer(this);
        });
      },
    });
    request.mockImplementation((method) => {
      if (method === "pick.open") {
        return Promise.resolve({
          bytes: Uint8Array.from(PNG).buffer,
          name: "local.png",
        });
      }

      return Promise.reject(new Error(`unexpected ${method}`));
    });
    osHandlers.get("launch")?.({
      file: {
        bytes: pngWith(`autonomi-os-drawing\0${id}`).buffer,
        name: "a.png",
      },
    });
    await (testWindow.file_open as () => Promise<void>)();
    action("&Update on Autonomi")();
    await flush();

    delete (Blob.prototype as Partial<Blob>).arrayBuffer;

    expect(openFromFile).toHaveBeenCalledTimes(2);
    expect(messages.pop()).toContain("Save new to Autonomi first");
  });

  it("finds the drawing's id after a tEXt chunk too big to spread into fromCodePoint", async () => {
    const id = "0123456789abcdef0123456789abcdef";

    osHandlers.get("launch")?.({
      file: {
        bytes: pngWith("x".repeat(300_000), `autonomi-os-drawing\0${id}`)
          .buffer,
        name: "big.png",
      },
    });
    action("&Update on Autonomi")();
    await flush();

    expect(openFromFile).toHaveBeenCalledTimes(1);
    expect(sentId(0)).toBe(id);
  });

  it("tells the user to save a drawing new before it can be updated", async () => {
    action("&Update on Autonomi")();
    await flush();

    expect(request).not.toHaveBeenCalled();
    expect(messages.pop()).toContain("Save new to Autonomi first");
  });

  it("saves a new drawing as a PNG carrying its new id, shows its pointer, and saves later versions behind the same one", async () => {
    action("Save ne&w to Autonomi")();
    await flush();

    const [, sent] = request.mock.calls[0];
    const id = sentId(0);

    expect(id).toMatch(/^[\da-f]{32}$/);
    expect(textOf(sent.bytes as ArrayBuffer)).toContain(
      `autonomi-os-drawing\0${id}`
    );
    expect(sent).toMatchObject({
      contentType: "image/png",
      name: "untitled.png",
    });
    expect(messages.pop()).toContain(POINTER);

    action("&Update on Autonomi")();
    await flush();

    expect(sentId(1)).toBe(id);
  });

  it("opens the newest version of a drawing by its pointer, and updates that drawing", async () => {
    const id = "0123456789abcdef0123456789abcdef";

    request.mockImplementation((method, params) => {
      if (method === "autonomi.pointer.resolve") {
        return Promise.resolve({ address: FILE });
      }
      if (method === "autonomi.download") {
        return Promise.resolve({
          bytes: pngWith(`autonomi-os-drawing\0${id}`).buffer,
        });
      }

      return Promise.resolve({
        address: FILE,
        id: params.id,
        pointer: POINTER,
      });
    });
    action("Open from Au&tonomi…")();
    dialogs[0].input.value = `autonomi://${POINTER}`;
    dialogs[0].buttons.get("Open")?.();
    await flush();

    expect(
      request.mock.calls
        .slice(0, 2)
        .map(([method, params]) => [method, params.address])
    ).toStrictEqual([
      ["autonomi.pointer.resolve", POINTER],
      ["autonomi.download", FILE],
    ]);
    expect(openFromFile).toHaveBeenCalledTimes(1);

    action("&Update on Autonomi")();
    await flush();

    expect(sentId(0)).toBe(id);
  });
});
