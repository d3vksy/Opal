// Data access for the current account. Each call runs a server action
// (account-actions.ts) and never throws: a failed request resolves to
// { ok: false, code: "unavailable" }.
import { authClient } from "@/lib/auth-client";

import { clearAllUnsaved } from "../unsaved-notes";
import * as actions from "./account-actions";
import type { DataResult } from "./notes";

export type { Account } from "./account-actions";

async function settled<R>(request: () => Promise<R>) {
    try {
        return await request();
    } catch {
        return { ok: false, code: "unavailable" } as const;
    }
}

export function getAccount() {
    return settled(() => actions.getAccount());
}

/**
 * "Public pages on" (S16-U). Off, every public page returns 404; the
 * sharing set up is kept, so turning it back on restores them.
 */
export function setPublicEnabled(input: { enabled: boolean }) {
    return settled(() => actions.setPublicEnabled(input));
}

/** Log out (S15): ends the session. */
export async function signOut(): Promise<DataResult<null>> {
    // Unsaved copies of notes don't stay behind on this browser.
    clearAllUnsaved();
    return settled(async () => {
        const { error } = await authClient.signOut();
        return error
            ? ({ ok: false, code: "unavailable" } as const)
            : ({ ok: true, data: null } as const);
    });
}

/**
 * Deletes the account with every note and takes its public pages down
 * (S16 Danger zone), then ends the session. `confirmUsername` must be the
 * account's username.
 */
export async function deleteAccount(input: { confirmUsername: string }) {
    const result = await settled(() => actions.deleteAccount(input));
    if (result.ok) clearAllUnsaved();
    return result;
}
