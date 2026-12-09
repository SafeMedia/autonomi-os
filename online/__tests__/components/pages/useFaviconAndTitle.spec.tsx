import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { useFaviconAndTitle } from "components/pages/hooks/useFaviconAndTitle";
import type * as ProcessContext from "contexts/process";
import type * as SessionContext from "contexts/session";
import { PACKAGE_DATA } from "utils/constants";


const mockForeground = { id: "" };
const mockProcesses: Record<string, { icon?: string; title?: string }> = {
  FileExplorer: { icon: "/System/Icons/pc.webp", title: "My PC" },
};

jest.mock<Partial<typeof ProcessContext>>("contexts/process", () => ({
  getProcesses: () =>
    mockProcesses as unknown as ReturnType<typeof ProcessContext.getProcesses>,
  useProcess: (id: string) =>
    (mockProcesses[id] || {}) as ReturnType<typeof ProcessContext.useProcess>,
}));
jest.mock<Partial<typeof SessionContext>>("contexts/session", () => ({
  useForegroundId: () => mockForeground.id,
}));

const Title = (): React.JSX.Element => {
  const { title } = useFaviconAndTitle();

  return <output>{title}</output>;
};

describe("the page's title", () => {
  let root: Root;
  let host: HTMLDivElement;

  const titleWith = (foregroundId: string): string => {
    mockForeground.id = foregroundId;
    act(() => root.render(<Title />));

    return host.textContent || "";
  };

  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  it("is the OS's name with no window in front", () => {
    expect(titleWith("")).toBe("Autonomi OS");
  });

  it("names the window in front before the OS's name", () => {
    expect(titleWith("FileExplorer")).toBe("My PC - Autonomi OS");
  });

  it("never shows the package's alias", () => {
    expect(titleWith("FileExplorer")).not.toContain(PACKAGE_DATA.alias);
  });
});
