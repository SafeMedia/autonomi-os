import { ANT_FOOTPRINT } from "components/system/Ant/StyledAnt";
import {
  subjectKey,
  subjectOf,
  subjectText,
} from "components/system/Ant/subject";
import {
  PANEL_MIN_SIZE,
  PANEL_SIZE,
  panelRect,
  windowStateOf,
} from "components/system/Taskbar/AI/panelRect";
import {
  BUILT_IN_AI_TEXT,
  DOCS_OFF_TEXT,
  FILES_NOT_READ_TEXT,
  NO_MODEL_TEXT,
  truthLine,
  truthParts,
} from "components/system/Taskbar/AI/truth";
import { type Processes } from "contexts/process/types";
import { AI_WINDOW_ID } from "utils/constants";


const TRIPS = "/Users/Public/Documents/trips.sqlite";
const DIRECTORY = {
  AutoTube: { title: "AutoTube" },
  DBViewer: { title: "DBViewer" },
  FileExplorer: { title: "File Explorer" },
  Run: { title: "Run" },
};

const windowOf = (fields: Partial<Processes[string]>): Processes[string] =>
  ({ title: "", ...fields }) as Processes[string];

describe("the parts of Ant's panel", () => {
  describe("what is in front of the user", () => {
    it("is the window on top besides the panel: its app, and the file it has open", () => {
      const front = subjectOf(
        [AI_WINDOW_ID, `DBViewer__${TRIPS}`, "AutoTube"],
        {
          [`DBViewer__${TRIPS}`]: windowOf({ url: TRIPS }),
          AutoTube: windowOf({}),
        },
        DIRECTORY
      );

      expect(front).toStrictEqual({
        app: "DBViewer",
        file: TRIPS,
        id: `DBViewer__${TRIPS}`,
        pid: "DBViewer",
      });
      expect(front && subjectText(front)).toBe("trips.sqlite in DBViewer");
    });

    it("names a folder as a file, an app without a file alone, and nothing that is not a path of the OS's", () => {
      const explorer = subjectOf(
        ["FileExplorer__/Users/Public/Documents/"],
        {
          "FileExplorer__/Users/Public/Documents/": windowOf({
            url: "/Users/Public/Documents/",
          }),
        },
        DIRECTORY
      );
      const autoTube = subjectOf(
        ["AutoTube"],
        { AutoTube: windowOf({ url: "https://example.com/v" }) },
        DIRECTORY
      );

      expect(explorer && subjectText(explorer)).toBe(
        "Documents in File Explorer"
      );
      expect(autoTube).toStrictEqual({
        app: "AutoTube",
        id: "AutoTube",
        pid: "AutoTube",
      });
    });

    it("passes over minimized and closing windows and the OS's dialogs; with none left, nothing is in front", () => {
      const processes: Processes = {
        AutoTube: windowOf({ minimized: true }),
        DBViewer: windowOf({ closing: true }),
        Run: windowOf({ dialogProcess: true }),
      };

      expect(
        subjectOf(["Run", "DBViewer", "AutoTube"], processes, DIRECTORY)
      ).toBeUndefined();
      expect(subjectOf([AI_WINDOW_ID], {}, DIRECTORY)).toBeUndefined();
    });

    it("is another subject in another window, or with another file", () => {
      const first = { app: "DBViewer", file: TRIPS, id: "a", pid: "DBViewer" };

      expect(subjectKey(first)).not.toBe(subjectKey({ ...first, id: "b" }));
      expect(subjectKey(first)).not.toBe(
        subjectKey({ ...first, file: "/Users/Public/Documents/b.sqlite" })
      );
      expect(subjectKey(first)).toBe(subjectKey({ ...first }));
    });
  });

  describe("where it is", () => {
    const desktop = { height: 770, width: 1280 };

    it("opens 380 by 560 above the ant, at the bottom right or left, or above the taskbar's right end", () => {
      expect(panelRect(undefined, "right", desktop)).toStrictEqual({
        ...PANEL_SIZE,
        x: 1280 - 380 - 16,
        y: 770 - 560 - 12 - ANT_FOOTPRINT,
      });
      expect(panelRect({}, "left", desktop).x).toBe(16);
      expect(panelRect({}, "taskbar", desktop)).toMatchObject({
        x: 1280 - 380 - 16,
        y: 770 - 560 - 12,
      });
    });

    it("opens lower on a short desktop, so that it ends above the ant, 320 high at least", () => {
      const short = { height: 620, width: 1280 };

      expect(panelRect(undefined, "right", short)).toStrictEqual({
        height: 620 - 12 - ANT_FOOTPRINT,
        width: 380,
        x: 1280 - 380 - 16,
        y: 0,
      });
      expect(
        panelRect(undefined, "right", { height: 360, width: 1280 }).height
      ).toBe(PANEL_MIN_SIZE.height);
    });

    it("opens where it was left, as large, kept on the desktop however the page shrank", () => {
      const left = windowStateOf({ height: 600, width: 420, x: 100, y: 40 });

      expect(panelRect(left, "right", desktop)).toStrictEqual({
        height: 600,
        width: 420,
        x: 100,
        y: 40,
      });
      expect(
        panelRect(
          { position: { x: 5000, y: -20 }, size: { height: 900, width: 50 } },
          "right",
          desktop
        )
      ).toStrictEqual({
        height: 770,
        width: PANEL_MIN_SIZE.width,
        x: 1280 - PANEL_MIN_SIZE.width,
        y: 0,
      });
      expect(
        panelRect(left, "right", { height: 300, width: 280 })
      ).toStrictEqual({
        height: 300,
        width: 280,
        x: 0,
        y: 0,
      });
    });
  });

  describe("its line of truth", () => {
    it("says what answers, in four states: the model, one being installed, the browser's own AI, none", () => {
      const files = { docs: "2026-11-04", files: 418 };

      expect(
        truthLine({ ...files, model: { kind: "model", name: "Qwen2.5 3B" } })
      ).toBe(
        "Runs on this device · Qwen2.5 3B · 418 files indexed · docs of 2026-11-04"
      );
      expect(
        truthParts({
          ...files,
          model: { kind: "installing", name: "Qwen2.5 3B", percent: 37 },
        })[0]
      ).toBe("Runs on this device · installing Qwen2.5 3B, 37%");
      expect(truthParts({ ...files, model: { kind: "builtIn" } })[0]).toBe(
        `Runs on this device · ${BUILT_IN_AI_TEXT}`
      );
      expect(truthParts({ ...files, model: { kind: "none" } })[0]).toBe(
        `Runs on this device · ${NO_MODEL_TEXT}`
      );
    });

    it("says what Ant reads and its documentation's date, or that it does not", () => {
      const none = { kind: "none" } as const;

      expect(truthParts({ docs: false, model: none })[1]).toBe(
        `${FILES_NOT_READ_TEXT} · ${DOCS_OFF_TEXT}`
      );
      expect(truthParts({ files: 1, model: none })[1]).toBe("1 file indexed");
      expect(
        truthParts({ docs: "2026-11-04", files: 12_340, model: none })[1]
      ).toBe("12,340 files indexed · docs of 2026-11-04");
    });
  });
});
