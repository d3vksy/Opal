// Mock data for the frontend-first phase. Only src/lib/data reads this file;
// components go through the data-access functions instead.

export const mockSessionUser = {
    id: "user_mock_1",
    githubLogin: "d3vksy",
    // GitHub's private address for the account (Settings > Account).
    email: "d3vksy@users.noreply.github.com",
    // Settings > Public pages > "Public pages on" (S16-U); on by default.
    publicPagesEnabled: true,
    // GitHub-style identicon placeholder from the mockup; no network request.
    avatarUrl:
        "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA0MjAgNDIwIj48cmVjdCB3aWR0aD0iNDIwIiBoZWlnaHQ9IjQyMCIgZmlsbD0iI0YwRjBGMCIvPjxnIGZpbGw9IiNDMTZCOUUiPjxyZWN0IHg9IjEwNSIgeT0iMzUiIHdpZHRoPSI3MCIgaGVpZ2h0PSI3MCIvPjxyZWN0IHg9IjI0NSIgeT0iMzUiIHdpZHRoPSI3MCIgaGVpZ2h0PSI3MCIvPjxyZWN0IHg9IjM1IiB5PSIxMDUiIHdpZHRoPSI3MCIgaGVpZ2h0PSI3MCIvPjxyZWN0IHg9IjE3NSIgeT0iMTA1IiB3aWR0aD0iNzAiIGhlaWdodD0iNzAiLz48cmVjdCB4PSIzMTUiIHk9IjEwNSIgd2lkdGg9IjcwIiBoZWlnaHQ9IjcwIi8+PHJlY3QgeD0iMTA1IiB5PSIxNzUiIHdpZHRoPSI3MCIgaGVpZ2h0PSI3MCIvPjxyZWN0IHg9IjE3NSIgeT0iMTc1IiB3aWR0aD0iNzAiIGhlaWdodD0iNzAiLz48cmVjdCB4PSIyNDUiIHk9IjE3NSIgd2lkdGg9IjcwIiBoZWlnaHQ9IjcwIi8+PHJlY3QgeD0iMzUiIHk9IjI0NSIgd2lkdGg9IjcwIiBoZWlnaHQ9IjcwIi8+PHJlY3QgeD0iMzE1IiB5PSIyNDUiIHdpZHRoPSI3MCIgaGVpZ2h0PSI3MCIvPjxyZWN0IHg9IjEwNSIgeT0iMzE1IiB3aWR0aD0iNzAiIGhlaWdodD0iNzAiLz48cmVjdCB4PSIxNzUiIHk9IjMxNSIgd2lkdGg9IjcwIiBoZWlnaHQ9IjcwIi8+PHJlY3QgeD0iMjQ1IiB5PSIzMTUiIHdpZHRoPSI3MCIgaGVpZ2h0PSI3MCIvPjwvZz48L3N2Zz4=",
};

/** Usernames already claimed by other accounts. */
export const mockTakenUsernames: ReadonlySet<string> = new Set([
    "taken",
    "opal",
    "opal2",
    "d3vksy-dev",
]);

/** Simulated network latency, so loading states are visible. */
export const mockLatencyMs = 400;

const PUBLIC_OFF_KEY = "opal:mock-publicoff";
const SIGNED_OUT_KEY = "opal:mock-signedout";
const CHANGE = "opal:mock-account-change";

let switchesApplied = false;

// The ?mock= switches set the flags once per page load, so reading a flag
// stays a plain read and Settings can change it afterwards.
function applySwitches() {
    if (switchesApplied) return;
    switchesApplied = true;
    const modes = (
        new URLSearchParams(window.location.search).get("mock") ?? ""
    ).split(",");
    const set = (key: string, on: string, off: string) => {
        if (modes.includes(on)) window.localStorage.setItem(key, "1");
        if (modes.includes(off)) window.localStorage.removeItem(key);
    };
    set(PUBLIC_OFF_KEY, "publicoff", "publicon");
    set(SIGNED_OUT_KEY, "visitor", "owner");
}

// A flag kept in this browser's storage.
function flag(key: string): boolean {
    try {
        applySwitches();
        return window.localStorage.getItem(key) === "1";
    } catch {
        return false;
    }
}

function setFlag(key: string, value: boolean) {
    try {
        if (value) window.localStorage.setItem(key, "1");
        else window.localStorage.removeItem(key);
        window.dispatchEvent(new Event(CHANGE));
    } catch {
        // No storage (tests, private mode): the flag isn't kept.
    }
}

/**
 * "Public pages on" turned off (S16-U), kept in this browser. The S11 dev
 * switch sets the same flag: ?mock=publicoff turns them off, ?mock=publicon
 * on again.
 */
export function mockPublicPagesOff(): boolean {
    return flag(PUBLIC_OFF_KEY);
}

export function setMockPublicPagesOff(off: boolean) {
    setFlag(PUBLIC_OFF_KEY, off);
}

/**
 * Signed out (Log out, S15), kept in this browser. Dev switch for S01:
 * ?mock=visitor views public pages signed out (no Edit button);
 * ?mock=owner signs back in, as signing in does.
 */
export function mockSignedOut(): boolean {
    return flag(SIGNED_OUT_KEY);
}

export function setMockSignedOut(signedOut: boolean) {
    setFlag(SIGNED_OUT_KEY, signedOut);
}

/** Calls `listener` when a mock account flag changes, here or in a tab. */
export function subscribeMockAccount(listener: () => void): () => void {
    const onStorage = (event: StorageEvent) => {
        if (
            event.key === PUBLIC_OFF_KEY ||
            event.key === SIGNED_OUT_KEY ||
            event.key === null
        ) {
            listener();
        }
    };
    window.addEventListener(CHANGE, listener);
    window.addEventListener("storage", onStorage);
    return () => {
        window.removeEventListener(CHANGE, listener);
        window.removeEventListener("storage", onStorage);
    };
}

/** Deleting the account: every mock flag goes. */
export function clearMockAccount() {
    window.localStorage.removeItem(PUBLIC_OFF_KEY);
    window.dispatchEvent(new Event(CHANGE));
}
