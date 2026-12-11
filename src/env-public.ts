import { z } from "zod";

// Public settings, inlined into the browser bundle (NEXT_PUBLIC_*). Kept
// apart from env.ts, whose server values (DATABASE_URL) aren't in the
// browser and would fail to parse there.
const publicSchema = z.object({
    // Where the site is served, for public links; unset = the address the
    // browser is on. No trailing slash.
    NEXT_PUBLIC_SITE_URL: z
        .url()
        .transform((url) => url.replace(/\/+$/, ""))
        .optional(),
});

export const publicEnv = publicSchema.parse({
    // Named one by one: Next only inlines `process.env.NEXT_PUBLIC_*` as
    // written out. Empty strings count as unset, as in env.ts.
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL || undefined,
});
