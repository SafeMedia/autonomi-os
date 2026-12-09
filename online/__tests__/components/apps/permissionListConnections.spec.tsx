import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { type PermissionLine } from "components/apps/AppStore/functions";
import PermissionList from "components/apps/AppStore/PermissionList";
import { type PermissionKey } from "utils/apps/manifest";
import { APP_INTERNET_OFF_TEXT } from "utils/connections";
import { loadSettings, resetSettings, setSetting } from "utils/settings";


const lineOf = (key: PermissionKey, description: string): PermissionLine => ({
  description,
  isNew: false,
  key,
  permission: { key },
  required: false,
});

const LINES = [
  lineOf("internet.hosts", "Internet: web.libera.chat"),
  lineOf("internet.any", "Internet: any server"),
  lineOf("files", "Open and save files you pick"),
];

let container: HTMLDivElement;
let root: Root;

const notes = (): string[][] =>
  [...container.querySelectorAll("li")].map((row) =>
    [...row.querySelectorAll(".reason")].map(
      ({ textContent }) => textContent ?? ""
    )
  );

describe("the permission rows under Connections", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    loadSettings({});
    container = document.createElement("div");
    root = createRoot(container);
    act(() =>
      root.render(
        <PermissionList
          grants={{ files: true, "internet.any": true, "internet.hosts": true }}
          lines={LINES}
          onToggle={jest.fn()}
        />
      )
    );
  });

  afterEach(() => {
    act(() => root.unmount());
    act(() => resetSettings());
  });

  it("say nothing more under all", () => {
    expect(notes()).toStrictEqual([[], [], []]);
  });

  it.each(["autonomi", "none"])(
    "say beside the internet rows only, under %s, that apps are given no internet, the switches as they were",
    (level) => {
      act(() => setSetting("connections", level as "autonomi" | "none"));

      expect(notes()).toStrictEqual([
        [APP_INTERNET_OFF_TEXT],
        [APP_INTERNET_OFF_TEXT],
        [],
      ]);
      expect(
        [...container.querySelectorAll("[role=switch]")].map((toggle) =>
          toggle.getAttribute("aria-checked")
        )
      ).toStrictEqual(["true", "true", "true"]);
    }
  );
});
