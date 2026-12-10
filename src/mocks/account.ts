// Mock data for the frontend-first phase. Only src/lib/data reads this file;
// components go through the data-access functions instead.

export const mockSessionUser = {
    id: "user_mock_1",
    githubLogin: "d3vksy",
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
