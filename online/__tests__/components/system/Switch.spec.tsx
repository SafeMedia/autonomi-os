import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import Switch from "components/system/Settings/Switch";


let container: HTMLDivElement;
let root: Root;

const render = (element: React.JSX.Element): void => {
  act(() => root.render(element));
};

const theSwitch = (): HTMLButtonElement => {
  const element = container.querySelector<HTMLButtonElement>("[role=switch]");

  if (!element) throw new Error("No switch");

  return element;
};

const textOf = (id: null | string): null | string | undefined =>
  id ? document.querySelector(`[id="${id}"]`)?.textContent : undefined;

describe("the switch of a setting", () => {
  beforeAll(() => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it("is named by its label, described by its help, and says whether it is on", () => {
    render(
      <Switch help="It helps" label="A setting" onChange={jest.fn()} checked />
    );

    expect(textOf(theSwitch().getAttribute("aria-labelledby"))).toBe(
      "A setting"
    );
    expect(textOf(theSwitch().getAttribute("aria-describedby"))).toBe(
      "It helps"
    );
    expect(theSwitch().getAttribute("aria-checked")).toBe("true");
  });

  it("tells the other state when pressed, and nothing when disabled", () => {
    const onChange = jest.fn();

    render(<Switch checked={false} label="A setting" onChange={onChange} />);
    act(() => theSwitch().click());
    render(
      <Switch checked={false} label="A setting" onChange={onChange} disabled />
    );
    act(() => theSwitch().click());

    expect(onChange.mock.calls).toStrictEqual([[true]]);
    expect(theSwitch().hasAttribute("aria-describedby")).toBe(false);
  });
});
