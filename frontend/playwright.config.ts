import { defineConfig } from "@playwright/test";

// Run against a running stack:  docker compose up -d && npm run e2e
export default defineConfig({
  testDir: "./e2e",
  use: { baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000", trace: "retain-on-failure" },
});
