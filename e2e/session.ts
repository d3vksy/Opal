// Signing in without GitHub (spec 11.2): a user and a session row go
// straight into the E2E database, and the browser gets Better Auth's
// signed session cookie for it.
import { createHmac, randomUUID } from "node:crypto";

import type { BrowserContext } from "@playwright/test";
import postgres from "postgres";

import { E2E_PORT, e2eAuthSecret, e2eDatabaseUrl } from "./env";

export const sql = postgres(e2eDatabaseUrl, { max: 2, onnotice: () => {} });

/** A fresh username, so tests can run side by side. */
export function newUsername(): string {
    return `e2e-${randomUUID().slice(0, 8)}`;
}

export async function signIn(
    context: BrowserContext,
    { username }: { username: string | null },
): Promise<{ userId: string }> {
    const userId = randomUUID();
    const token = randomUUID().replaceAll("-", "");
    const login = username ?? `gh-${userId.slice(0, 8)}`;
    await sql`
        insert into "user" (id, name, email, github_login, username)
        values (${userId}, ${login}, ${`${login}@example.test`}, ${login}, ${username})`;
    await sql`
        insert into session (id, token, user_id, expires_at)
        values (${randomUUID()}, ${token}, ${userId}, now() + interval '1 day')`;
    const signature = createHmac("sha256", e2eAuthSecret)
        .update(token)
        .digest("base64");
    await context.addCookies([
        {
            name: "better-auth.session_token",
            value: encodeURIComponent(`${token}.${signature}`),
            domain: "localhost",
            path: "/",
            httpOnly: true,
            sameSite: "Lax",
        },
    ]);
    return { userId };
}

export function baseUrl(path = "/") {
    return `http://localhost:${E2E_PORT}${path}`;
}
