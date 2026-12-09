import { join } from "path";
import { expect, type Page } from "@playwright/test";
import {
  expectOnScreen,
  frameWith,
  standInWallet,
  startOS,
  test,
  uncaughtErrors,
} from "e2e/mobile/os";


const STARTER = "Fixing the Decentralized Web: The Autonomi Blueprint";
const WEBKIT_OFFLINE =
  "Playwright's WebKit does not reach the Autonomi network; run this in Safari (a device or the iOS Simulator)";

const closeSnapshotWindow = async (page: Page): Promise<boolean> => {
  const notNow = page
    .getByRole("dialog")
    .filter({ hasText: "Your OS snapshot" })
    .getByRole("button", { name: /Not now|Close/ })
    .first();

  if (!(await notNow.isVisible().catch(() => false))) return false;

  await notNow.tap();

  return true;
};

test("a starter video plays from the network @network", async ({
  browserName,
  page,
}) => {
  test.skip(browserName === "webkit", WEBKIT_OFFLINE);
  test.setTimeout(420_000);

  const errors = uncaughtErrors(page);

  await startOS(page, { query: "app=AutoTube" });

  const app = await frameWith(page, STARTER);

  await app.getByText(STARTER).first().tap();

  const player = page.locator("video").first();
  const state = (): Promise<{ ready: number; time: number }> =>
    player
      .evaluate((element) => {
        const video = element as HTMLVideoElement;

        return { ready: video.readyState, time: video.currentTime };
      })
      .catch(() => ({ ready: 0, time: 0 }));

  await expect
    .poll(async () => (await state()).ready, {
      intervals: [2000],
      message: "the video loads from the network",
      timeout: 300_000,
    })
    .toBeGreaterThanOrEqual(2);
  await player.evaluate(async (element) => {
    const video = element as HTMLVideoElement;

    if (video.paused) {
      video.muted = true;
      await video.play();
    }
  });
  await expect
    .poll(async () => (await state()).time, { message: "the video plays" })
    .toBeGreaterThan(1);
  expect(errors).toEqual([]);
});

test("an upload goes as far as the price, and Cancel there pays nothing @network", async ({
  browserName,
  page,
}, testInfo) => {
  test.skip(browserName === "webkit", WEBKIT_OFFLINE);
  test.setTimeout(480_000);

  const video = join(testInfo.project.testDir, "fixtures", "colors.mp4");

  const errors = uncaughtErrors(page);

  await standInWallet(page);
  await startOS(page, { query: "app=AutoTube" });

  const app = await frameWith(page, "Choose folder");

  await app.getByRole("button", { name: "Choose folder" }).tap();

  const folders = page
    .getByRole("dialog")
    .filter({ hasText: "AutoTube wants a folder" })
    .last();

  await expect(folders).toBeVisible();
  await expectOnScreen(page, folders);
  await folders.getByRole("button", { name: "Choose this folder" }).tap();
  await app.getByRole("button", { name: "Import" }).first().tap();
  await app.getByRole("tab", { name: "Upload a video file" }).tap();

  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    app.getByRole("button", { name: "Choose a file on this computer" }).tap(),
  ]);

  await chooser.setFiles(video);
  await expect(app.getByText(/colors\.mp4 · /)).toBeVisible();

  const upload = app.getByRole("button", { name: "Upload and add" });

  await upload.scrollIntoViewIfNeeded();
  await upload.tap();

  const price = page
    .getByRole("dialog")
    .filter({ hasText: "wants to upload colors.mp4" })
    .last();
  let snapshotInTheWay = false;

  await expect(async () => {
    if (await closeSnapshotWindow(page)) snapshotInTheWay = true;
    await expect(price).toBeVisible({ timeout: 1000 });
  }).toPass({ intervals: [1000], timeout: 360_000 });

  if (snapshotInTheWay) {
    testInfo.annotations.push({
      description:
        "The OS snapshot window opened over the upload at the wallet's first connection",
      type: "issue",
    });
  }

  await expect(price).toBeVisible();
  await expectOnScreen(page, price);
  await expect(price).toContainText("ANT");
  await price.getByRole("button", { name: "Cancel" }).tap();
  await expect(
    app.getByText("Upload cancelled. Nothing was paid.")
  ).toBeVisible();
  expect(errors).toEqual([]);
});
