import { defineConfig, devices } from "@playwright/test";

// E2E_BASE_URL: test tegen een al draaiende server (bijv. een productie-build); anders start Playwright `npm run dev`.
const external = process.env.E2E_BASE_URL;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  // Meerdere specs maken tegelijk een demo-organisatie aan; dat kan de statement-timeout raken (R13).
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: "list",
  use: {
    baseURL: external ?? "http://127.0.0.1:3000",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
  ],
  webServer: external ? undefined : {
    command: "npm run dev",
    url: "http://127.0.0.1:3000/login",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
