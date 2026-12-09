import { expect, test } from "@playwright/test";
import { BACK_LABEL } from "components/system/Library/StyledShell";
import {
  EXACT,
  WINDOW_SELECTOR,
  WINDOW_TITLEBAR_SELECTOR,
} from "e2e/constants";
import {
  captureConsoleLogs,
  closePage,
  disableWallpaper,
  loadApp,
  windowsAreVisible,
  windowTitlebarTextIsVisible,
} from "e2e/functions";

const APP = "V86";
const DISK_IMAGE = "Linux.bin";
const DEFAULT_FOLDER_LABEL = "Use Documents/Disk images";
const DOWNLOAD_TIMEOUT = 180_000;

test.beforeEach(captureConsoleLogs("apps"));
test.beforeEach(disableWallpaper);
test.afterEach(closePage);

test("shows its library when opened with no disk image, Linux its first tile, and asks for a folder", async ({
  page,
}) => {
  await loadApp({ app: APP })({ page });
  await windowsAreVisible({ page });

  const window = page.locator(WINDOW_SELECTOR);

  await expect(window.getByTitle("Boot Linux", EXACT)).toBeVisible();
  await expect(
    window.getByRole("button", { name: DEFAULT_FOLDER_LABEL, ...EXACT })
  ).toBeVisible();
  await windowTitlebarTextIsVisible("Virtual x86", { page });
});

test("boots Linux from its tile, downloaded from the Autonomi network into its folder first, and Library comes back", async ({
  page,
}) => {
  test.slow();
  await loadApp({ app: APP })({ page });
  await windowsAreVisible({ page });

  const window = page.locator(WINDOW_SELECTOR);
  const linux = window.getByTitle("Boot Linux", EXACT);

  await window
    .getByRole("button", { name: DEFAULT_FOLDER_LABEL, ...EXACT })
    .click();
  await linux.click();
  await expect(
    window.getByRole("progressbar", { name: "Download progress" })
  ).toBeVisible();
  await expect(
    page
      .locator(WINDOW_TITLEBAR_SELECTOR)
      .getByText(`Virtual x86 - ${DISK_IMAGE}`, EXACT)
  ).toBeVisible({ timeout: DOWNLOAD_TIMEOUT });

  await window.getByText(BACK_LABEL, EXACT).click();
  await expect(linux).toBeVisible();
  await windowTitlebarTextIsVisible("Virtual x86", { page });
});
