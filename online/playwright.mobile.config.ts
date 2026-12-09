import { defineConfig, devices } from "@playwright/test";


const PORT = 3020;
const BASE_URL =
  process.env.MOBILE_BASE_URL || `http://127.0.0.1:${PORT}/autonomi-os/`;

export default defineConfig({
  expect: { timeout: 20_000 },
  fullyParallel: true,
  outputDir: "test-results/mobile",
  projects: [
    { name: "iPhone 15", use: { ...devices["iPhone 15"] } },
    { name: "iPhone SE", use: { ...devices["iPhone SE (3rd gen)"] } },
    { name: "iPad Pro 11", use: { ...devices["iPad Pro 11"] } },
    { name: "Pixel 7", use: { ...devices["Pixel 7"] } },
  ],
  reporter: [
    ["list"],
    ["html", { open: "never", outputFolder: "playwright-report/mobile" }],
  ],
  testDir: "e2e/mobile",
  testMatch: "**/*.mobile.ts",
  timeout: 180_000,
  use: {
    baseURL: BASE_URL,
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  ...(!process.env.MOBILE_BASE_URL && {
    webServer: {
      command: `node scripts/serveHosted.js out ${PORT}`,
      reuseExistingServer: true,
      url: BASE_URL,
    },
  }),
  workers: 4,
});
