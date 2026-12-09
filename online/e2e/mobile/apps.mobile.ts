import { expect, type Locator, type Page } from "@playwright/test";
import {
  expectOnScreen,
  NOT_STARTED,
  startOS,
  test,
  uncaughtErrors,
  windowNamed,
} from "e2e/mobile/os";


const BUILT_IN: [id: string, title: string][] = [
  ["FileExplorer", "My PC"],
  ["Settings", "Settings"],
  ["AppStore", "App Store"],
  ["AutonomiBrowser", "Autonomi Browser"],
  ["Uploads", "Uploads"],
  ["Terminal", "Terminal"],
  ["Photos", "Photos"],
  ["Marked", "Marked"],
  ["CatalogCrafter", "Catalog Crafter"],
  ["Chess", "Chess"],
];

const PACKS: [id: string, title: RegExp | string][] = [
  ["app-autotube", "AutoTube"],
  ["app-automusic", "AutoMusic"],
  ["app-dbviewer", "DBViewer"],
  ["app-paint", /Paint$/],
  ["app-ruffle", "Flash Player"],
];

const closes = async (page: Page, appWindow: Locator): Promise<void> => {
  const close = appWindow
    .locator("header")
    .getByRole("button", { name: "Close" });

  await expectOnScreen(page, close);
  await close.tap();
  await expect(appWindow).toBeHidden();
};

for (const [id, title] of BUILT_IN) {
  test(`${title} opens on the screen and closes`, async ({ page }) => {
    const errors = uncaughtErrors(page);

    await startOS(page, { query: `app=${id}` });

    const appWindow = windowNamed(page, title);

    await expect(appWindow).toBeVisible({ timeout: 60_000 });
    await expectOnScreen(page, appWindow);
    await closes(page, appWindow);
    expect(errors).toEqual([]);
  });
}

for (const [id, title] of PACKS) {
  test(`${String(title)} installs, opens on the screen and closes`, async ({
    page,
  }) => {
    const errors = uncaughtErrors(page);

    await startOS(page, { query: `app=${id}` });

    const appWindow = windowNamed(page, title);
    const started = appWindow.locator("iframe");
    const failed = appWindow.getByText(NOT_STARTED);

    await expect(appWindow).toBeVisible({ timeout: 60_000 });
    await expectOnScreen(page, appWindow);
    await expect(started.or(failed).first()).toBeVisible({ timeout: 60_000 });
    await expect(failed, "the app, not a failure to start it").toHaveCount(0);
    await closes(page, appWindow);
    expect(errors).toEqual([]);
  });
}
