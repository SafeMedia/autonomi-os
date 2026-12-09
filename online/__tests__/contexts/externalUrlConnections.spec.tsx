import { act, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { endNotice, getNotices } from "components/system/Notices/functions";
import useProcessContextState from "contexts/process/useProcessContextState";
import { INTERNET_OFF_TEXT } from "utils/connections";
import { loadSettings, resetSettings } from "utils/settings";


type Open = ReturnType<typeof useProcessContextState>["actions"]["open"];

const held: { open?: Open } = {};

const Processes: FC<{ onReady: (open: Open) => void }> = ({ onReady }) => {
  const { actions } = useProcessContextState(() => ({ processes: {} }));

  useEffect(() => onReady(actions.open), [actions.open, onReady]);

  return <i hidden />;
};

const realOpen = window.open;
const opens = jest.fn<void, [string, string, string]>();

let root: Root;

describe("a shortcut to a website under Connections", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    Object.assign(window, { open: opens });
    root = createRoot(document.createElement("div"));
    act(() =>
      root.render(
        <Processes
          onReady={(open) => {
            held.open = open;
          }}
        />
      )
    );
  });

  afterEach(() => {
    resetSettings();
    opens.mockClear();
    getNotices().forEach(({ id }) => endNotice(id, "closed"));
  });

  afterAll(() => {
    act(() => root.unmount());
    Object.assign(window, { open: realOpen });
  });

  it("opens the website in a new tab under all", () => {
    loadSettings({});
    act(() =>
      held.open?.("ExternalURL", { url: "https://example.org/a%20page" })
    );

    expect(opens.mock.calls).toStrictEqual([
      ["https://example.org/a page", "_blank", "noopener,noreferrer"],
    ]);
  });

  it.each(["autonomi", "none"])(
    "opens no tab under %s, a notice saying why",
    (level) => {
      loadSettings({ connections: level });
      act(() => held.open?.("ExternalURL", { url: "https://example.org/" }));

      expect(opens).not.toHaveBeenCalled();
      expect(
        getNotices().map(({ text, title }) => [title, text])
      ).toStrictEqual([["Shortcut", INTERNET_OFF_TEXT]]);
    }
  );
});
