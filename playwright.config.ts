import { defineConfig, devices } from "@playwright/test";

import { E2E_PORT, e2eAuthSecret, e2eDatabaseUrl } from "./e2e/env";

// The app is built and started as in production, on its own port and
// database (e2e/env.ts), so it runs beside `pnpm dev`.
export default defineConfig({
    testDir: "./e2e",
    globalSetup: "./e2e/global-setup.ts",
    fullyParallel: true,
    forbidOnly: !!process.env.CI,
    retries: process.env.CI ? 2 : 0,
    reporter: process.env.CI ? "github" : "list",
    use: {
        baseURL: `http://localhost:${E2E_PORT}`,
        trace: "on-first-retry",
    },
    projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
    webServer: {
        command: `pnpm build && pnpm start --port ${E2E_PORT}`,
        url: `http://localhost:${E2E_PORT}/login`,
        reuseExistingServer: !process.env.CI,
        timeout: 300_000,
        env: {
            DATABASE_URL: e2eDatabaseUrl,
            BETTER_AUTH_SECRET: e2eAuthSecret,
            BETTER_AUTH_URL: `http://localhost:${E2E_PORT}`,
            GITHUB_CLIENT_ID: process.env.GITHUB_CLIENT_ID ?? "e2e-placeholder",
            GITHUB_CLIENT_SECRET:
                process.env.GITHUB_CLIENT_SECRET ?? "e2e-placeholder",
        },
    },
});
