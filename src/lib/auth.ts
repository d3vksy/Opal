// Sign-in (Better Auth): GitHub is the only way in. Every setting comes from
// the environment (env.ts), so another deployment only changes those.
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";

import { db } from "@/db";
import * as schema from "@/db/schema";
import { env } from "@/env";

export const auth = betterAuth({
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL,
    database: drizzleAdapter(db, { provider: "pg", schema }),
    socialProviders: {
        github: {
            clientId: env.GITHUB_CLIENT_ID,
            clientSecret: env.GITHUB_CLIENT_SECRET,
            // Name, avatar and login follow the GitHub profile.
            overrideUserInfoOnSignIn: true,
            mapProfileToUser: (profile) => ({ githubLogin: profile.login }),
        },
    },
    user: {
        additionalFields: {
            // Set from the GitHub profile (mapProfileToUser), which Better
            // Auth only lets through for input fields; users still can't set
            // it, since /update-user is disabled below.
            githubLogin: { type: "string", required: true },
            // Set once by setUsername (onboarding), never by sign-up.
            username: { type: "string", required: false, input: false },
            publicEnabled: {
                type: "boolean",
                required: false,
                defaultValue: true,
                input: false,
            },
        },
    },
    // The session and user ride in a signed cookie for 5 minutes, so most
    // requests skip the database. Actions that change the user's own
    // fields call refreshSession (data/session.ts) to rewrite it.
    session: { cookieCache: { enabled: true, maxAge: 5 * 60 } },
    // Users change nothing about their account through Better Auth: the
    // GitHub profile and Opal's own actions set every field.
    disabledPaths: ["/update-user"],
    plugins: [nextCookies()],
});
