// The signed-in user, for server components and server actions. The proxy
// (src/proxy.ts) already routes signed-out users and users without a
// username; these checks hold even when it doesn't run.
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { auth } from "@/lib/auth";

export type CurrentUser = {
    id: string;
    githubLogin: string;
    /** Null until onboarding (S06) sets it. */
    username: string | null;
    /** GitHub profile picture; null when there is none. */
    avatarUrl: string | null;
    /** Off: every public page returns 404 (sharing settings are kept). */
    publicPagesEnabled: boolean;
};

/** Whoever this request is signed in as, or null. */
export async function getSessionUser(): Promise<CurrentUser | null> {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session) return null;
    const { user } = session;
    return {
        id: user.id,
        githubLogin: user.githubLogin,
        username: user.username ?? null,
        avatarUrl: user.image ?? null,
        publicPagesEnabled: user.publicEnabled ?? true,
    };
}

/** The signed-in user; signed out goes to /login. */
export async function requireUser(): Promise<CurrentUser> {
    const user = await getSessionUser();
    if (!user) redirect("/login");
    return user;
}

/** The signed-in user with a username, for the app (S07 on). */
export async function getCurrentUser(): Promise<
    CurrentUser & { username: string }
> {
    const user = await requireUser();
    if (user.username === null) redirect("/onboarding/username");
    return { ...user, username: user.username };
}

/** The owner a server action works for: id and username. */
export type Owner = { id: string; username: string };

/**
 * The signed-in user with a username, for server actions. Throws when
 * there is none; the client reports that as "unavailable".
 */
export async function requireOwner(): Promise<Owner> {
    const user = await getSessionUser();
    if (!user?.username) throw new Error("Not signed in");
    return { id: user.id, username: user.username };
}

/**
 * Re-reads the session from the database and rewrites its cookie cache
 * (lib/auth.ts), after a server action changes the user's own fields.
 */
export async function refreshSession(): Promise<void> {
    await auth.api.getSession({
        headers: await headers(),
        query: { disableCookieCache: true },
    });
}

/** Ends this request's session and clears its cookie. */
export async function endSession(): Promise<void> {
    await auth.api.signOut({ headers: await headers() });
}
