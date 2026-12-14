import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// The database the tests use: TEST_DATABASE_URL, else a separate database
// next to the local one from docker-compose.yml. Tests empty it freely.
// Set here so the global setup (src/test/db-setup.ts) sees it too.
process.env.TEST_DATABASE_URL ??=
    "postgres://opal:opal@localhost:5432/opal_test";
const testDatabaseUrl = process.env.TEST_DATABASE_URL;

export default defineConfig({
    resolve: {
        alias: {
            "@": fileURLToPath(new URL("./src", import.meta.url)),
        },
    },
    test: {
        environment: "node",
        exclude: ["**/node_modules/**", "**/.next/**", "e2e/**"],
        globalSetup: ["./src/test/db-setup.ts"],
        // Server code reads these at import (src/env.ts). Placeholders: the
        // tests sign no one in through Better Auth.
        env: {
            DATABASE_URL: testDatabaseUrl,
            BETTER_AUTH_SECRET: "test-placeholder-secret-not-for-real-sessions",
            BETTER_AUTH_URL: "http://localhost:3000",
            GITHUB_CLIENT_ID: "test-placeholder",
            GITHUB_CLIENT_SECRET: "test-placeholder",
        },
    },
});
