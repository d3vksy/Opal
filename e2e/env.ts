// The E2E app runs on its own port against its own database, with a fixed
// auth secret so the tests can sign session cookies (e2e/session.ts).
export const E2E_PORT = 3200;
export const e2eDatabaseUrl =
    process.env.E2E_DATABASE_URL ??
    "postgres://opal:opal@localhost:5432/opal_e2e";
export const e2eAuthSecret = "e2e-only-secret-never-used-for-real-sessions";
