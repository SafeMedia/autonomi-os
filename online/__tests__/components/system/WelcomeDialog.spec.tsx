import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import type * as SnapshotDialogModule from "components/system/SnapshotDialog";
import {
  closeSnapshotDialog,
  snapshotDialogOpen,
} from "components/system/SnapshotDialog/snapshotDialogStore";
import {
  CONNECT_LABEL,
  LOAD_SNAPSHOT_LABEL,
  WelcomeDialog,
  YOUR_SNAPSHOT_LABEL,
} from "components/system/WelcomeDialog";
import {
  noteWelcomeAnswered,
  showWelcomeAgain,
  showWelcomeNow,
} from "components/system/WelcomeDialog/welcomeStore";
import type * as CurrentUserModule from "hooks/useCurrentUser";


let mockWallet: string;

jest.mock<Partial<typeof CurrentUserModule>>("hooks/useCurrentUser", () => ({
  useCurrentUser: () => mockWallet,
}));
jest.mock<Partial<typeof SnapshotDialogModule>>(
  "components/system/SnapshotDialog",
  () => ({ SnapshotDialog: () => <span /> })
);

let container: HTMLDivElement;
let root: Root;

describe("the welcome window", () => {
  beforeEach(() => {
    mockWallet = "";
    localStorage.clear();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => closeSnapshotDialog());
    act(() => root.unmount());
    container.remove();
  });

  it("offers to load an OS snapshot without a wallet, and opens the snapshot dialog for it", async () => {
    act(() => root.render(<WelcomeDialog />));
    await act(() => Promise.resolve());

    const button = [...document.body.querySelectorAll("button")].find(
      ({ textContent }) => textContent === LOAD_SNAPSHOT_LABEL
    );

    expect(button).toBeDefined();
    act(() => button?.click());
    expect(snapshotDialogOpen()).toBe(true);
  });

  it("waits, unanswered, for the next start when the OS was opened by a link that opens something", async () => {
    window.history.replaceState(
      undefined,
      "",
      `/?app=autotube&address=${"a".repeat(64)}`
    );
    act(() => root.render(<WelcomeDialog />));
    await act(() => Promise.resolve());

    expect(document.body.textContent).not.toContain("Welcome to Autonomi OS");
    expect(localStorage.getItem("autonomi-os-welcome-shown")).toBeNull();
    window.history.replaceState(undefined, "", "/");
  });

  it("stays shut once answered, and opens again when Settings asks, to show at each start again", async () => {
    noteWelcomeAnswered();
    act(() => root.render(<WelcomeDialog />));
    await act(() => Promise.resolve());

    expect(document.body.textContent).not.toContain("Welcome to Autonomi OS");

    act(() => showWelcomeAgain());

    expect(document.body.textContent).toContain("Welcome to Autonomi OS");
    expect(localStorage.getItem("autonomi-os-welcome-shown")).toBeNull();
  });

  it("opens again when the snapshot dialog goes back to it, answered still", async () => {
    noteWelcomeAnswered();
    act(() => root.render(<WelcomeDialog />));
    await act(() => Promise.resolve());
    act(() => showWelcomeNow());

    expect(document.body.textContent).toContain("Welcome to Autonomi OS");
    expect(localStorage.getItem("autonomi-os-welcome-shown")).toBe("true");
  });

  it("offers the connected wallet's snapshot in place of Connect wallet when a wallet is connected already", async () => {
    mockWallet = "0x1234567890abcdef1234567890abcdef12345678";
    act(() => root.render(<WelcomeDialog />));
    await act(() => Promise.resolve());

    const labels = [...document.body.querySelectorAll("button")].map(
      ({ textContent }) => textContent
    );

    expect(labels).toContain(YOUR_SNAPSHOT_LABEL);
    expect(labels).not.toContain(CONNECT_LABEL);

    act(() =>
      [...document.body.querySelectorAll("button")]
        .find(({ textContent }) => textContent === YOUR_SNAPSHOT_LABEL)
        ?.click()
    );

    expect(snapshotDialogOpen()).toBe(true);
  });
});
