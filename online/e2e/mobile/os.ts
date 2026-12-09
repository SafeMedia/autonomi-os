import { mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import {
  test as base,
  expect,
  type Frame,
  type Locator,
  type Page,
} from "@playwright/test";
import { WELCOME_DIALOG_KEY } from "components/system/WelcomeDialog/welcomeStore";
import { START_BUTTON_SELECTOR, TASKBAR_SELECTOR } from "e2e/constants";


export const test = base.extend({
  context: async (
    {
      baseURL,
      browserName,
      deviceScaleFactor,
      hasTouch,
      headless,
      isMobile,
      playwright,
      userAgent,
      viewport,
    },
    provide
  ) => {
    const profile = mkdtempSync(join(tmpdir(), "autonomi-os-mobile-"));
    const context = await playwright[browserName].launchPersistentContext(
      profile,
      {
        baseURL,
        deviceScaleFactor,
        hasTouch,
        headless,
        isMobile,
        userAgent,
        viewport,
      }
    );

    await provide(context);
    await context.close();
    rmSync(profile, { force: true, recursive: true });
  },
  page: async ({ context }, provide) => {
    await provide(context.pages()[0] ?? (await context.newPage()));
  },
});

export const NOT_STARTED = /could not be (installed|loaded|opened)/;

export const uncaughtErrors = (page: Page): string[] => {
  const errors: string[] = [];

  page.on("pageerror", (error) => errors.push(error.message));

  return errors;
};

export const startOS = async (
  page: Page,
  { query = "", welcome = false }: { query?: string; welcome?: boolean } = {}
): Promise<void> => {
  if (!welcome) {
    await page.addInitScript((key) => {
      try {
        localStorage.setItem(key, "true");
      } catch {
        // empty
      }
    }, WELCOME_DIALOG_KEY);
  }

  await page.goto(query ? `./?${query}` : "./");
  await expect(page.locator(TASKBAR_SELECTOR)).toBeVisible({ timeout: 60_000 });
};

export const startButton = (page: Page): Locator =>
  page.locator(START_BUTTON_SELECTOR);

export const windowNamed = (page: Page, title: RegExp | string): Locator =>
  page.getByRole("dialog", { exact: true, name: title }).first();

export const frameWith = async (
  page: Page,
  text: RegExp | string,
  timeout = 60_000
): Promise<Frame> => {
  let found: Frame | undefined;

  await expect(async () => {
    const shown = await Promise.all(
      page
        .frames()
        .filter((frame) => frame !== page.mainFrame())
        .map(async (frame) =>
          (await frame
            .getByText(text)
            .first()
            .isVisible()
            .catch(() => false))
            ? frame
            : undefined
        )
    );

    found = shown.find(Boolean);
    expect(found, `a frame shows ${String(text)}`).toBeDefined();
  }).toPass({ timeout });

  return found as Frame;
};

export const expectOnScreen = async (
  page: Page,
  locator: Locator
): Promise<void> => {
  const box = await locator.boundingBox();
  const { height, width } = page.viewportSize() ?? { height: 0, width: 0 };

  expect(box, "it is drawn").not.toBeNull();
  expect(box?.x, "its left edge is on the screen").toBeGreaterThanOrEqual(-1);
  expect(box?.y, "its top edge is on the screen").toBeGreaterThanOrEqual(-1);
  expect(
    (box?.x ?? 0) + (box?.width ?? 0),
    "its right edge is on the screen"
  ).toBeLessThanOrEqual(width + 1);
  expect(
    (box?.y ?? 0) + (box?.height ?? 0),
    "its bottom edge is on the screen"
  ).toBeLessThanOrEqual(height + 1);
};

export const STAND_IN_ADDRESS = "0x000000000000000000000000000000000000dEaD";

export const standInWallet = async (page: Page): Promise<void> => {
  await page.addInitScript((address) => {
    if (window.top !== window) return;

    const provider = {
      on: (): undefined => undefined,
      removeListener: (): undefined => undefined,
      request: ({ method }: { method: string }): Promise<unknown> => {
        switch (method) {
          case "eth_accounts":
          case "eth_requestAccounts":
            return Promise.resolve([address]);
          case "eth_chainId":
            return Promise.resolve("0xa4b1");
          case "wallet_revokePermissions":
          case "wallet_switchEthereumChain":
            return Promise.resolve(undefined);
          default:
            return Promise.reject(
              Object.assign(new Error("The stand-in wallet signs nothing"), {
                code: 4001,
              })
            );
        }
      },
    };

    Object.assign(window, { ethereum: provider });
  }, STAND_IN_ADDRESS);
};
