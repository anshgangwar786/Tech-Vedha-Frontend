import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests against a running site (they do not start one):
 *   npm run build && npm start            (this site, port 3002)
 *   Tech-Vedha-Admin on ADMIN_API_URL     (only for the enquiry-submit test; it is skipped otherwise)
 *   E2E_BASE_URL=https://staging.example npm run test:e2e   to test another deployment.
 * The enquiry-submit test writes one lead: run it against local/dev data only.
 */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3002",
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
