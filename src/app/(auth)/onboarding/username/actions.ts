"use server";

import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db";
import { user } from "@/db/schema";
import { getSessionUser, refreshSession } from "@/lib/data/session";
import { isReservedUsername, isValidUsername } from "@/lib/username";

const nameSchema = z.string().max(64);

function claimable(name: string) {
    return isValidUsername(name) && !isReservedUsername(name);
}

/** Whether `name` can be claimed (S06). Signed-in users only. */
export async function isUsernameAvailable(name: unknown): Promise<boolean> {
    if (!(await getSessionUser())) throw new Error("Not signed in");
    const parsed = nameSchema.safeParse(name);
    if (!parsed.success || !claimable(parsed.data)) return false;
    const taken = await db
        .select({ id: user.id })
        .from(user)
        .where(eq(user.username, parsed.data))
        .limit(1);
    return taken.length === 0;
}

export type SetUsernameResult =
    | { ok: true }
    | { ok: false; code: "unauthorized" | "invalid" | "taken" | "already_set" };

/** Claims `username` for the signed-in user, once (it can't change). */
export async function setUsername(
    username: unknown,
): Promise<SetUsernameResult> {
    const viewer = await getSessionUser();
    if (!viewer) return { ok: false, code: "unauthorized" };
    const parsed = nameSchema.safeParse(username);
    if (!parsed.success || !claimable(parsed.data)) {
        return { ok: false, code: "invalid" };
    }
    let updated: { id: string }[];
    try {
        // Only while unset, so two tabs can't claim two names.
        updated = await db
            .update(user)
            .set({ username: parsed.data })
            .where(and(eq(user.id, viewer.id), isNull(user.username)))
            .returning({ id: user.id });
    } catch (error) {
        if (isUniqueViolation(error)) return { ok: false, code: "taken" };
        throw error;
    }
    // The proxy reads the username from the session cookie cache, which
    // still holds none (also when another tab just set it).
    await refreshSession();
    return updated.length > 0
        ? { ok: true }
        : { ok: false, code: "already_set" };
}

function isUniqueViolation(error: unknown): boolean {
    // postgres-js errors carry the SQLSTATE; Drizzle may wrap them.
    for (let e = error; e instanceof Error; e = e.cause) {
        if ((e as { code?: unknown }).code === "23505") return true;
    }
    return false;
}
