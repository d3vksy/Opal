import { z } from "zod";

const serverSchema = z.object({
    DATABASE_URL: z.url(),
    BETTER_AUTH_SECRET: z.string().min(1).optional(),
    BETTER_AUTH_URL: z.url().optional(),
    GITHUB_CLIENT_ID: z.string().min(1).optional(),
    GITHUB_CLIENT_SECRET: z.string().min(1).optional(),
});

// Treat empty strings (e.g. copied from .env.example) as unset.
const raw = Object.fromEntries(
    Object.keys(serverSchema.shape).map((key) => [
        key,
        process.env[key] === "" ? undefined : process.env[key],
    ]),
);

export const env = serverSchema.parse(raw);
