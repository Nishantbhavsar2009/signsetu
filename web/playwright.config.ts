import { defineConfig, devices } from "@playwright/test";

// Smoke tests run against the production build served by `vite preview`,
// or against a deployed URL with BASE_URL=https://... npm run test:e2e
const BASE_URL = process.env.BASE_URL ?? "http://localhost:4173";

export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: BASE_URL,
    permissions: ["camera"],
    launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] },
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], permissions: ["camera"] } },
    { name: "mobile", use: { ...devices["Pixel 7"], permissions: ["camera"] } },
  ],
  webServer: process.env.BASE_URL ? undefined : {
    command: "npm run preview -- --port 4173 --strictPort",
    url: "http://localhost:4173",
    reuseExistingServer: true,
  },
});
