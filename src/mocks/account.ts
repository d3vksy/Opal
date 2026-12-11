// Mock data for the frontend-first phase. Only src/lib/data reads this file;
// components go through the data-access functions instead.

export const mockSessionUser = {
    id: "user_mock_1",
    githubLogin: "d3vksy",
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

/**
 * Dev switch for S11: ?mock=publicoff acts as if "Public pages on" were
 * turned off, in this tab; ?mock=publicon turns that off again.
 */
export function mockPublicPagesOff(): boolean {
    try {
        const modes = (
            new URLSearchParams(window.location.search).get("mock") ?? ""
        ).split(",");
        if (modes.includes("publicoff")) {
            window.sessionStorage.setItem(PUBLIC_OFF_KEY, "1");
        }
        if (modes.includes("publicon")) {
            window.sessionStorage.removeItem(PUBLIC_OFF_KEY);
        }
        return window.sessionStorage.getItem(PUBLIC_OFF_KEY) === "1";
    } catch {
        return false;
    }
}

const SIGNED_OUT_KEY = "opal:mock-signedout";

/**
 * Dev switch for S01: ?mock=visitor views public pages signed out (no
 * Edit button); ?mock=owner signs back in. Per tab.
 */
export function mockSignedOut(): boolean {
    try {
        const modes = (
            new URLSearchParams(window.location.search).get("mock") ?? ""
        ).split(",");
        if (modes.includes("visitor")) {
            window.sessionStorage.setItem(SIGNED_OUT_KEY, "1");
        }
        if (modes.includes("owner")) {
            window.sessionStorage.removeItem(SIGNED_OUT_KEY);
        }
        return window.sessionStorage.getItem(SIGNED_OUT_KEY) === "1";
    } catch {
        return false;
    }
}
