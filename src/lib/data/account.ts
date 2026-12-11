// Data access for the current account. The signatures are the ones the real
// backend will implement; for now they read mock data (frontend-first phase).
import {
    mockLatencyMs,
    mockPublicPagesOff,
    mockSessionUser,
    mockSignedOut,
    mockTakenUsernames,
} from "@/mocks/account";

import { isReservedUsername } from "../username";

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
 * Whether the ?mock=publicoff switch overrides the setting in this tab
 * (client only; the real setting comes with getCurrentUser).
 */
export function publicPagesSwitchedOff(): boolean {
    return mockPublicPagesOff();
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
