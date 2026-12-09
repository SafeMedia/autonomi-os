import { expect } from "@playwright/test";
import {
  expectOnScreen,
  STAND_IN_ADDRESS,
  standInWallet,
  startOS,
  test,
  uncaughtErrors,
} from "e2e/mobile/os";


test("a wallet connects from the welcome window, and the Account panel shows it", async ({
  page,
}) => {
  const errors = uncaughtErrors(page);

  await standInWallet(page);
  await startOS(page, { welcome: true });
  await page.getByRole("button", { name: "Connect wallet" }).first().tap();
  await page.getByRole("button", { name: "Connect MetaMask" }).tap();

  const snapshot = page.getByRole("dialog", { name: "Your OS snapshot" });

  await expect(snapshot).toBeVisible();
  await expectOnScreen(page, snapshot);
  await expect(snapshot.getByText(/did not sign/)).toBeVisible({
    timeout: 60_000,
  });
  await snapshot.getByRole("button", { name: "Not now" }).tap();
  await expect(snapshot).toBeHidden();

  const welcome = page.getByRole("dialog", { name: "Welcome to Autonomi OS" });

  if (await welcome.isVisible()) {
    await welcome.getByRole("button", { name: "Don't show me again" }).tap();
  }

  await expect(welcome).toBeHidden();
  await page.getByRole("button", { name: "Account" }).first().tap();

  const panel = page.locator("#filesMenu");

  await expect(panel).toBeVisible();
  await expectOnScreen(page, panel);
  await expect(panel).toContainText(STAND_IN_ADDRESS.slice(0, 6));
  expect(errors).toEqual([]);
});

test("a phone's browser without a wallet is told how to connect one there", async ({
  page,
}) => {
  await startOS(page, { welcome: true });
  await page.getByRole("button", { name: "Connect wallet" }).first().tap();
  await page.getByRole("button", { name: "Connect MetaMask" }).tap();

  const said = page
    .getByText(/MetaMask|wallet/)
    .filter({ hasText: /detected|install|open/i })
    .first();

  await expect(said).toBeVisible();
  await expectOnScreen(page, said);
  expect(
    await said.textContent(),
    "a phone's browser takes no extension: the way is the wallet app's own browser"
  ).not.toMatch(/extension/i);
});
