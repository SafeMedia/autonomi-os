import { expect, type Page } from "@playwright/test";
import { START_MENU_SELECTOR, TASKBAR_SELECTOR } from "e2e/constants";
import {
  expectOnScreen,
  startButton,
  startOS,
  test,
  uncaughtErrors,
} from "e2e/mobile/os";


const pageOverflow = (page: Page): Promise<{ x: number; y: number }> =>
  page.evaluate(() => {
    const root = document.scrollingElement ?? document.documentElement;

    return {
      x: root.scrollWidth - window.innerWidth,
      y: root.scrollHeight - window.innerHeight,
    };
  });

test("starts with no uncaught error, its welcome window on the screen", async ({
  page,
}) => {
  const errors = uncaughtErrors(page);

  await startOS(page, { welcome: true });

  const welcome = page
    .getByRole("dialog")
    .filter({ hasText: "Welcome to Autonomi OS" })
    .last();

  await expect(welcome).toBeVisible();
  await expectOnScreen(page, welcome);
  await page.getByRole("button", { name: "Don't show me again" }).tap();
  await expect(welcome).toBeHidden();
  expect(errors).toEqual([]);
});

test("the page has nothing to scroll, with the welcome window and without", async ({
  page,
}) => {
  await startOS(page, { welcome: true });
  await expect(
    page.getByRole("button", { name: "Don't show me again" })
  ).toBeVisible();
  expect(await pageOverflow(page), "with the welcome window").toEqual({
    x: 0,
    y: 0,
  });
  await page.getByRole("button", { name: "Don't show me again" }).tap();
  expect(await pageOverflow(page), "on the desktop").toEqual({ x: 0, y: 0 });
});

test("the Start menu opens at a tap, on the screen, with every icon drawn", async ({
  page,
}) => {
  await startOS(page);
  await startButton(page).tap();

  const menu = page.locator(START_MENU_SELECTOR);

  await expect(menu).toBeVisible();
  await expectOnScreen(page, menu);
  await expect(menu.getByText("AutoTube", { exact: true })).toBeVisible();
  const undrawn = (): Promise<string[]> =>
    menu.evaluate((section, taskbar) => {
      const above = document.querySelector(taskbar)?.getBoundingClientRect();
      const lowest = above?.top ?? window.innerHeight;

      return [...section.querySelectorAll("li")]
        .filter((item) => {
          const { bottom, height, top } = item.getBoundingClientRect();
          const image = item.querySelector("img");

          return (
            height > 0 &&
            top >= 0 &&
            bottom <= lowest &&
            image?.getAttribute("src") &&
            !(image.complete && image.naturalWidth > 0)
          );
        })
        .map((item) => item.textContent?.trim() ?? "");
    }, TASKBAR_SELECTOR);

  await expect
    .poll(() =>
      menu
        .getByRole("menuitem", { name: "AutoTube" })
        .or(menu.locator("li").filter({ hasText: /^AutoTube$/ }))
        .first()
        .locator("img")
        .evaluate(
          (image) =>
            (image as HTMLImageElement).complete &&
            (image as HTMLImageElement).naturalWidth > 0
        )
    )
    .toBe(true);
  await expect
    .poll(undrawn, {
      message: "entries whose icon is not drawn",
      timeout: 15_000,
    })
    .toEqual([]);
});
