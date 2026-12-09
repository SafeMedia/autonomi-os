import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ThemeProvider } from "styled-components";
import ConnectWallet, {
  CONNECT_WALLET_LABEL,
  WALLET_ICON,
} from "components/system/Desktop/ConnectWallet";
import type * as SignInDialogModule from "components/system/SignInDialog";
import type * as IconModule from "styles/common/Icon";
import defaultTheme from "styles/defaultTheme";
import { AUTH_CHANGE_EVENT, CURRENT_USER_KEY } from "utils/wallet";


jest.mock<Partial<typeof IconModule>>("styles/common/Icon", () => ({
  __esModule: true,
  default: ({ src }: { src?: string }) => <img alt="" data-icon={src} />,
}));

jest.mock<Partial<typeof SignInDialogModule>>(
  "components/system/SignInDialog",
  () => ({
    SignInDialog: ({ open }: { open: boolean }) => (
      <div className="sign-in" data-open={String(open)} />
    ),
  })
);

const ADDRESS = "0x1234567890abcdef1234567890abcdef12345678";

let container: HTMLDivElement;
let root: Root;

const render = (): void => {
  act(() => {
    root.render(
      <ThemeProvider theme={defaultTheme}>
        <ConnectWallet />
      </ThemeProvider>
    );
  });
};

const icon = (): HTMLButtonElement | undefined =>
  [...container.querySelectorAll("button")].find((button) =>
    button.textContent?.includes(CONNECT_WALLET_LABEL)
  );

const signInOpen = (): string | undefined =>
  container.querySelector<HTMLElement>(".sign-in")?.dataset.open;

const setWallet = (address: string): void => {
  act(() => {
    if (address) localStorage.setItem(CURRENT_USER_KEY, address);
    else localStorage.removeItem(CURRENT_USER_KEY);
    window.dispatchEvent(new Event(AUTH_CHANGE_EVENT));
  });
};

describe("the desktop's Connect wallet icon", () => {
  beforeEach(() => {
    localStorage.clear();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    localStorage.clear();
  });

  it("shows a wallet icon labelled Connect wallet while no wallet is connected", () => {
    render();

    expect(icon()).toBeDefined();
    expect(icon()?.querySelector("img")?.dataset.icon).toBe(WALLET_ICON);
    expect(signInOpen()).toBe("false");
  });

  it("sits in the top right corner of the desktop", () => {
    render();

    const style = getComputedStyle(icon()?.parentElement as HTMLElement);

    expect(style.position).toBe("absolute");
    expect(style.top).toBe("5px");
    expect(style.right).toBe("4px");
  });

  it("opens the sign-in dialog when clicked", () => {
    render();

    act(() => icon()?.click());

    expect(signInOpen()).toBe("true");
  });

  it("is not shown while a wallet is connected", () => {
    localStorage.setItem(CURRENT_USER_KEY, ADDRESS);
    render();

    expect(icon()).toBeUndefined();
  });

  it("goes when a wallet connects and comes back when it disconnects", () => {
    render();
    setWallet(ADDRESS);

    expect(icon()).toBeUndefined();

    setWallet("");

    expect(icon()).toBeDefined();
  });

  it("keeps the browser's own menu closed on a right click", () => {
    render();

    const event = new MouseEvent("contextmenu", {
      bubbles: true,
      cancelable: true,
    });

    act(() => {
      icon()?.dispatchEvent(event);
    });

    expect(event.defaultPrevented).toBe(true);
  });
});
