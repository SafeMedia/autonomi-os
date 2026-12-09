import { readFileSync } from "fs";
import { join } from "path";
import {
  giveSkinDataBack,
  MAX_SKIN_DATA_LENGTH,
  setSkinData,
  SKIN_DATA_SHAPE,
  skinDataNotTakenText,
  skinDataNotWebampsText,
  skinDataOf,
} from "components/apps/Webamp/functions";
import { type WebampCI } from "components/apps/Webamp/types";
import type * as SayInConsole from "utils/sayInConsole";
import { sayInConsole } from "utils/sayInConsole";


jest.mock<typeof SayInConsole>("utils/sayInConsole", () => ({
  KEPT_CONSOLE_METHOD: "info",
  sayInConsole: jest.fn(),
}));

const said = jest.mocked(sayInConsole);
const PATH = "/Users/Public/Snapshots/webampSkinData.json";
const PNG = "data:image/png;base64,iVBORw0KGgo=";
const H1_FILE = JSON.stringify({ skinImages: { MAIN_WINDOW_BACKGROUND: PNG } });

const skinFields = (
  fields: Record<string, unknown> = {}
): Record<string, unknown> => ({
  skinColors: ["rgb(0,0,0)", "rgb(24,33,41)"],
  // eslint-disable-next-line unicorn/no-null
  skinCursors: { CLOSE: { type: "cur", url: PNG }, MAINMENU: null },
  // eslint-disable-next-line unicorn/no-null
  skinGenExColors: null,
  // eslint-disable-next-line unicorn/no-null
  skinGenLetterWidths: { GEN_TEXT_A: 6, GEN_TEXT_SELECTED_A: null },
  skinImages: { MAIN_WINDOW_BACKGROUND: PNG, TITLEBAR: "blob:abc-123" },
  skinPlaylistStyle: { normal: "#00FF00" },
  skinRegion: { normal: ["0,0 275,0 275,116 0,116"] },
  ...fields,
});

const skin = (fields: Record<string, unknown> = {}): string =>
  JSON.stringify(skinFields(fields));

const skinWithout = (key: string): string => {
  const { [key]: _left, ...rest } = skinFields();

  return JSON.stringify(rest);
};

describe("the skin data Webamp is given back", () => {
  it("is what Webamp wrote: data: URLs of base64, plain links, numbers", () => {
    expect(skinDataOf(skin())).toMatchObject({
      skinImages: { MAIN_WINDOW_BACKGROUND: PNG },
    });
  });

  it("is given back with none where Webamp writes none: no cursors, no letters' widths, no playlist style, no extra colours", () => {
    const nulls = {
      // eslint-disable-next-line unicorn/no-null
      skinCursors: null,
      // eslint-disable-next-line unicorn/no-null
      skinGenExColors: null,
      // eslint-disable-next-line unicorn/no-null
      skinGenLetterWidths: null,
      // eslint-disable-next-line unicorn/no-null
      skinPlaylistStyle: null,
    };

    expect(skinDataOf(skin(nulls))).toMatchObject(nulls);
  });

  it.each([
    [
      "a picture that leaves its url()",
      { skinImages: { TITLEBAR: "x) } body { display: none } a { b: url(y" } },
    ],
    [
      "a picture in quotes",
      { skinImages: { TITLEBAR: "'x'); } * { color: red" } },
    ],
    [
      "a picture of SVG text",
      { skinImages: { TITLEBAR: "data:image/svg+xml;utf8,<svg></svg>" } },
    ],
    [
      "a cursor that leaves its url()",
      { skinCursors: { CLOSE: { type: "cur", url: "a), auto } * {" } } },
    ],
    [
      "a letter's width that is text",
      { skinGenLetterWidths: { GEN_TEXT_A: "6px} body {display:none" } },
    ],
  ])("is not given back with %s", (_what, fields) => {
    expect(skinDataOf(skin(fields))).toBeUndefined();
  });

  it.each([
    ["H1's file: its pictures alone", H1_FILE],
    ...Object.keys(SKIN_DATA_SHAPE).map((key) => [
      `no ${key}`,
      skinWithout(key),
    ]),
    // eslint-disable-next-line unicorn/no-null
    ["no pictures (null)", skin({ skinImages: null })],
    // eslint-disable-next-line unicorn/no-null
    ["no colours (null)", skin({ skinColors: null })],
    // eslint-disable-next-line unicorn/no-null
    ["no regions (null)", skin({ skinRegion: null })],
    ["colours that are no list", skin({ skinColors: { 0: "rgb(0,0,0)" } })],
    ["a window's polygons as text", skin({ skinRegion: { normal: "0,0" } })],
    ["a playlist style that is text", skin({ skinPlaylistStyle: "#fff" })],
  ])(
    "is not given back without a key Webamp's store reads, or with one Webamp cannot draw: %s",
    (_what, text) => {
      expect(skinDataOf(text)).toBeUndefined();
    }
  );

  it("is not given back when it is no JSON object, or larger than Webamp writes", () => {
    expect(
      [
        "{ broken",
        "[1]",
        JSON.stringify({ pad: "x".repeat(MAX_SKIN_DATA_LENGTH) }),
      ].map((text) => skinDataOf(text))
    ).toStrictEqual([undefined, undefined, undefined]);
  });
});

const fakeWebamp = (
  throws?: Error
): WebampCI & { dispatch: jest.Mock<void, [unknown]> } => {
  const dispatch = jest.fn<void, [unknown]>(() => {
    if (throws) throw throws;
  });

  return { dispatch, store: { dispatch } } as unknown as WebampCI & {
    dispatch: jest.Mock<void, [unknown]>;
  };
};

describe("giving Webamp its skin data back", () => {
  beforeEach(() => {
    said.mockClear();
  });

  it("leaves H1's file as it is, gives Webamp nothing, and says so in the console", () => {
    const webamp = fakeWebamp();

    expect(giveSkinDataBack(webamp, H1_FILE, PATH, new Set())).toBe(false);
    expect(webamp.dispatch).not.toHaveBeenCalled();
    expect(said).toHaveBeenCalledWith(skinDataNotWebampsText(PATH));
  });

  it("gives Webamp's own data back to its store", () => {
    const webamp = fakeWebamp();

    expect(giveSkinDataBack(webamp, skin(), PATH, new Set())).toBe(true);
    expect(webamp.dispatch).toHaveBeenCalledWith({
      data: skinFields(),
      type: "SET_SKIN_DATA",
    });
    expect(said).not.toHaveBeenCalled();
  });

  it("catches what Webamp throws on it, says so, and does not give that data again", () => {
    const error = new TypeError("Cannot convert undefined or null to object");
    const webamp = fakeWebamp(error);
    const refused = new Set<string>();
    const first = giveSkinDataBack(webamp, skin(), PATH, refused);
    const again = giveSkinDataBack(webamp, skin(), PATH, refused);

    expect([first, again]).toStrictEqual([false, false]);
    expect(webamp.dispatch).toHaveBeenCalledTimes(1);
    expect(said.mock.calls).toStrictEqual([
      [skinDataNotTakenText(PATH), error],
      [skinDataNotTakenText(PATH)],
    ]);
  });
});

type WebampWindow = Window & {
  FakeMedia: unknown;
  Webamp: new (options: unknown) => WebampCI;
};

describe("skin data with the Webamp the OS ships", () => {
  const page = window as unknown as WebampWindow;

  const drawnAfter = async (
    act: (webamp: WebampCI) => void
  ): Promise<boolean> => {
    const webamp = new page.Webamp({ __customMediaClass: page.FakeMedia });
    const container = document.createElement("div");

    document.body.append(container);
    await webamp.renderWhenReady(container);

    try {
      act(webamp);
    } catch {
      // empty
    }

    const drawn = document.querySelector("#main-window") !== null;

    try {
      webamp.dispose();
    } catch {
      // empty
    }
    container.remove();

    return drawn;
  };

  const ownSkinText = async (): Promise<string> => {
    let own = "";

    await drawnAfter((webamp) => {
      const { display } = webamp.store.getState() as unknown as {
        display: Record<string, unknown>;
      };

      own = JSON.stringify(
        Object.fromEntries(
          Object.keys(SKIN_DATA_SHAPE).map((key) => [key, display[key]])
        )
      );
    });

    return own;
  };

  beforeAll(() => {
    HTMLCanvasElement.prototype.getContext = (() =>
      new Proxy(
        {},
        { get: () => () => ({ data: new Uint8ClampedArray(4) }) }
      )) as unknown as typeof HTMLCanvasElement.prototype.getContext;
    Object.assign(window, {
      Image: class {
        public onload?: () => void;

        private url = "";

        public get src(): string {
          return this.url;
        }

        public set src(url: string) {
          this.url = url;
          setTimeout(() => this.onload?.(), 0);
        }
      },
    });
    window.eval(
      "window.FakeMedia = class { constructor() { return new Proxy(this, { get: (target, key) => key in target ? target[key] : () => () => {} }); } }"
    );
    window.eval(
      readFileSync(
        join(process.cwd(), "public/Program Files/Webamp/webamp.bundle.min.js"),
        "latin1"
      )
    );
  });

  beforeEach(() => {
    said.mockClear();
    jest.spyOn(console, "error").mockImplementation(() => {
      // empty
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("keeps Webamp's window with H1's file given back by the OS, which that file, given as it is, takes away", async () => {
    const kept = await drawnAfter((webamp) =>
      giveSkinDataBack(webamp, H1_FILE, PATH, new Set())
    );
    const asItIs = await drawnAfter((webamp) =>
      setSkinData(webamp, JSON.parse(H1_FILE) as Record<string, unknown>)
    );

    expect(kept).toBe(true);
    expect(asItIs).toBe(false);
  });

  it("gives Webamp's own data back, with its nulls, and Webamp draws it", async () => {
    const own = await ownSkinText();
    let taken = false;
    const drawn = await drawnAfter((webamp) => {
      taken = giveSkinDataBack(webamp, own, PATH, new Set());
    });

    expect(own).toContain('"skinCursors":null');
    expect(own).toContain('"skinGenLetterWidths":null');
    expect([taken, drawn]).toStrictEqual([true, true]);
  });

  it("gives back no data that Webamp cannot draw", async () => {
    const own = JSON.parse(await ownSkinText()) as Record<string, unknown>;
    const withOwn = (fields: Record<string, unknown>): string =>
      JSON.stringify({ ...own, ...fields });
    const variants = [
      H1_FILE,
      JSON.stringify(own),
      ...Object.keys(SKIN_DATA_SHAPE).flatMap((key) => {
        const { [key]: _left, ...rest } = own;

        // eslint-disable-next-line unicorn/no-null
        return [JSON.stringify(rest), withOwn({ [key]: null })];
      }),
      withOwn({ skinColors: [] }),
      withOwn({ skinRegion: { normal: ["0,0 275,0 275,116 0,116"] } }),
      withOwn({ skinRegion: { normal: "0,0 275,0 275,116" } }),
    ];
    const results: { drawn: boolean; given: boolean; variant: string }[] = [];

    for (const variant of variants) {
      const data = JSON.parse(variant) as Record<string, unknown>;
      // eslint-disable-next-line no-await-in-loop
      const drawn = await drawnAfter((webamp) => setSkinData(webamp, data));

      results.push({
        drawn,
        given: skinDataOf(variant) !== undefined,
        variant: variant.slice(0, 80),
      });
    }

    expect(results.filter(({ drawn, given }) => given && !drawn)).toStrictEqual(
      []
    );
    expect(results.filter(({ drawn }) => !drawn).length).toBeGreaterThan(2);
  });
});
