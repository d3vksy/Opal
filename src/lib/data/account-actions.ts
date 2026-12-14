"use server";
// The signed-in user's account settings (S16), in the database.
import { and, eq } from "drizzle-orm";
import { revalidateTag } from "next/cache";
import { z } from "zod";

import { db } from "@/db";
import { user } from "@/db/schema";

import type { DataResult } from "./notes";
import { publicPagesTag } from "./public-pages";
import { endSession, refreshSession, requireOwner } from "./session";

/** What Settings > Account shows (S16). */
export type Account = {
    /** Chosen at sign-up (S06); can't be changed. */
    username: string;
    email: string;
    githubUrl: string;
    avatarUrl: string | null;
    publicPagesEnabled: boolean;
};

export async function getAccount(): Promise<DataResult<Account>> {
    const owner = await requireOwner();
    const [row] = await db
        .select({
            email: user.email,
            githubLogin: user.githubLogin,
            image: user.image,
            publicEnabled: user.publicEnabled,
        })
        .from(user)
        .where(eq(user.id, owner.id));
    if (!row) return { ok: false, code: "not_found" };
    return {
        ok: true,
        data: {
            username: owner.username,
            email: row.email,
            githubUrl: `https://github.com/${row.githubLogin}`,
            avatarUrl: row.image,
            publicPagesEnabled: row.publicEnabled,
        },
    };
}

/**
 * "Public pages on" (S16-U). Off, every public page returns 404; the
 * sharing set up is kept, so turning it back on restores them.
 */
export async function setPublicEnabled(
    input: unknown,
): Promise<DataResult<{ enabled: boolean }>> {
    const owner = await requireOwner();
    const parsed = z.object({ enabled: z.boolean() }).safeParse(input);
    if (!parsed.success) return { ok: false, code: "not_found" };
    await db
        .update(user)
        .set({ publicEnabled: parsed.data.enabled })
        .where(eq(user.id, owner.id));
    revalidateTag(publicPagesTag(owner.username), "max");
    await refreshSession();
    return { ok: true, data: parsed.data };
}

/**
 * Deletes the account with every note, session and public page (S16
 * Danger zone) once `confirmUsername` matches, and ends this session.
 */
export async function deleteAccount(
    input: unknown,
): Promise<DataResult<null> | { ok: false; code: "mismatch" }> {
    const owner = await requireOwner();
    const parsed = z.object({ confirmUsername: z.string() }).safeParse(input);
    if (!parsed.success || parsed.data.confirmUsername !== owner.username) {
        return { ok: false, code: "mismatch" };
    }
    await endSession();
    // Notes, the slug history, sessions and the GitHub link cascade.
    await db
        .delete(user)
        .where(and(eq(user.id, owner.id), eq(user.username, owner.username)));
    revalidateTag(publicPagesTag(owner.username), "max");
    return { ok: true, data: null };
}
