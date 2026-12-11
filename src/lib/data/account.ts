// Data access for the current account. The signatures are the ones the real
// backend will implement; for now they read mock data (frontend-first phase).
import {
    clearMockAccount,
    mockLatencyMs,
    mockPublicPagesOff,
    mockSessionUser,
    mockSignedOut,
    mockTakenUsernames,
    setMockPublicPagesOff,
    setMockSignedOut,
    subscribeMockAccount,
} from "@/mocks/account";
import { clearMockNotes } from "@/mocks/notes";

import { clearAllUnsaved } from "../unsaved-notes";

import { isReservedUsername } from "../username";
import type { DataResult } from "./notes";

export type CurrentUser = {
    id: string;
    githubLogin: string;
    /** GitHub profile picture; null when there is none. */
    avatarUrl: string | null;
    /** Off: every public page returns 404 (sharing settings are kept). */
    publicPagesEnabled: boolean;
};

function delay(ms: number) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Whether "Public pages on" is turned off in this browser (client only;
 * the real setting will come with getCurrentUser).
 */
export function publicPagesSwitchedOff(): boolean {
    return mockPublicPagesOff();
}

/**
 * Calls `listener` when the account's settings or sign-in change (the
 * mock keeps them in this browser), for useSyncExternalStore.
 */
export function subscribeAccount(listener: () => void): () => void {
    return subscribeMockAccount(listener);
}

/** What Settings > Account shows (S16). */
export type Account = {
    /** Chosen at sign-up (S06); can't be changed. */
    username: string;
    email: string;
    githubUrl: string;
    avatarUrl: string | null;
    publicPagesEnabled: boolean;
};

async function settled<T>(run: () => T): Promise<DataResult<T>> {
    await delay(mockLatencyMs);
    try {
        return { ok: true, data: run() };
    } catch {
        return { ok: false, code: "unavailable" };
    }
}

export function getAccount(): Promise<DataResult<Account>> {
    return settled(() => ({
        // Usernames (S06) aren't stored yet; the GitHub login stands in.
        username: mockSessionUser.githubLogin,
        email: mockSessionUser.email,
        githubUrl: `https://github.com/${mockSessionUser.githubLogin}`,
        avatarUrl: mockSessionUser.avatarUrl,
        publicPagesEnabled:
            mockSessionUser.publicPagesEnabled && !mockPublicPagesOff(),
    }));
}

/**
 * "Public pages on" (S16-U). Off, every public page returns 404; the
 * sharing set up is kept, so turning it back on restores them.
 */
export function setPublicEnabled({
    enabled,
}: {
    enabled: boolean;
}): Promise<DataResult<{ enabled: boolean }>> {
    return settled(() => {
        setMockPublicPagesOff(!enabled);
        return { enabled };
    });
}

/** Log out (S15): the session ends here. */
export function signOut(): Promise<DataResult<null>> {
    return settled(() => {
        setMockSignedOut(true);
        // Unsaved copies of notes don't stay behind on this browser.
        clearAllUnsaved();
        return null;
    });
}

/**
 * Deletes the account with every note and takes its public pages down
 * (S16 Danger zone), then signs out. The mock clears this browser's data.
 */
export function deleteAccount(): Promise<DataResult<null>> {
    return settled(() => {
        clearMockNotes();
        clearMockAccount();
        clearAllUnsaved();
        setMockSignedOut(true);
        return null;
    });
}

/**
 * The GitHub login of whoever views the page, or null when signed out
 * (client only for now: the ?mock=visitor switch).
 */
export function viewerLogin(): string | null {
    return mockSignedOut() ? null : mockSessionUser.githubLogin;
}

export async function getCurrentUser(): Promise<CurrentUser> {
    return { ...mockSessionUser };
}

/** Whether `name` can be claimed. Reserved names count as taken. */
export async function isUsernameAvailable(name: string): Promise<boolean> {
    await delay(mockLatencyMs);
    return !isReservedUsername(name) && !mockTakenUsernames.has(name);
}
