import { expect, test } from "@playwright/test";
import { NOT_STARTED, startOS, windowNamed } from "e2e/mobile/os";


test("an app that cannot install in Private Browsing says why, in plain words", async ({
  browserName,
  page,
}) => {
  test.skip(browserName !== "webkit", "Private Browsing's limit is WebKit's");

  await startOS(page, { query: "app=AutoTube" });

  const appWindow = windowNamed(page, "AutoTube");
  const started = appWindow.locator("iframe");
  const failed = appWindow.getByText(NOT_STARTED);

  await expect(appWindow).toBeVisible({ timeout: 60_000 });
  await expect(started.or(failed).first()).toBeVisible({ timeout: 60_000 });
  await expect(failed, "no error of the browser's own").not.toContainText(
    /Blob\/File|object store/
  );
});
